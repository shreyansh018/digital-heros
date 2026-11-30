import { randomUUID } from 'crypto';
import { eq, and, desc } from 'drizzle-orm';
import { getDb } from '@/lib/db';
import { orders, proofs, files, designVersions, designDocuments, products } from '@/lib/db/schema';
import { uploadPrivateFile, downloadPrivateFile } from '@/lib/storage';
import { writeAudit } from '@/lib/audit';
import { createNotification } from '@/lib/notifications';
import { renderDesignToPng } from './renderer';
import { buildPrintPdf } from './pdf';
import { preflightDesign } from './preflight';
import { designDocumentSchema, emptyDesignDocument } from '@/lib/designs/types';
import type { SessionUser } from '@/lib/rbac';

type RenderKind = 'proof' | 'print';

export async function renderAndStoreProof(args: {
  orderId: string;
  actor?: SessionUser | null;
  designVersionId?: string | null;
}) {
  const db = getDb();
  const order = await db.query.orders.findFirst({ where: eq(orders.id, args.orderId) });
  if (!order) throw Object.assign(new Error('Order not found'), { status: 404 });

  const { doc, designVersionId } = await resolveDesignForOrder(args.orderId, args.designVersionId);
  const preflight = preflightDesign(doc);
  if (!preflight.ok) {
    throw Object.assign(new Error(`Preflight failed: ${preflight.issues.map((i) => i.message).join('; ')}`), {
      status: 422,
      issues: preflight.issues,
    });
  }

  const rendered = await renderDesignToPng(doc, {
    loadAsset: (src) => loadDesignAsset(src),
  });

  const pdf = await buildPrintPdf({
    png: rendered.png,
    pageWidthMm: rendered.widthMm,
    pageHeightMm: rendered.heightMm,
    trimWidthMm: doc.canvas.widthMm,
    trimHeightMm: doc.canvas.heightMm,
    bleedMm: doc.canvas.bleedMm,
    dpi: rendered.dpi,
    title: `Order ${order.orderNumber} Proof`,
    includeCropMarks: true,
  });

  const version = (order.currentProofVersion || 0) + 1;
  const stem = await outputStem(order, `proof-v${version}`);
  const base = `orders/${order.id}/${stem}-${randomUUID().slice(0, 8)}`;
  const previewPath = `${base}-preview.png`;
  const pdfPath = `${base}-proof.pdf`;

  await uploadPrivateFile({
    bucket: 'proofs',
    path: previewPath,
    body: rendered.png,
    contentType: 'image/png',
    upsert: true,
  });
  await uploadPrivateFile({
    bucket: 'proofs',
    path: pdfPath,
    body: pdf,
    contentType: 'application/pdf',
    upsert: true,
  });

  const [previewFile] = await db
    .insert(files)
    .values({
      ownerId: order.customerId,
      orderId: order.id,
      kind: 'proof_preview',
      bucket: 'proofs',
      path: previewPath,
      originalName: `proof-v${version}.png`,
      mimeType: 'image/png',
      sizeBytes: rendered.png.byteLength,
      metadata: { widthPx: rendered.widthPx, heightPx: rendered.heightPx, dpi: rendered.dpi, preflight },
    })
    .returning();

  await db.insert(files).values({
    ownerId: order.customerId,
    orderId: order.id,
    kind: 'proof_pdf',
    bucket: 'proofs',
    path: pdfPath,
    originalName: `proof-v${version}.pdf`,
    mimeType: 'application/pdf',
    sizeBytes: pdf.byteLength,
    metadata: { dpi: rendered.dpi, preflight },
  });

  // Supersede pending proofs.
  await db
    .update(proofs)
    .set({ status: 'superseded' })
    .where(and(eq(proofs.orderId, order.id), eq(proofs.status, 'pending')));

  const [proof] = await db
    .insert(proofs)
    .values({
      orderId: order.id,
      version,
      status: 'pending',
      designVersionId: designVersionId ?? null,
      fileId: previewFile.id,
    })
    .returning();

  await db
    .update(orders)
    .set({
      currentProofVersion: version,
      status: 'proof_generated',
      approvedProofVersion: null,
      approvedBy: null,
      approvedAt: null,
      updatedAt: new Date(),
    })
    .where(eq(orders.id, order.id));

  if (args.actor) {
    await writeAudit({
      actorId: args.actor.id,
      actorRole: args.actor.roles[0],
      action: 'proof.generated',
      entityType: 'proof',
      entityId: proof.id,
      orderId: order.id,
      after: { version, previewPath, pdfPath, preflightOk: preflight.ok },
    });
  }

  // Notify customer (email sent only if Resend configured for their address).
  const customer = await db.query.users.findFirst({ where: (u, { eq }) => eq(u.id, order.customerId) });
  if (customer) {
    await createNotification({
      userId: customer.id,
      orderId: order.id,
      type: 'proof_ready',
      title: `Proof v${version} is ready`,
      body: `A new proof for order #${order.orderNumber} is ready for your review.`,
      email: customer.email ?? undefined,
      template: 'proof_ready',
      data: { orderNumber: String(order.orderNumber), version },
    }).catch((e) => console.error('[notify] proof_ready failed', e));
  }

  return { proof, version, previewPath, pdfPath, preflight };
}

export async function renderAndStorePrintFile(args: { orderId: string; actor?: SessionUser | null }) {
  const db = getDb();
  const order = await db.query.orders.findFirst({ where: eq(orders.id, args.orderId) });
  if (!order) throw Object.assign(new Error('Order not found'), { status: 404 });
  if (!order.approvedProofVersion) {
    throw Object.assign(new Error('Order has no approved proof'), { status: 409 });
  }

  const approvedProof = await db.query.proofs.findFirst({
    where: and(
      eq(proofs.orderId, args.orderId),
      eq(proofs.version, order.approvedProofVersion),
      eq(proofs.status, 'approved'),
    ),
  });
  const { doc } = await resolveDesignForOrder(args.orderId, approvedProof?.designVersionId);
  const preflight = preflightDesign(doc);
  if (!preflight.ok) {
    throw Object.assign(new Error(`Preflight failed: ${preflight.issues.map((i) => i.message).join('; ')}`), {
      status: 422,
      issues: preflight.issues,
    });
  }

  const rendered = await renderDesignToPng(doc, { loadAsset: (src) => loadDesignAsset(src) });
  const pdf = await buildPrintPdf({
    png: rendered.png,
    pageWidthMm: rendered.widthMm,
    pageHeightMm: rendered.heightMm,
    trimWidthMm: doc.canvas.widthMm,
    trimHeightMm: doc.canvas.heightMm,
    bleedMm: doc.canvas.bleedMm,
    dpi: rendered.dpi,
    title: `Order ${order.orderNumber} Print Ready`,
    includeCropMarks: true,
  });

  const stem = await outputStem(order, `print-v${order.approvedProofVersion}`);
  const base = `orders/${order.id}/${stem}-${randomUUID().slice(0, 8)}`;
  const pngPath = `${base}.png`;
  const pdfPath = `${base}.pdf`;

  await uploadPrivateFile({ bucket: 'print-ready', path: pngPath, body: rendered.png, contentType: 'image/png', upsert: true });
  await uploadPrivateFile({ bucket: 'print-ready', path: pdfPath, body: pdf, contentType: 'application/pdf', upsert: true });

  await db.insert(files).values([
    {
      ownerId: order.customerId,
      orderId: order.id,
      kind: 'print_png',
      bucket: 'print-ready',
      path: pngPath,
      originalName: `print-v${order.approvedProofVersion}.png`,
      mimeType: 'image/png',
      sizeBytes: rendered.png.byteLength,
      metadata: { widthPx: rendered.widthPx, heightPx: rendered.heightPx, dpi: rendered.dpi, preflight },
    },
    {
      ownerId: order.customerId,
      orderId: order.id,
      kind: 'print_pdf',
      bucket: 'print-ready',
      path: pdfPath,
      originalName: `print-v${order.approvedProofVersion}.pdf`,
      mimeType: 'application/pdf',
      sizeBytes: pdf.byteLength,
      metadata: { dpi: rendered.dpi, preflight },
    },
  ]);

  if (args.actor) {
    await writeAudit({
      actorId: args.actor.id,
      actorRole: args.actor.roles[0],
      action: 'print.rendered',
      entityType: 'order',
      entityId: order.id,
      orderId: order.id,
      after: { pngPath, pdfPath },
    });
  }

  return { pngPath, pdfPath, preflight };
}

async function resolveDesignForOrder(orderId: string, designVersionId?: string | null) {
  const db = getDb();
  const order = await db.query.orders.findFirst({ where: eq(orders.id, orderId) });
  if (!order) throw Object.assign(new Error('Order not found'), { status: 404 });

  let row = await db.query.designDocuments.findFirst({ where: eq(designDocuments.orderId, orderId) });

  // If no design is attached to the order yet, fall back to the customer's most
  // recent standalone design, or create a blank one from the order's print canvas
  // so proof generation never hard-fails for orders without artwork.
  if (!row) {
    const fallback = await db.query.designDocuments.findFirst({
      where: eq(designDocuments.customerId, order.customerId),
      orderBy: desc(designDocuments.updatedAt),
    });
    if (fallback) {
      // Attach it to this order so subsequent renders reuse it.
      await db.update(designDocuments).set({ orderId: order.id, updatedAt: new Date() }).where(eq(designDocuments.id, fallback.id));
      row = { ...fallback, orderId: order.id };
    } else {
      const { resolveCanvasForOrder } = await import('@/lib/designs/service');
      const canvas = await resolveCanvasForOrder(order.id);
      const empty = emptyDesignDocument(canvas);
      const [created] = await db
        .insert(designDocuments)
        .values({
          orderId: order.id,
          customerId: order.customerId,
          title: `Order ${order.orderNumber} artwork`,
          currentVersion: 1,
          documentJson: empty as unknown as Record<string, unknown>,
          widthMm: String(empty.canvas.widthMm),
          heightMm: String(empty.canvas.heightMm),
          bleedMm: String(empty.canvas.bleedMm),
          dpi: empty.canvas.dpi,
        })
        .returning();
      await db.insert(designVersions).values({
        designDocumentId: created.id,
        version: 1,
        documentJson: empty as unknown as Record<string, unknown>,
        createdBy: order.customerId,
      });
      row = created;
    }
  }

  let versionRow: typeof designVersions.$inferSelect | null = null;
  if (designVersionId) {
    versionRow =
      (await db.query.designVersions.findFirst({
        where: and(eq(designVersions.id, designVersionId), eq(designVersions.designDocumentId, row.id)),
      })) ?? null;
  }
  if (!versionRow) {
    versionRow =
      (await db.query.designVersions.findFirst({
        where: eq(designVersions.designDocumentId, row.id),
        orderBy: desc(designVersions.version),
      })) ?? null;
  }

  const source = (versionRow?.documentJson ?? row.documentJson) as unknown;
  const doc = designDocumentSchema.parse(source);
  return { row, doc, versionRow, designVersionId: versionRow?.id ?? null };
}

async function outputStem(
  order: typeof orders.$inferSelect,
  output: string,
): Promise<string> {
  const db = getDb();
  const product = order.productId
    ? await db.query.products.findFirst({ where: eq(products.id, order.productId) })
    : null;
  const date = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const productType = (product?.slug || 'custom-print').replace(/[^\w.-]+/g, '-');
  return `${order.orderNumber}_${productType}_${date}_${output}`;
}

async function loadDesignAsset(src: string): Promise<Buffer> {
  if (src.startsWith('data:')) {
    const m = src.match(/^data:([^;]+);base64,(.+)$/);
    if (!m) throw new Error('Unsupported data URL');
    return Buffer.from(m[2], 'base64');
  }
  if (/^https?:\/\//i.test(src)) {
    const res = await fetch(src);
    if (!res.ok) throw new Error(`Failed to fetch asset: ${res.status}`);
    return Buffer.from(await res.arrayBuffer());
  }
  // Treat as Supabase private storage path in artwork-originals.
  return downloadPrivateFile('artwork-originals', src);
}
