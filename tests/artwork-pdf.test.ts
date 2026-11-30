import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { rasterizeArtworkPdf } from '@/lib/artwork/pdf';

async function makePdf(pages: number) {
  const document = await PDFDocument.create();
  for (let i = 0; i < pages; i++) document.addPage([72, 144]);
  return Buffer.from(await document.save());
}

describe('finished PDF/AI artwork ingestion', () => {
  it('rasterises a single-page PDF at print resolution', async () => {
    const result = await rasterizeArtworkPdf(await makePdf(1), { dpi: 72 });
    expect(result.pageCount).toBe(1);
    expect(result.widthPx).toBe(72);
    expect(result.heightPx).toBe(144);
    expect(result.widthMm).toBeCloseTo(25.4);
    expect(result.heightMm).toBeCloseTo(50.8);
    expect(result.png.byteLength).toBeGreaterThan(100);
  });

  it('rejects multi-page documents instead of dropping pages', async () => {
    await expect(rasterizeArtworkPdf(await makePdf(2))).rejects.toThrow('single-page PDF');
  });

  it('rejects non-PDF-compatible AI/binary data', async () => {
    await expect(rasterizeArtworkPdf(Buffer.from('not a pdf'))).rejects.toThrow('not PDF-compatible');
  });
});
