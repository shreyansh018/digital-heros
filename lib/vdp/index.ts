import { randomUUID } from 'crypto';
import JSZip from 'jszip';
import { createCanvas, type SKRSContext2D } from '@napi-rs/canvas';
import { eq } from 'drizzle-orm';
import { getDb } from '@/lib/db';
import { designDocuments, designVersions, files, orders, users, vdpBatches } from '@/lib/db/schema';
import { downloadPrivateFile, uploadPrivateFile } from '@/lib/storage';
import { ensureFonts, renderDesignToPng } from '@/lib/print/renderer';
import { buildPrintPdf } from '@/lib/print/pdf';
import { preflightDesign } from '@/lib/print/preflight';
import { designDocumentSchema, type DesignDocument, type TextObject } from '@/lib/designs/types';
import { createNotification } from '@/lib/notifications';
import { writeAudit } from '@/lib/audit';
import type { SessionUser } from '@/lib/rbac';
import { parseVdpCsv } from './csv';
import { assertVdpOrderAccess } from './access';
import {
  collectVdpTextFitConfigs,
  fitVdpTextObject,
  type MeasureVdpText,
  type TextObjectWithVdpFit,
  type VdpTextFitConfig,
} from './fit-text';
import type { VdpBatchResult, VdpManifestRow, VdpRow } from './shared';

export type { VdpBatchResult, VdpManifest, VdpManifestRow, VdpRow } from './shared';
export { fitTextToBox, fitVdpTextObject } from './fit-text';
export type { FitTextToBoxInput, FitTextToBoxResult, VdpTextFitConfig } from './fit-text';

export async function runVdpBatch(args: {
  orderId: string;
  actor: SessionUser;
  csvPath: string; // storage path in vdp-inputs bucket
  csvOriginalName?: string;
}): Promise<VdpBatchResult> {
  const db = getDb();
  const order = await db.query.orders.findFirst({ where: eq(orders.id, args.orderId) });
  if (!order) throw Object.assign(new Error('Order not found'), { status: 404 });
  assertVdpOrderAccess(args.actor, order);

  const designRow = await db.query.designDocuments.findFirst({ where: eq(designDocuments.orderId, args.orderId) });
  if (!designRow) throw Object.assign(new Error('No design found for order'), { status: 409 });

  const versionRow = await db.query.designVersions.findFirst({
    where: eq(designVersions.designDocumentId, designRow.id),
    orderBy: (v, { desc }) => [desc(v.version)],
  });
  const rawDocument = (versionRow?.documentJson ?? designRow.documentJson) as unknown;
  const fitConfigs = collectVdpTextFitConfigs(rawDocument);
  const baseDoc = designDocumentSchema.parse(rawDocument);

  const csvBuf = await downloadPrivateFile('vdp-inputs', args.csvPath);
  const rows = parseVdpCsv(csvBuf);
  if (rows.length === 0) throw Object.assign(new Error('CSV has no data rows'), { status: 422 });

  const [batch] = await db.insert(vdpBatches).values({
    orderId: order.id,
    createdBy: args.actor.id,
    status: 'processing',
    rowCount: rows.length,
    manifest: { csvPath: args.csvPath, originalName: args.csvOriginalName ?? null },
  }).returning();

  const zip = new JSZip();
  const manifest: VdpManifestRow[] = [];
  let errorCount = 0;

  try {
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const label = String(row.name || row.Name || row.id || i + 1).replace(/[^\w.-]+/g, '_').slice(0, 60) || String(i + 1);
      try {
        const doc = applyVdpRow(baseDoc, row, fitConfigs);
        const preflight = preflightDesign(doc);
        if (!preflight.ok) throw new Error(preflight.issues.map((x) => x.message).join('; '));

        const rendered = await renderDesignToPng(doc, { loadAsset: (src) => loadAsset(src) });
        const pdf = await buildPrintPdf({
          png: rendered.png,
          pageWidthMm: rendered.widthMm,
          pageHeightMm: rendered.heightMm,
          trimWidthMm: doc.canvas.widthMm,
          trimHeightMm: doc.canvas.heightMm,
          bleedMm: doc.canvas.bleedMm,
          dpi: rendered.dpi,
          title: `VDP ${label}`,
          includeCropMarks: true,
        });

        const base = `${String(i + 1).padStart(4, '0')}-${label}`;
        zip.file(`${base}.png`, rendered.png);
        zip.file(`${base}.pdf`, pdf);
        manifest.push({ index: i + 1, label, ok: true, row });
      } catch (error) {
        errorCount++;
        manifest.push({
          index: i + 1,
          label,
          ok: false,
          error: errorMessage(error),
          row,
        });
      }
    }

    const outputManifest = { batchId: batch.id, orderId: order.id, rows: manifest };
    zip.file('manifest.json', JSON.stringify(outputManifest, null, 2));
    const zipBuffer = Buffer.from(await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }));

    const outPath = `orders/${order.id}/vdp/${batch.id}-${randomUUID().slice(0, 8)}.zip`;
    await uploadPrivateFile({ bucket: 'vdp-outputs', path: outPath, body: zipBuffer, contentType: 'application/zip', upsert: true });

    const [outFile] = await db.insert(files).values({
      ownerId: order.customerId,
      orderId: order.id,
      kind: 'vdp_zip',
      bucket: 'vdp-outputs',
      path: outPath,
      originalName: `vdp-batch-${batch.id.slice(0, 8)}.zip`,
      mimeType: 'application/zip',
      sizeBytes: zipBuffer.byteLength,
      metadata: { rowCount: rows.length, errorCount },
    }).returning();

    await db.update(vdpBatches).set({
      status: errorCount === rows.length ? 'failed' : 'completed',
      outputFileId: outFile.id,
      errorCount,
      manifest: { csvPath: args.csvPath, originalName: args.csvOriginalName ?? null, ...outputManifest },
      updatedAt: new Date(),
    }).where(eq(vdpBatches.id, batch.id));

    await writeAudit({
      actorId: args.actor.id,
      actorRole: args.actor.roles[0],
      action: 'vdp.batch_completed',
      entityType: 'vdp_batch',
      entityId: batch.id,
      orderId: order.id,
      after: { rowCount: rows.length, errorCount, outPath },
    });

    const customer = await db.query.users.findFirst({ where: eq(users.id, order.customerId) });
    if (customer) {
      await createNotification({
        userId: customer.id,
        orderId: order.id,
        type: 'vdp_completed',
        title: 'VDP batch completed',
        body: `Variable data batch for order #${order.orderNumber} finished with ${rows.length - errorCount}/${rows.length} successful rows.`,
      }).catch(() => {});
    }

    return {
      batchId: batch.id,
      rowCount: rows.length,
      errorCount,
      outputFileId: outFile.id,
      outPath,
      manifest: outputManifest,
    };
  } catch (error) {
    const message = errorMessage(error);
    await db.update(vdpBatches).set({
      status: 'failed',
      errorCount,
      manifest: {
        csvPath: args.csvPath,
        originalName: args.csvOriginalName ?? null,
        batchId: batch.id,
        orderId: order.id,
        rows: manifest,
        error: message,
      },
      updatedAt: new Date(),
    }).where(eq(vdpBatches.id, batch.id));
    throw error;
  }
}

/** Substitute literal values and fit only text objects bound to CSV columns. */
export function applyVdpRow(
  doc: DesignDocument,
  row: VdpRow,
  fitConfigs?: Map<string, VdpTextFitConfig>,
): DesignDocument {
  const clone: DesignDocument = JSON.parse(JSON.stringify(doc));
  for (const object of clone.objects) {
    if (object.type !== 'text') continue;
    const text = object as TextObjectWithVdpFit;
    const key = (text.placeholder || '').trim();
    if (!key || !Object.prototype.hasOwnProperty.call(row, key)) continue;

    // Deliberately no eval/expression processing: even "=..." is printable text.
    text.text = String(row[key] ?? '');
    const fitted = fitVdpTextObject(text, measureTextObject(text), fitConfigs?.get(text.id));
    Object.assign(text, {
      fontSizePt: fitted.fontSizePt,
      letterSpacingPt: fitted.letterSpacingPt,
    });
  }
  return clone;
}

let measureContext: SKRSContext2D | null = null;

function measureTextObject(text: TextObject): MeasureVdpText {
  ensureFonts();
  if (!measureContext) measureContext = createCanvas(1, 1).getContext('2d');
  const context = measureContext;
  const family = `"${text.fontFamily.replace(/["\\]/g, '')}", sans-serif`;

  return (value, fontSizePt, trackingPt) => {
    context.font = `${text.fontWeight} ${fontSizePt}px ${family}`;
    if (!trackingPt) return context.measureText(value).width;
    let width = 0;
    const characters = Array.from(value);
    for (const character of characters) width += context.measureText(character).width + trackingPt;
    return Math.max(0, width - (characters.length ? trackingPt : 0));
  };
}

function errorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return (message || 'Unknown VDP row error').slice(0, 1000);
}

async function loadAsset(src: string): Promise<Buffer> {
  if (src.startsWith('data:')) {
    const match = src.match(/^data:([^;]+);base64,(.+)$/);
    if (!match) throw new Error('Unsupported data URL');
    return Buffer.from(match[2], 'base64');
  }
  if (/^https?:\/\//i.test(src)) {
    const response = await fetch(src);
    if (!response.ok) throw new Error(`Failed to fetch asset: ${response.status}`);
    return Buffer.from(await response.arrayBuffer());
  }
  return downloadPrivateFile('artwork-originals', src);
}
