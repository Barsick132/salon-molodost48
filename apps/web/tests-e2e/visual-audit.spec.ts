import { expect, test } from '@playwright/test';

/**
 * Visual audit — captures the public + admin pages for inspection.
 * Run before/after a CSS pass to compare.
 */
test.describe('Visual audit — public', () => {
  test('home / desktop 1440', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await page.screenshot({
      path: 'tests-e2e/output/audit/home-desktop.png',
      fullPage: true,
    });
  });

  test('home / mobile 414', async ({ page }) => {
    await page.setViewportSize({ width: 414, height: 896 });
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await page.screenshot({
      path: 'tests-e2e/output/audit/home-mobile.png',
      fullPage: true,
    });
  });

  test('admin login / desktop', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/admin/login');
    await page.waitForLoadState('networkidle');
    await page.screenshot({
      path: 'tests-e2e/output/audit/login-desktop.png',
      fullPage: true,
    });
  });

  test('admin login / mobile', async ({ page }) => {
    await page.setViewportSize({ width: 414, height: 896 });
    await page.goto('/admin/login');
    await page.waitForLoadState('networkidle');
    await page.screenshot({
      path: 'tests-e2e/output/audit/login-mobile.png',
      fullPage: true,
    });
  });
});
