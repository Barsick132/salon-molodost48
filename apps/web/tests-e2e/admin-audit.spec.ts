import { test } from '@playwright/test';

/**
 * Admin visual audit \u2014 logs in via the mock REST (which accepts any
 * credentials) and screenshots every admin page. Captures are written
 * to tests-e2e/output/audit/.
 */
test.describe('Visual audit \u2014 admin (logged in)', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/admin/login');
    await page.fill('input[type=email]', 'support@molodost48.ru');
    await page.fill('input[type=password]', 'hunter2-correct-horse');
    await page.click('button.submit');
    // Wait for the redirect \u2014 we land on /admin by default.
    await page.waitForURL(/\/admin(\/|$)/);
  });

  test('settings page', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/admin/settings');
    await page.waitForLoadState('networkidle');
    await page.screenshot({ path: 'tests-e2e/output/audit/admin-settings.png', fullPage: true });
  });

  test('services page', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/admin/services');
    await page.waitForLoadState('networkidle');
    await page.screenshot({ path: 'tests-e2e/output/audit/admin-services.png', fullPage: true });
  });

  test('blocks page', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/admin/blocks');
    await page.waitForLoadState('networkidle');
    await page.screenshot({ path: 'tests-e2e/output/audit/admin-blocks.png', fullPage: true });
  });

  test('admin layout (services tab on mobile)', async ({ page }) => {
    await page.setViewportSize({ width: 414, height: 896 });
    await page.goto('/admin/services');
    await page.waitForLoadState('networkidle');
    await page.screenshot({
      path: 'tests-e2e/output/audit/admin-services-mobile.png',
      fullPage: true,
    });
  });
});
