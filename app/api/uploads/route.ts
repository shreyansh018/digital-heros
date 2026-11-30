import { NextResponse } from 'next/server';
import { randomUUID } from 'crypto';
import sharp from 'sharp';
import { apiError, requireUser } from '@/lib/auth/server';
import { uploadPrivateFile, createSignedDownloadUrl } from '@/lib/storage';
import { DESIGN_LIMITS } from '@/lib/designs/types';
import { rasterizeArtworkPdf } from '@/lib/artwork/pdf';
import { getDb } from '@/lib/db';
import { files, orders } from '@/lib/db/schema';
import { canAccessOrder } from '@/lib/rbac';
import { and, eq } from 'drizzle-orm';

export const runtime = 'nodejs';
export const maxDuration = 60;

const ACCEPTED = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml']);

/** Resolve a private storage path to a short-lived signed URL for the editor. */
export async function GET(req: Request) {
  try {
    const user = await requireUser();
    const path = new URL(req.url).searchParams.get('path');
    if (!path) return NextResponse.json({ error: 'path is required' }, { status: 400 });

    const db = getDb();
    const storedFile = await db.query.files.findFirst({
      where: and(eq(files.bucket, 'artwork-originals'), eq(files.path, path)),
    });
    if (storedFile?.orderId) {
      const order = await db.query.orders.findFirst({ where: eq(orders.id, storedFile.orderId) });
      if (!order || !canAccessOrder(user, order)) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }
    } else if (storedFile?.ownerId !== user.id && !user.roles.includes('admin')) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    if (!storedFile && !path.startsWith(`designs/${user.id}/`) && !user.roles.includes('admin')) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const url = await createSignedDownloadUrl('artwork-originals', path, 60 * 60);
    return NextResponse.json({ url });
  } catch (e) {
    return apiError(e);
  }
}

export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const form = await req.formData();
    const orderIdValue = form.get('orderId');
    const orderId = typeof orderIdValue === 'string' && orderIdValue ? orderIdValue : null;
    if (orderId) {
      const order = await getDb().query.orders.findFirst({ where: eq(orders.id, orderId) });
      if (!order || !canAccessOrder(user, order)) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }
    }
    const file = form.get('file');
    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'No file provided' }, { status: 400 });
    }

    const filename = file.name.toLowerCase();
    const isPdf = file.type === 'application/pdf' || filename.endsWith('.pdf');
    const isAi = filename.endsWith('.ai');
    const isPdfArtwork = isPdf || isAi;

    if (!ACCEPTED.has(file.type) && !isPdfArtwork) {
      return NextResponse.json(
        { error: 'Unsupported format. Upload PNG, JPG, WebP, SVG, PDF or PDF-compatible AI.' },
        { status: 415 },
      );
    }

    const maxBytes = isPdfArtwork ? 25 * 1024 * 1024 : DESIGN_LIMITS.maxImageBytes;
    if (file.size > maxBytes) {
      return NextResponse.json(
        { error: `File is larger than ${isPdfArtwork ? 25 : 12} MB.` },
        { status: 413 },
      );
    }

    const input = Buffer.from(await file.arrayBuffer());

    if (isPdfArtwork) {
      const rendered = await rasterizeArtworkPdf(input, { dpi: 300 });
      const id = randomUUID();
      const originalExtension = isAi ? 'ai' : 'pdf';
      const originalPath = `designs/${user.id}/${id}-original.${originalExtension}`;
      const previewPath = `designs/${user.id}/${id}-preview.png`;

      await uploadPrivateFile({
        bucket: 'artwork-originals',
        path: originalPath,
        body: input,
        contentType: 'application/pdf',
      });
      await uploadPrivateFile({
        bucket: 'artwork-originals',
        path: previewPath,
        body: rendered.png,
        contentType: 'image/png',
      });

      await getDb().insert(files).values({
        ownerId: user.id,
        orderId,
        kind: 'artwork_pdf',
        bucket: 'artwork-originals',
        path: originalPath,
        originalName: file.name,
        mimeType: 'application/pdf',
        sizeBytes: input.byteLength,
        metadata: {
          previewPath,
          widthMm: rendered.widthMm,
          heightMm: rendered.heightMm,
          widthPx: rendered.widthPx,
          heightPx: rendered.heightPx,
          dpi: rendered.dpi,
          sourceFormat: isAi ? 'pdf-compatible-ai' : 'pdf',
        },
      });

      const url = await createSignedDownloadUrl('artwork-originals', previewPath, 60 * 60);
      return NextResponse.json({
        path: previewPath,
        originalPath,
        url,
        mimeType: 'image/png',
        sourceMimeType: 'application/pdf',
        sizeBytes: rendered.png.byteLength,
        originalSizeBytes: input.byteLength,
        widthPx: rendered.widthPx,
        heightPx: rendered.heightPx,
        widthMm: rendered.widthMm,
        heightMm: rendered.heightMm,
        dpi: rendered.dpi,
      });
    }

    // SVG and WebP become PNG so the print renderer has a predictable path.
    let output: Uint8Array = input;
    let mimeType = file.type;
    let extension = file.type === 'image/png' ? 'png' : file.type === 'image/jpeg' ? 'jpg' : 'png';

    if (file.type === 'image/svg+xml') {
      output = await sharp(input, { density: 384 }).png({ compressionLevel: 9 }).toBuffer();
      mimeType = 'image/png';
      extension = 'png';
    } else if (file.type === 'image/webp') {
      output = await sharp(input).png({ compressionLevel: 9 }).toBuffer();
      mimeType = 'image/png';
      extension = 'png';
    }

    const meta = await sharp(output).metadata();
    if (!meta.width || !meta.height) {
      return NextResponse.json({ error: 'Could not read image dimensions.' }, { status: 422 });
    }
    if (meta.width > 12000 || meta.height > 12000) {
      return NextResponse.json({ error: 'Image is too large (max 12000px per side).' }, { status: 422 });
    }

    const path = `designs/${user.id}/${randomUUID()}.${extension}`;
    await uploadPrivateFile({ bucket: 'artwork-originals', path, body: output, contentType: mimeType });
    await getDb().insert(files).values({
      ownerId: user.id,
      orderId,
      kind: 'upload',
      bucket: 'artwork-originals',
      path,
      originalName: file.name,
      mimeType,
      sizeBytes: output.byteLength,
      metadata: { widthPx: meta.width, heightPx: meta.height },
    });
    const url = await createSignedDownloadUrl('artwork-originals', path, 60 * 60);

    return NextResponse.json({
      path,
      url,
      mimeType,
      sizeBytes: output.byteLength,
      widthPx: meta.width,
      heightPx: meta.height,
    });
  } catch (e) {
    return apiError(e);
  }
}
