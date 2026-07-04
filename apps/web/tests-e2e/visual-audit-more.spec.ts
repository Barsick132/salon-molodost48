import { test } from '@playwright/test';

test.describe('Visual audit \u2014 more pages', () => {
  test('contacts / desktop', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/contacts');
    await page.waitForLoadState('networkidle');
    await page.screenshot({ path: 'tests-e2e/output/audit/contacts-desktop.png', fullPage: true });
  });

  test('contacts / mobile', async ({ page }) => {
    await page.setViewportSize({ width: 414, height: 896 });
    await page.goto('/contacts');
    await page.waitForLoadState('networkidle');
    await page.screenshot({ path: 'tests-e2e/output/audit/contacts-mobile.png', fullPage: true });
  });

  test('not-found / desktop', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/no-such-route');
    await page.waitForLoadState('networkidle');
    await page.screenshot({ path: 'tests-e2e/output/audit/not-found-desktop.png', fullPage: true });
  });
});
