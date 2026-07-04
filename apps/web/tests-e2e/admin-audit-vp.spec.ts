import { test } from '@playwright/test';

const VIEWS = [
  { name: 'settings', url: '/admin/settings' },
  { name: 'services', url: '/admin/services' },
  { name: 'blocks', url: '/admin/blocks' },
  { name: 'blocks-edit', url: '/admin/blocks' }, // we just snap the same view
];

test.describe('Visual audit \u2014 admin @ each breakpoint', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/admin/login');
    await page.fill('input[type=email]', 'support@molodost48.ru');
    await page.fill('input[type=password]', 'hunter2-correct-horse');
    await page.click('button.submit');
    await page.waitForURL(/\/admin(\/|$)/);
  });

  for (const v of VIEWS) {
    for (const [name, w, h] of [
      ['desktop', 1440, 900],
      ['tablet', 900, 1000],
      ['mobile', 414, 896],
    ]) {
      test(`${v.name} @ ${name} ${w}x${h}`, async ({ page }) => {
        await page.setViewportSize({ width: w, height: h });
        await page.goto(v.url);
        await page.waitForLoadState('networkidle');
        await page.screenshot({
          path: `tests-e2e/output/audit/admin-${v.name}-${name}.png`,
          fullPage: true,
        });
      });
    }
  }
});
