import postgres from 'postgres';
import crypto from 'node:crypto';
import { chromium } from '@playwright/test';

const BASE = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';
const sql = postgres(process.env.DATABASE_URL, { max: 1, prepare: false });
const token = (uid) => {
  const iat = Math.floor(Date.now() / 1000);
  const body = Buffer.from(JSON.stringify({ uid, iat, exp: iat + 3600 })).toString('base64url');
  return `${body}.${crypto.createHmac('sha256', process.env.SESSION_SECRET).update(body).digest('base64url')}`;
};

const result = { pages: {}, consoleErrors: [] };
let browser;
try {
  const [admin] = await sql`
    select u.firebase_uid from users u
    join user_roles r on r.user_id = u.id and r.role = 'admin'
    order by u.created_at limit 1
  `;
  const [order] = await sql`select id from orders order by created_at desc limit 1`;
  if (!admin || !order) throw new Error('Missing admin/order fixtures');

  browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await context.addCookies([{ name: 'dh_session', value: token(admin.firebase_uid), domain: 'localhost', path: '/', httpOnly: true }]);
  const page = await context.newPage();
  page.on('console', (message) => { if (message.type() === 'error') result.consoleErrors.push(message.text()); });
  page.on('pageerror', (error) => result.consoleErrors.push(error.message));

  for (const [name, path, expected] of [
    ['production', '/production', 'Production queue.'],
    ['designs', '/designs', 'Design once.'],
    ['order', `/account/orders/${order.id}`, 'Invoice / receipt'],
  ]) {
    const response = await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle', timeout: 45000 });
    result.pages[name] = {
      status: response.status(),
      expectedText: await page.getByText(expected, { exact: false }).first().isVisible().catch(() => false),
    };
  }
  result.pages.order.hasVdp = await page.getByText('Variable data printing', { exact: false }).isVisible().catch(() => false);
  result.pages.order.hasReorder = await page.getByRole('button', { name: 'One-click reorder' }).isVisible().catch(() => false);

  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const mobilePage = await mobile.newPage();
  await mobilePage.goto(`${BASE}/products`, { waitUntil: 'networkidle', timeout: 45000 });
  await mobilePage.getByRole('button', { name: 'Open navigation' }).click();
  await mobilePage.waitForSelector('#mobile-navigation', { state: 'visible', timeout: 5000 });
  result.mobileNavigation = await mobilePage.getByRole('navigation', { name: 'Mobile navigation' }).isVisible();
  result.mobileProducts = await mobilePage.getByRole('region', { name: 'Product divisions' }).isVisible().catch(() => true);
  await mobile.close();
  await context.close();
} catch (error) {
  result.fatal = error.message;
} finally {
  await browser?.close().catch(() => {});
  await sql.end();
}
console.log(JSON.stringify(result, null, 2));
if (result.fatal || result.consoleErrors.length || Object.values(result.pages).some((page) => !page.expectedText) || !result.mobileNavigation) process.exit(1);
