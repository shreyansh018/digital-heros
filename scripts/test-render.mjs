import postgres from 'postgres';
import { normalizeDesignDocument } from '../lib/designs/types.ts';

// Quick smoke: render the canonical doc with @napi-rs/canvas.
import { createCanvas, GlobalFonts } from '@napi-rs/canvas';
import fs from 'node:fs';

GlobalFonts.registerFromPath('assets/fonts/Manrope.ttf', 'Manrope');

const doc = normalizeDesignDocument({
  schema: 1,
  canvas: { widthMm: 60, heightMm: 60, bleedMm: 3, safeMarginMm: 5, dpi: 300, colorMode: 'RGB', background: '#ffffff' },
  objects: [
    { type: 'rect', id: 'r1', xMm: 0, yMm: 0, widthMm: 60, heightMm: 60, fill: '#f4f1e8', stroke: null, strokeWidthMm: 0, radiusMm: 0, rotation: 0, opacity: 1, locked: false },
    { type: 'text', id: 't1', xMm: 5, yMm: 20, widthMm: 50, text: 'GOOD IDEAS STICK.', fontFamily: 'Manrope', fontSizePt: 24, fontWeight: 800, fill: '#173c30', align: 'center', lineHeight: 1.1, letterSpacingPt: 0, placeholder: null, rotation: 0, opacity: 1, locked: false },
  ],
});

const pxPerMm = 300 / 25.4;
const w = Math.round((60 + 6) * pxPerMm);
const h = Math.round((60 + 6) * pxPerMm);
const c = createCanvas(w, h);
const ctx = c.getContext('2d');
ctx.fillStyle = '#fff';
ctx.fillRect(0, 0, w, h);
ctx.fillStyle = '#173c30';
ctx.font = '800 96px Manrope';
ctx.textAlign = 'center';
ctx.fillText('SMOKE', w / 2, h / 2);
fs.mkdirSync('.tmp', { recursive: true });
fs.writeFileSync('.tmp/render-smoke.png', c.toBuffer('image/png'));
console.log({ w, h, ok: true });
