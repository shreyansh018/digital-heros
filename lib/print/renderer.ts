import fs from 'node:fs';
import path from 'node:path';
import { createCanvas, loadImage, GlobalFonts, type SKRSContext2D } from '@napi-rs/canvas';
import {
  mmToPx,
  outputPixelSize,
  type DesignCanvas,
  type DesignDocument,
  type DesignObject,
  type ImageObject,
  type RectObject,
  type TextObject,
} from '@/lib/designs/types';

/**
 * Server-side print renderer.
 *
 * Draws the canonical design document at the product's DPI using Skia
 * (@napi-rs/canvas), so output is identical on Windows, Linux and CI — no
 * browser, no native build toolchain.
 */

let fontsReady = false;

export function ensureFonts() {
  if (fontsReady) return;
  const dir = path.join(process.cwd(), 'assets', 'fonts');
  const register = (file: string, family: string) => {
    const full = path.join(dir, file);
    if (fs.existsSync(full)) {
      try {
        GlobalFonts.registerFromPath(full, family);
      } catch {
        /* fall back to system fonts */
      }
    }
  };
  register('Manrope.ttf', 'Manrope');
  register('Inter.ttf', 'Inter');
  register('DMMono-Regular.ttf', 'DM Mono');
  fontsReady = true;
}

export type AssetLoader = (src: string) => Promise<Buffer>;

export type RenderOptions = {
  /** Override output DPI (defaults to the document canvas DPI). */
  dpi?: number;
  /** Render only the trim area, cropping the bleed. */
  trimOnly?: boolean;
  /** Hard ceiling on output pixels to protect the worker. */
  maxPixels?: number;
  loadAsset: AssetLoader;
};

export type RenderResult = {
  png: Buffer;
  widthPx: number;
  heightPx: number;
  dpi: number;
  widthMm: number;
  heightMm: number;
};

const MAX_DEFAULT_PIXELS = 90_000_000; // ~90 MP hard ceiling

export async function renderDesignToPng(
  doc: DesignDocument,
  opts: RenderOptions,
): Promise<RenderResult> {
  ensureFonts();

  const canvas = doc.canvas;
  const dpi = clamp(opts.dpi ?? canvas.dpi, 72, 600);
  const bleedMm = opts.trimOnly ? 0 : canvas.bleedMm;

  const pageWidthMm = canvas.widthMm + bleedMm * 2;
  const pageHeightMm = canvas.heightMm + bleedMm * 2;

  const maxPixels = opts.maxPixels ?? MAX_DEFAULT_PIXELS;
  const rawPixels = mmToPx(pageWidthMm, dpi) * mmToPx(pageHeightMm, dpi);
  const scaleDown = rawPixels > maxPixels ? Math.sqrt(maxPixels / rawPixels) : 1;
  const effectiveDpi = dpi * scaleDown;

  const widthPx = Math.max(1, Math.round(mmToPx(pageWidthMm, effectiveDpi)));
  const heightPx = Math.max(1, Math.round(mmToPx(pageHeightMm, effectiveDpi)));

  const cv = createCanvas(widthPx, heightPx);
  const ctx = cv.getContext('2d');

  ctx.fillStyle = canvas.background || '#ffffff';
  ctx.fillRect(0, 0, widthPx, heightPx);

  const pxPerMm = effectiveDpi / 25.4;
  const bleedPx = bleedMm * pxPerMm;

  ctx.save();
  ctx.translate(bleedPx, bleedPx);

  for (const obj of doc.objects) {
    ctx.save();
    try {
      await drawObject(ctx, obj, { canvas, pxPerMm, dpi: effectiveDpi, loadAsset: opts.loadAsset });
    } catch (err) {
      // A missing asset must not silently produce a blank print file.
      throw new Error(
        `Failed to render object ${obj.id} (${obj.type}): ${(err as Error).message}`,
      );
    } finally {
      ctx.restore();
    }
  }

  ctx.restore();

  const png = await cv.encode('png');
  return {
    png: Buffer.from(png),
    widthPx,
    heightPx,
    dpi: Math.round(effectiveDpi),
    widthMm: pageWidthMm,
    heightMm: pageHeightMm,
  };
}

async function drawObject(
  ctx: SKRSContext2D,
  obj: DesignObject,
  env: { canvas: DesignCanvas; pxPerMm: number; dpi: number; loadAsset: AssetLoader },
) {
  ctx.globalAlpha = obj.opacity ?? 1;

  if (obj.type === 'rect') {
    drawRect(ctx, obj, env);
    return;
  }
  if (obj.type === 'text') {
    drawText(ctx, obj, env);
    return;
  }
  if (obj.type === 'image') {
    await drawImage(ctx, obj, env);
  }
}

function withRotation(
  ctx: SKRSContext2D,
  xPx: number,
  yPx: number,
  widthPx: number,
  heightPx: number,
  rotationDeg: number,
  draw: () => void,
) {
  const centerX = xPx + widthPx / 2;
  const centerY = yPx + heightPx / 2;
  ctx.translate(centerX, centerY);
  if (rotationDeg) ctx.rotate((rotationDeg * Math.PI) / 180);
  ctx.translate(-centerX, -centerY);
  draw();
}

function drawRect(ctx: SKRSContext2D, obj: RectObject, env: { pxPerMm: number }) {
  const x = obj.xMm * env.pxPerMm;
  const y = obj.yMm * env.pxPerMm;
  const w = obj.widthMm * env.pxPerMm;
  const h = obj.heightMm * env.pxPerMm;

  withRotation(ctx, x, y, w, h, obj.rotation, () => {
    roundRectPath(ctx, x, y, w, h, obj.radiusMm * env.pxPerMm);
    ctx.fillStyle = obj.fill;
    ctx.fill();
    if (obj.stroke && obj.strokeWidthMm > 0) {
      ctx.strokeStyle = obj.stroke;
      ctx.lineWidth = Math.max(1, obj.strokeWidthMm * env.pxPerMm);
      ctx.stroke();
    }
  });
}

function roundRectPath(ctx: SKRSContext2D, x: number, y: number, w: number, h: number, r: number) {
  const radius = Math.max(0, Math.min(r, Math.min(w, h) / 2));
  ctx.beginPath();
  if (radius <= 0) {
    ctx.rect(x, y, w, h);
    return;
  }
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.arcTo(x + w, y, x + w, y + radius, radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.arcTo(x + w, y + h, x + w - radius, y + h, radius);
  ctx.lineTo(x + radius, y + h);
  ctx.arcTo(x, y + h, x, y + h - radius, radius);
  ctx.lineTo(x, y + radius);
  ctx.arcTo(x, y, x + radius, y, radius);
  ctx.closePath();
}

function drawText(ctx: SKRSContext2D, obj: TextObject, env: { pxPerMm: number; dpi: number }) {
  const fontSizePx = (obj.fontSizePt / 72) * env.dpi;
  const boxWidthPx = obj.widthMm * env.pxPerMm;
  const x = obj.xMm * env.pxPerMm;
  const y = obj.yMm * env.pxPerMm;

  ctx.font = `${obj.fontWeight} ${fontSizePx}px ${fontFamily(obj.fontFamily)}`;
  ctx.fillStyle = obj.fill;
  ctx.textBaseline = 'top';

  const spacingPx = (obj.letterSpacingPt / 72) * env.dpi;
  const lineHeightPx = fontSizePx * obj.lineHeight;

  const lines = wrapText(ctx, obj.text, boxWidthPx, spacingPx);
  const blockHeight = lines.length * lineHeightPx;

  // Fabric anchors the text box centre; reproduce that so proofs match.
  const boxHeightPx = Math.max(lineHeightPx, blockHeight);
  const startY = y + (boxHeightPx - blockHeight) / 2;

  withRotation(ctx, x, y, boxWidthPx, boxHeightPx, obj.rotation, () => {
    lines.forEach((line, i) => {
      const lineWidth = measureLine(ctx, line, spacingPx);
      let lineX = x;
      if (obj.align === 'center') lineX = x + (boxWidthPx - lineWidth) / 2;
      if (obj.align === 'right') lineX = x + boxWidthPx - lineWidth;
      drawLine(ctx, line, lineX, startY + i * lineHeightPx, spacingPx);
    });
  });
}

async function drawImage(
  ctx: SKRSContext2D,
  obj: ImageObject,
  env: { pxPerMm: number; loadAsset: AssetLoader },
) {
  const buffer = await env.loadAsset(obj.src);
  const img = await loadImage(buffer);

  const boxX = obj.xMm * env.pxPerMm;
  const boxY = obj.yMm * env.pxPerMm;
  const boxW = obj.widthMm * env.pxPerMm;
  const boxH = obj.heightMm * env.pxPerMm;

  withRotation(ctx, boxX, boxY, boxW, boxH, obj.rotation, () => {
    ctx.save();
    ctx.beginPath();
    ctx.rect(boxX, boxY, boxW, boxH);
    ctx.clip();

    const scale =
      obj.fit === 'cover'
        ? Math.max(boxW / img.width, boxH / img.height)
        : Math.min(boxW / img.width, boxH / img.height);

    const drawW = img.width * scale;
    const drawH = img.height * scale;
    const dx = boxX + (boxW - drawW) / 2;
    const dy = boxY + (boxH - drawH) / 2;

    ctx.drawImage(img, dx, dy, drawW, drawH);
    ctx.restore();
  });
}

/* -------------------------------------------------------------------- */
/* Text helpers                                                          */
/* -------------------------------------------------------------------- */

function fontFamily(name: string) {
  // Bundled families render identically everywhere; the rest fall back to a
  // safe system stack so a missing font never blanks the artwork.
  const bundled = new Set(['Manrope', 'Inter', 'DM Mono']);
  if (bundled.has(name)) return `"${name}", sans-serif`;
  const stack: Record<string, string> = {
    Georgia: 'Georgia, serif',
    'Times New Roman': '"Times New Roman", Times, serif',
    Arial: 'Arial, Helvetica, sans-serif',
    Helvetica: 'Helvetica, Arial, sans-serif',
    'Courier New': '"Courier New", monospace',
    Impact: 'Impact, "Arial Black", sans-serif',
  };
  return stack[name] ?? 'Manrope, sans-serif';
}

function measureLine(ctx: SKRSContext2D, text: string, spacingPx: number) {
  if (!spacingPx) return ctx.measureText(text).width;
  let total = 0;
  for (const ch of text) total += ctx.measureText(ch).width + spacingPx;
  return Math.max(0, total - spacingPx);
}

function drawLine(ctx: SKRSContext2D, text: string, x: number, y: number, spacingPx: number) {
  if (!spacingPx) {
    ctx.fillText(text, x, y);
    return;
  }
  let cursor = x;
  for (const ch of text) {
    ctx.fillText(ch, cursor, y);
    cursor += ctx.measureText(ch).width + spacingPx;
  }
}

function wrapText(ctx: SKRSContext2D, text: string, maxWidth: number, spacingPx: number) {
  const paragraphs = String(text ?? '').split(/\r?\n/);
  const lines: string[] = [];

  for (const paragraph of paragraphs) {
    if (!paragraph) {
      lines.push('');
      continue;
    }
    const words = paragraph.split(/(\s+)/).filter((w) => w.length > 0);
    let current = '';

    for (const word of words) {
      const candidate = current + word;
      if (measureLine(ctx, candidate, spacingPx) <= maxWidth || current === '') {
        current = candidate;
      } else {
        lines.push(current.trimEnd());
        current = word.trimStart();
      }
    }
    if (current) lines.push(current.trimEnd());
  }

  return lines.length ? lines : [''];
}

function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, n));
}

/** Convenience: page dimensions for a document at its own DPI. */
export function documentPixelSize(canvas: DesignCanvas, dpi = canvas.dpi) {
  const size = outputPixelSize({ ...canvas, dpi });
  return size;
}
