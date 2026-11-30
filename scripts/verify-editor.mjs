import postgres from 'postgres';
import crypto from 'node:crypto';
import { chromium } from '@playwright/test';

const BASE = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';

function createSessionToken(uid) {
  const iat = Math.floor(Date.now() / 1000);
  const payload = { uid, iat, exp: iat + 60 * 60 * 24 * 7 };
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', process.env.SESSION_SECRET).update(body).digest('base64url');
  return `${body}.${sig}`;
}

const sql = postgres(process.env.DATABASE_URL, { max: 1, prepare: false });
const out = {};

let browser;
try {
  const [user] = await sql`
    select u.id, u.email, u.firebase_uid from users u
    where exists (select 1 from user_roles r where r.user_id = u.id and r.role = 'admin')
    limit 1
  `;
  if (!user) throw new Error('no admin user found');
  out.user = { email: user.email };

  const token = createSessionToken(user.firebase_uid);

  browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await context.addCookies([
    { name: 'dh_session', value: token, domain: 'localhost', path: '/', httpOnly: true, sameSite: 'Lax' },
  ]);
  const page = await context.newPage();

  const consoleErrors = [];
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
  page.on('pageerror', (e) => consoleErrors.push(`pageerror: ${e.message}`));

  await page.goto(`${BASE}/designer?widthCm=6&heightCm=6`, { waitUntil: 'networkidle', timeout: 45000 });

  out.url = page.url();
  out.heading = await page.locator('h1').first().innerText().catch(() => null);

  // Fabric renders a <canvas> inside the studio wrapper.
  await page.waitForSelector('.studio-canvas-wrap canvas', { timeout: 30000 });
  const canvasBox = await page.locator('.studio-canvas-wrap canvas').first().boundingBox();
  out.canvas = canvasBox ? { width: Math.round(canvasBox.width), height: Math.round(canvasBox.height) } : null;

  // Add a text object.
  await page.getByRole('button', { name: '+ Text' }).click();
  await page.waitForTimeout(400);
  const textarea = page.locator('.studio-fields textarea').first();
  await textarea.fill('GOOD IDEAS STICK.');
  await page.waitForTimeout(300);

  // Change colour + size to prove property binding.
  await page.locator('.studio-fields input[type=number]').first().fill('26');
  await page.waitForTimeout(300);

  out.layersAfterAdd = await page.locator('.studio-layer').count();

  await page.screenshot({ path: '.tmp/editor-before-save.png', fullPage: false });

  // Save.
  await page.getByRole('button', { name: /Save design|Save & submit/ }).click();
  await page.waitForTimeout(2500);

  out.successMessage = await page.locator('.success-text').first().innerText().catch(() => null);
  out.errorMessage = await page.locator('.error-text').first().innerText().catch(() => null);

  await page.screenshot({ path: '.tmp/editor-after-save.png', fullPage: false });

  // Confirm it persisted.
  const designs = await page.evaluate(async () => {
    const res = await fetch('/api/designs?orderId=' + '00000000-0000-0000-0000-000000000000');
    return { status: res.status };
  });
  out.apiProbe = designs;

  const [saved] = await sql`
    select d.id, d.current_version, jsonb_array_length(d.document_json->'objects') as objects
    from design_documents d
    order by d.created_at desc limit 1
  `;
  out.savedDesign = saved ?? null;

  out.consoleErrors = consoleErrors.slice(0, 6);

  await context.close();
} catch (e) {
  out.fatal = e.message;
} finally {
  await browser?.close().catch(() => {});
  await sql.end();
}

console.log(JSON.stringify(out, null, 2));
