import { NextResponse } from 'next/server';
import { randomUUID } from 'crypto';
import { eq } from 'drizzle-orm';
import { apiError, requireUser } from '@/lib/auth/server';
import { getDb } from '@/lib/db';
import { files, orders, vdpBatches } from '@/lib/db/schema';
import { createSignedDownloadUrl, uploadPrivateFile } from '@/lib/storage';
import { runVdpBatch } from '@/lib/vdp';
import { assertVdpOrderAccess } from '@/lib/vdp/access';
import { VDP_LIMITS, type VdpManifest } from '@/lib/vdp/shared';

export const runtime = 'nodejs';
export const maxDuration = 120;

const MAX_MULTIPART_BYTES = VDP_LIMITS.maxCsvBytes + 128 * 1024;

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const contentLength = Number(req.headers.get('content-length') || 0);
    if (contentLength > MAX_MULTIPART_BYTES) {
      return NextResponse.json({ error: 'CSV exceeds the 2 MB file-size limit' }, { status: 413 });
    }

    let form: FormData;
    try {
      form = await req.formData();
    } catch {
      return NextResponse.json({ error: 'Invalid multipart form data' }, { status: 400 });
    }

    const orderId = String(form.get('orderId') || '');
    const file = form.get('file');
    if (!orderId) return NextResponse.json({ error: 'orderId is required' }, { status: 400 });
    if (!isUuid(orderId)) return NextResponse.json({ error: 'orderId must be a valid UUID' }, { status: 400 });
    if (!(file instanceof File)) return NextResponse.json({ error: 'CSV file is required' }, { status: 400 });
    if (!file.name.toLowerCase().endsWith('.csv')) {
      return NextResponse.json({ error: 'Only .csv files are supported' }, { status: 415 });
    }
    if (file.size === 0) return NextResponse.json({ error: 'CSV file is empty' }, { status: 422 });
    if (file.size > VDP_LIMITS.maxCsvBytes) {
      return NextResponse.json({ error: 'CSV exceeds the 2 MB file-size limit' }, { status: 413 });
    }

    const db = getDb();
    const order = await db.query.orders.findFirst({ where: eq(orders.id, orderId) });
    if (!order) return NextResponse.json({ error: 'Order not found' }, { status: 404 });
    assertVdpOrderAccess(user, order);

    const buffer = Buffer.from(await file.arrayBuffer());
    const safeName = file.name.replace(/[^\w.-]+/g, '_').slice(0, 160) || 'upload.csv';
    const path = `orders/${orderId}/${randomUUID()}-${safeName}`;
    await uploadPrivateFile({ bucket: 'vdp-inputs', path, body: buffer, contentType: 'text/csv', upsert: true });

    const result = await runVdpBatch({ orderId, actor: user, csvPath: path, csvOriginalName: file.name });
    let downloadUrl: string | null = null;
    try {
      downloadUrl = await createSignedDownloadUrl('vdp-outputs', result.outPath, 60 * 10);
    } catch (error) {
      // The batch and output are already durable. The client can request a new
      // signed URL with GET instead of turning a successful render into a 500.
      console.error('[vdp] Could not sign output URL', error);
    }
    return NextResponse.json({ ...result, downloadUrl }, { status: 201 });
  } catch (error) {
    return apiError(error);
  }
}

/** Return an authorized manifest and a fresh, short-lived ZIP download URL. */
export async function GET(req: Request) {
  try {
    const user = await requireUser();
    const batchId = new URL(req.url).searchParams.get('batchId') || '';
    if (!isUuid(batchId)) return NextResponse.json({ error: 'A valid batchId is required' }, { status: 400 });

    const db = getDb();
    const batch = await db.query.vdpBatches.findFirst({ where: eq(vdpBatches.id, batchId) });
    if (!batch?.orderId) return NextResponse.json({ error: 'VDP batch not found' }, { status: 404 });
    const order = await db.query.orders.findFirst({ where: eq(orders.id, batch.orderId) });
    if (!order) return NextResponse.json({ error: 'Order not found' }, { status: 404 });
    assertVdpOrderAccess(user, order);

    const output = batch.outputFileId
      ? await db.query.files.findFirst({ where: eq(files.id, batch.outputFileId) })
      : null;
    const downloadUrl = output
      ? await createSignedDownloadUrl(output.bucket, output.path, 60 * 10)
      : null;

    return NextResponse.json({
      batchId: batch.id,
      status: batch.status,
      rowCount: batch.rowCount,
      errorCount: batch.errorCount,
      outputFileId: batch.outputFileId,
      outPath: output?.path ?? null,
      manifest: batch.manifest as VdpManifest,
      downloadUrl,
    });
  } catch (error) {
    return apiError(error);
  }
}
