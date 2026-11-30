import { PDFDocument, StandardFonts, rgb, type PDFFont } from 'pdf-lib';
import type { InvoiceMetadata } from './types';

const PAGE_WIDTH = 595.28;
const PAGE_HEIGHT = 841.89;
const MARGIN = 48;
const GREEN = rgb(23 / 255, 60 / 255, 48 / 255);
const INK = rgb(18 / 255, 20 / 255, 18 / 255);
const MUTED = rgb(105 / 255, 112 / 255, 105 / 255);
const LINE = rgb(216 / 255, 215 / 255, 206 / 255);
const PAPER = rgb(250 / 255, 249 / 255, 244 / 255);
const WHITE = rgb(1, 1, 1);

type TextOptions = {
  x: number;
  y: number;
  size?: number;
  font?: PDFFont;
  color?: ReturnType<typeof rgb>;
  maxWidth?: number;
};

function printable(value: unknown) {
  return String(value ?? '')
    .replace(/[₹]/g, 'INR ')
    .replace(/[–—]/g, '-')
    .replace(/[“”]/g, '"')
    .replace(/[’]/g, "'")
    .replace(/[^\x20-\x7E]/g, '?')
    .replace(/\s+/g, ' ')
    .trim();
}

function fitText(text: string, font: PDFFont, size: number, maxWidth: number) {
  const value = printable(text);
  if (font.widthOfTextAtSize(value, size) <= maxWidth) return value;
  const suffix = '...';
  let result = value;
  while (result.length > 1 && font.widthOfTextAtSize(result + suffix, size) > maxWidth) {
    result = result.slice(0, -1);
  }
  return result + suffix;
}

function wrapText(text: string, font: PDFFont, size: number, maxWidth: number, maxLines: number) {
  const words = printable(text).split(' ');
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
      current = candidate;
      continue;
    }
    if (current) lines.push(current);
    current = word;
    if (lines.length === maxLines) break;
  }
  if (lines.length < maxLines && current) lines.push(current);

  const consumed = lines.join(' ').length;
  if (consumed < printable(text).length && lines.length) {
    lines[lines.length - 1] = fitText(lines[lines.length - 1], font, size, maxWidth);
  }
  return lines.slice(0, maxLines);
}

function money(value: string, currency: string) {
  const amount = Number(value);
  const formatted = Number.isFinite(amount) ? amount.toFixed(2) : '0.00';
  const [whole, decimals] = formatted.split('.');
  return `${printable(currency).toUpperCase()} ${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${decimals}`;
}

function displayDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value.slice(0, 10);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${String(date.getUTCDate()).padStart(2, '0')} ${months[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

function humanizeKey(value: string) {
  const spaced = value
    .replace(/[_-]+/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .trim();
  return spaced ? spaced[0].toUpperCase() + spaced.slice(1) : 'Option';
}

function configurationEntries(configuration: Record<string, unknown>, prefix = '', depth = 0): Array<[string, string]> {
  const entries: Array<[string, string]> = [];
  for (const [key, rawValue] of Object.entries(configuration)) {
    const label = prefix ? `${prefix} ${humanizeKey(key)}` : humanizeKey(key);
    const isObject = rawValue !== null && typeof rawValue === 'object' && !Array.isArray(rawValue);
    if (isObject && depth < 2) {
      entries.push(...configurationEntries(rawValue as Record<string, unknown>, label, depth + 1));
    } else {
      const value = typeof rawValue === 'object' ? JSON.stringify(rawValue) : String(rawValue ?? '');
      entries.push([label, printable(value)]);
    }
  }
  return entries;
}

export async function buildInvoicePdf(invoice: InvoiceMetadata): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const page = pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  const contentWidth = PAGE_WIDTH - MARGIN * 2;

  pdf.setTitle(`Invoice ${invoice.invoiceNumber}`);
  pdf.setAuthor('Digital Heroes');
  pdf.setCreator('Digital Heroes Invoice Service');
  pdf.setProducer('Digital Heroes Invoice Service');
  pdf.setSubject(`Paid invoice for order #${invoice.orderNumber}`);
  pdf.setKeywords(['invoice', 'receipt', invoice.invoiceNumber, invoice.orderNumber]);
  const invoiceDate = new Date(invoice.invoiceDate);
  if (!Number.isNaN(invoiceDate.getTime())) {
    pdf.setCreationDate(invoiceDate);
    pdf.setModificationDate(invoiceDate);
  }

  const text = (value: unknown, options: TextOptions) => {
    const size = options.size ?? 10;
    const font = options.font ?? regular;
    const rendered = options.maxWidth
      ? fitText(printable(value), font, size, options.maxWidth)
      : printable(value);
    page.drawText(rendered, {
      x: options.x,
      y: options.y,
      size,
      font,
      color: options.color ?? INK,
    });
  };
  const rightText = (value: unknown, right: number, y: number, size = 10, font = regular, color = INK) => {
    const rendered = printable(value);
    page.drawText(rendered, { x: right - font.widthOfTextAtSize(rendered, size), y, size, font, color });
  };

  page.drawRectangle({ x: 0, y: PAGE_HEIGHT - 112, width: PAGE_WIDTH, height: 112, color: GREEN });
  text('DIGITAL HEROES', { x: MARGIN, y: PAGE_HEIGHT - 62, size: 20, font: bold, color: WHITE });
  text('Web-to-print, made simple.', { x: MARGIN, y: PAGE_HEIGHT - 84, size: 9, color: rgb(0.85, 0.9, 0.86) });
  rightText('TAX INVOICE / RECEIPT', PAGE_WIDTH - MARGIN, PAGE_HEIGHT - 61, 13, bold, WHITE);
  rightText('PAID', PAGE_WIDTH - MARGIN, PAGE_HEIGHT - 84, 10, bold, rgb(0.88, 0.96, 0.88));

  text('BILLED TO', { x: MARGIN, y: 684, size: 8, font: bold, color: MUTED });
  const customerNameLines = wrapText(invoice.customer.name || 'Customer', bold, 12, 245, 2);
  customerNameLines.forEach((line, index) => text(line, { x: MARGIN, y: 662 - index * 15, size: 12, font: bold, maxWidth: 245 }));
  text(invoice.customer.email, { x: MARGIN, y: 630, size: 9, color: MUTED, maxWidth: 245 });

  const detailsRight = PAGE_WIDTH - MARGIN;
  text('INVOICE DETAILS', { x: 345, y: 684, size: 8, font: bold, color: MUTED });
  text('Invoice number', { x: 345, y: 662, size: 9, color: MUTED });
  rightText(invoice.invoiceNumber, detailsRight, 662, 9, bold);
  text('Invoice date', { x: 345, y: 644, size: 9, color: MUTED });
  rightText(displayDate(invoice.invoiceDate), detailsRight, 644, 9);
  text('Order number', { x: 345, y: 626, size: 9, color: MUTED });
  rightText(`#${invoice.orderNumber}`, detailsRight, 626, 9, bold);

  page.drawLine({ start: { x: MARGIN, y: 600 }, end: { x: PAGE_WIDTH - MARGIN, y: 600 }, thickness: 1, color: LINE });
  page.drawRectangle({ x: MARGIN, y: 558, width: contentWidth, height: 27, color: PAPER });
  text('DESCRIPTION', { x: MARGIN + 10, y: 567, size: 8, font: bold, color: MUTED });
  text('QTY', { x: 353, y: 567, size: 8, font: bold, color: MUTED });
  text('UNIT PRICE', { x: 402, y: 567, size: 8, font: bold, color: MUTED });
  rightText('AMOUNT', PAGE_WIDTH - MARGIN - 10, 567, 8, bold, MUTED);

  const lineItem = invoice.lineItems[0];
  let y = 533;
  const productLines = wrapText(lineItem?.description ?? 'Print order', bold, 11, 280, 2);
  productLines.forEach((line, index) => text(line, { x: MARGIN + 10, y: y - index * 14, size: 11, font: bold, maxWidth: 280 }));
  text(String(lineItem?.quantity ?? 1), { x: 353, y, size: 10 });
  text(money(lineItem?.unitAmount ?? invoice.totals.subtotal, invoice.currency), { x: 402, y, size: 9, maxWidth: 78 });
  rightText(money(lineItem?.subtotal ?? invoice.totals.subtotal, invoice.currency), PAGE_WIDTH - MARGIN - 10, y, 9, bold);
  y -= productLines.length * 14 + 8;

  const configEntries = configurationEntries(lineItem?.configuration ?? {});
  if (configEntries.length) {
    text('Configuration', { x: MARGIN + 10, y, size: 8, font: bold, color: MUTED });
    y -= 15;
    const visibleEntries = configEntries.slice(0, 8);
    for (const [key, value] of visibleEntries) {
      text(`${key}: ${value}`, { x: MARGIN + 18, y, size: 8, color: MUTED, maxWidth: 455 });
      y -= 13;
    }
    if (configEntries.length > visibleEntries.length) {
      text(`+ ${configEntries.length - visibleEntries.length} more configuration option(s)`, {
        x: MARGIN + 18,
        y,
        size: 8,
        color: MUTED,
      });
      y -= 13;
    }
  }

  y = Math.min(y - 12, 340);
  page.drawLine({ start: { x: 300, y }, end: { x: PAGE_WIDTH - MARGIN, y }, thickness: 1, color: LINE });
  y -= 25;
  text('Subtotal', { x: 320, y, size: 10, color: MUTED });
  rightText(money(invoice.totals.subtotal, invoice.currency), detailsRight, y, 10);
  y -= 22;
  const tax = invoice.taxLines[0];
  const taxLabel = tax
    ? `${tax.name} (${Number(tax.ratePercent).toFixed(2)}%${tax.inclusive ? ', included' : ''})`
    : 'Tax';
  text(taxLabel, { x: 320, y, size: 10, color: MUTED, maxWidth: 150 });
  rightText(money(invoice.totals.taxAmount, invoice.currency), detailsRight, y, 10);
  y -= 16;
  page.drawLine({ start: { x: 300, y }, end: { x: PAGE_WIDTH - MARGIN, y }, thickness: 1, color: LINE });
  y -= 27;
  text('Total paid', { x: 320, y, size: 13, font: bold, color: GREEN });
  rightText(money(invoice.totals.total, invoice.currency), detailsRight, y, 13, bold, GREEN);

  page.drawRectangle({ x: MARGIN, y: 90, width: contentWidth, height: 100, color: PAPER });
  text('PAYMENT DETAILS', { x: MARGIN + 14, y: 169, size: 8, font: bold, color: MUTED });
  text('Razorpay payment reference', { x: MARGIN + 14, y: 148, size: 8, color: MUTED });
  text(invoice.payment.providerPaymentId ?? invoice.paymentId, { x: MARGIN + 14, y: 134, size: 10, font: bold, maxWidth: 285 });
  text('Razorpay order reference', { x: MARGIN + 14, y: 113, size: 8, color: MUTED });
  text(invoice.payment.providerOrderId ?? 'Not provided', { x: MARGIN + 14, y: 100, size: 9, maxWidth: 285 });
  text('Captured amount', { x: 378, y: 148, size: 8, color: MUTED });
  rightText(money(invoice.payment.amount, invoice.payment.currency), detailsRight - 14, 134, 10, bold);
  text('Payment date', { x: 378, y: 113, size: 8, color: MUTED });
  rightText(displayDate(invoice.payment.capturedAt ?? invoice.invoiceDate), detailsRight - 14, 100, 9);

  text('Thank you for your order. This receipt confirms captured payment.', {
    x: MARGIN,
    y: 59,
    size: 8,
    color: MUTED,
    maxWidth: contentWidth,
  });
  rightText(`Invoice ${invoice.invoiceNumber}`, detailsRight, 38, 8, regular, MUTED);

  return Buffer.from(await pdf.save({ useObjectStreams: true }));
}
