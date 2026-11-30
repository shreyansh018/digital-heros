import { createCanvas, GlobalFonts } from '@napi-rs/canvas';
import fs from 'node:fs';

const ok = GlobalFonts.registerFromPath('assets/fonts/Manrope.ttf', 'Manrope');
console.log('registered Manrope:', ok);
console.log('registered DM Mono:', GlobalFonts.registerFromPath('assets/fonts/DMMono-Regular.ttf', 'DM Mono'));

function render(weight, size) {
  const c = createCanvas(600, 120);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, 600, 120);
  ctx.fillStyle = '#000';
  ctx.font = `${weight} ${size}px Manrope`;
  ctx.fillText('GOOD IDEAS STICK.', 10, 80);
  return c.toBuffer('image/png');
}

const w400 = render(400, 48);
const w700 = render(700, 48);
const w900 = render(900, 48);

console.log('400 vs 700 identical:', Buffer.compare(w400, w700) === 0);
console.log('700 vs 900 identical:', Buffer.compare(w700, w900) === 0);
console.log('bytes:', { w400: w400.length, w700: w700.length, w900: w900.length });

// Measure actual advance width so we know metrics are real.
for (const w of [400, 700, 900]) {
  const c = createCanvas(10, 10);
  const ctx = c.getContext('2d');
  ctx.font = `${w} 48px Manrope`;
  console.log(`weight ${w} width:`, ctx.measureText('GOOD IDEAS STICK.').width.toFixed(2));
}

fs.writeFileSync('.tmp/font-400.png', w400);
fs.writeFileSync('.tmp/font-700.png', w700);
