import { expect, test } from '@playwright/test';

/**
 * Screenshot regression — captures the public homepage at desktop
 * and mobile widths. Each test writes a deterministic filename so
 * we can diff against a future baseline.
 *
 * First run creates the screenshots. Set UPDATE_SCREENSHOTS=1 to
 * rewrite the baselines (CI flag).
 */
test.describe('Screenshot regression — public pages', () => {
  test('главная на десктопе (1280×800)', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');
    await expect(page.locator('section.hero')).toBeVisible();
    await page.waitForLoadState('networkidle');
    await page.screenshot({
      path: 'tests-e2e/output/screens/home-desktop.png',
      fullPage: true,
    });
  });

  test('главная на мобилке (375×812)', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/');
    await expect(page.locator('section.hero')).toBeVisible();
    await page.waitForLoadState('networkidle');
    await page.screenshot({
      path: 'tests-e2e/output/screens/home-mobile.png',
      fullPage: true,
    });
  });

  test('главная — только секции, без шапки (через scroll)', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    // Скроллим ко второму блоку (stats)
    await page.locator('section.stats').scrollIntoViewIfNeeded();
    await page.screenshot({
      path: 'tests-e2e/output/screens/home-stats-block.png',
      fullPage: false,
    });
  });
});
