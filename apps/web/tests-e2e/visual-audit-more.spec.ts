import { expect, test } from '@playwright/test';

test.describe('Visual audit \u2014 more pages', () => {
  for (const [label, viewport] of [
    ['desktop', { width: 1440, height: 900 }],
    ['mobile', { width: 414, height: 896 }],
  ] as const) {
    test('contacts / ' + label, async ({ page }) => {
      await page.setViewportSize(viewport);
      // The map iframe keeps making requests after the contacts have rendered.
      // Check the actual embed URL without depending on the third-party page.
      await page.route('https://yandex.ru/map-widget/**', (route) =>
        route.fulfill({ contentType: 'text/html', body: '<p>Карта проезда</p>' }),
      );
      await page.goto('/contacts', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('.contact-card .address')).toHaveText('г. Липецк, ул. Пушкина, 4');
      await expect(page.locator('.phones a')).toHaveAttribute('href', 'tel:+79042191999');
      const map = page.getByTitle('Карта проезда');
      await expect(map).toBeVisible();
      const src = new URL((await map.getAttribute('src'))!);
      expect(src.origin).toBe('https://yandex.ru');
      expect(src.searchParams.get('text')).toContain('ул. Пушкина, 4');
      await page.screenshot({ path: 'tests-e2e/output/audit/contacts-' + label + '.png', fullPage: true });
    });
  }

  test('not-found / desktop', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/no-such-route');
    await expect(page.getByRole('heading', { name: 'Страница не найдена' })).toBeVisible();
    await page.screenshot({ path: 'tests-e2e/output/audit/not-found-desktop.png', fullPage: true });
  });
});
