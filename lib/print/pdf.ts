import { PDFDocument } from 'pdf-lib';
import { mmToPt } from '@/lib/designs/types';

export type PdfOptions = {
  png: Buffer;
  pageWidthMm: number;
  pageHeightMm: number;
  trimWidthMm: number;
  trimHeightMm: number;
  bleedMm: number;
  dpi: number;
  title?: string;
  includeCropMarks?: boolean;
};

const MARK_LENGTH_MM = 3;
const MARK_OFFSET_MM = 1.5;
const MARK_THICKNESS_PT = 0.25;

export async function buildPrintPdf(opts: PdfOptions): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  const pageW = mmToPt(opts.pageWidthMm);
  const pageH = mmToPt(opts.pageHeightMm);
  const page = pdf.addPage([pageW, pageH]);

  if (opts.title) pdf.setTitle(opts.title);
  pdf.setProducer('Digital Heroes Print Pipeline');
  pdf.setCreator('Digital Heroes');

  const image = await pdf.embedPng(opts.png);
  page.drawImage(image, { x: 0, y: 0, width: pageW, height: pageH });

  if (opts.includeCropMarks ?? true) {
    drawCropMarks(page, {
      pageWidthMm: opts.pageWidthMm,
      pageHeightMm: opts.pageHeightMm,
      trimWidthMm: opts.trimWidthMm,
      trimHeightMm: opts.trimHeightMm,
      bleedMm: opts.bleedMm,
    });
  }

  // Embed basic print intent metadata in info dict (RGB workflow for now).
  pdf.setSubject(`Print-ready PDF ${opts.trimWidthMm}x${opts.trimHeightMm}mm @ ${opts.dpi}DPI`);

  const bytes = await pdf.save({ useObjectStreams: true });
  return Buffer.from(bytes);
}

function drawCropMarks(
  page: ReturnType<PDFDocument['addPage']>,
  box: { pageWidthMm: number; pageHeightMm: number; trimWidthMm: number; trimHeightMm: number; bleedMm: number },
) {
  const bleedPt = mmToPt(box.bleedMm);
  const trimW = mmToPt(box.trimWidthMm);
  const trimH = mmToPt(box.trimHeightMm);
  const left = bleedPt;
  const bottom = bleedPt;
  const right = left + trimW;
  const top = bottom + trimH;

  const len = mmToPt(MARK_LENGTH_MM);
  const off = mmToPt(MARK_OFFSET_MM);

  const line = (x1: number, y1: number, x2: number, y2: number) => {
    page.drawLine({
      start: { x: x1, y: y1 },
      end: { x: x2, y: y2 },
      thickness: MARK_THICKNESS_PT,
    });
  };

  // Bottom-left
  line(left, bottom - off, left, bottom - off - len);
  line(left - off, bottom, left - off - len, bottom);
  // Bottom-right
  line(right, bottom - off, right, bottom - off - len);
  line(right + off, bottom, right + off + len, bottom);
  // Top-left
  line(left, top + off, left, top + off + len);
  line(left - off, top, left - off - len, top);
  // Top-right
  line(right, top + off, right, top + off + len);
  line(right + off, top, right + off + len, top);
}
