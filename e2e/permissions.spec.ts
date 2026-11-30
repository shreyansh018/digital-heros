import { test, expect } from '@playwright/test';

test.describe('route protection for signed-out visitors', () => {
  test('admin console redirects to sign-in', async ({ page }) => {
    await page.goto('/admin');
    await expect(page).toHaveURL(/\/login\?next=%2Fadmin/);
  });

  test('production console redirects to sign-in', async ({ page }) => {
    await page.goto('/production');
    await expect(page).toHaveURL(/\/login\?next=%2Fproduction/);
  });

  test('customer account redirects to sign-in', async ({ page }) => {
    await page.goto('/account');
    await expect(page).toHaveURL(/\/login\?next=%2Faccount/);
  });

  test('designer redirects to sign-in', async ({ page }) => {
    await page.goto('/designer');
    await expect(page).toHaveURL(/\/login\?next=%2Fdesigner/);
  });
});

test.describe('public storefront', () => {
  test('product configurator prices instantly and responds to quantity', async ({ page }) => {
    await page.goto('/products/custom-stickers');
    await expect(page.getByText(/Instant rule-based pricing/i)).toBeVisible();

    const total = page.locator('text=/₹[\\d,]+/').first();
    const before = await total.textContent();

    await page.getByLabel('Quantity slider').fill('750');
    await expect(page.getByLabel('Quantity slider')).toHaveValue('750');

    await expect
      .poll(async () => total.textContent(), { message: 'price should recalculate' })
      .not.toBe(before);
  });

  test('storefront does not overflow horizontally on mobile', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    for (const path of ['/', '/products', '/products/custom-stickers']) {
      await page.goto(path);
      const overflow = await page.evaluate(() => {
        const root = document.documentElement;
        return root.scrollWidth - root.clientWidth;
      });
      expect(overflow, `${path} should not overflow horizontally`).toBeLessThanOrEqual(1);
    }
  });

  test('login page offers email and Google sign-in', async ({ page }) => {
    await page.goto('/login');
    await expect(page.getByLabel('Email')).toBeVisible();
    await expect(page.getByRole('button', { name: /continue with google/i })).toBeVisible();
  });
});
