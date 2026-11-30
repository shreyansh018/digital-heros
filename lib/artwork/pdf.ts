import { createCanvas } from '@napi-rs/canvas';

export type RasterizedPdf = {
  png: Buffer;
  widthPx: number;
  heightPx: number;
  widthMm: number;
  heightMm: number;
  pageCount: number;
  dpi: number;
};

/**
 * Rasterise a single-page PDF (or PDF-compatible Adobe Illustrator file) for
 * editor/proof rendering. The original upload remains in private storage.
 */
export async function rasterizeArtworkPdf(
  input: Buffer,
  options: { dpi?: number; maxPixels?: number } = {},
): Promise<RasterizedPdf> {
  // AI files are only supported when saved with PDF compatibility. This avoids
  // pretending that proprietary, non-PDF Illustrator data can be rendered.
  if (!input.subarray(0, 5).toString('ascii').startsWith('%PDF-')) {
    throw Object.assign(
      new Error('This AI/PDF file is not PDF-compatible. In Illustrator, enable “Create PDF Compatible File”, or upload a PDF.'),
      { status: 415 },
    );
  }

  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(input),
    disableWorker: true,
    isEvalSupported: false,
  } as any);
  const document = await loadingTask.promise;

  try {
    if (document.numPages !== 1) {
      throw Object.assign(
        new Error(`Upload a single-page PDF. This file contains ${document.numPages} pages.`),
        { status: 422 },
      );
    }

    const page = await document.getPage(1);
    const base = page.getViewport({ scale: 1 });
    const requestedDpi = options.dpi ?? 300;
    const maxPixels = options.maxPixels ?? 40_000_000;
    const desiredScale = requestedDpi / 72;
    const desiredPixels = base.width * base.height * desiredScale * desiredScale;
    const scale = desiredPixels > maxPixels
      ? desiredScale * Math.sqrt(maxPixels / desiredPixels)
      : desiredScale;
    const effectiveDpi = Math.round(scale * 72);
    const viewport = page.getViewport({ scale });
    const widthPx = Math.max(1, Math.ceil(viewport.width));
    const heightPx = Math.max(1, Math.ceil(viewport.height));
    const canvas = createCanvas(widthPx, heightPx);
    const context = canvas.getContext('2d');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, widthPx, heightPx);

    await page.render({
      canvas: canvas as any,
      canvasContext: context as any,
      viewport,
      background: '#ffffff',
    } as any).promise;

    return {
      png: canvas.toBuffer('image/png'),
      widthPx,
      heightPx,
      widthMm: (base.width / 72) * 25.4,
      heightMm: (base.height / 72) * 25.4,
      pageCount: document.numPages,
      dpi: effectiveDpi,
    };
  } finally {
    await loadingTask.destroy();
  }
}
