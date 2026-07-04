import { test } from '@playwright/test';

/**
 * Extra-narrow viewport audit (320x568 — iPhone SE 1st gen width).
 * Anything that breaks here is a real bug because the user can
 * actually rotate the device into this size.
 */
test.describe('Visual audit — tiny viewports (320\u2013414)', () => {
  test('public home @ 360', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await page.screenshot({
      path: 'tests-e2e/output/audit/home-tiny.png',
      fullPage: true,
    });
  });

  test('public home @ 320', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await page.screenshot({
      path: 'tests-e2e/output/audit/home-iphone-se.png',
      fullPage: true,
    });
  });

  test('admin login @ 320', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    await page.goto('/admin/login');
    await page.waitForLoadState('networkidle');
    await page.screenshot({
      path: 'tests-e2e/output/audit/admin-login-tiny.png',
      fullPage: true,
    });
  });
});
