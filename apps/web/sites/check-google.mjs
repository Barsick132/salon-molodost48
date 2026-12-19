import assert from 'node:assert/strict';
import { expect } from '@playwright/test';

const id = 'G-TESTABC123';
const settings = '/api/settings';
export async function checkGoogleSettings({ get, owner, env }) {
  assert.equal((await get(settings)).googleAnalyticsId, undefined);
  try {
    env.GOOGLE_ANALYTICS_ID = id + '"><script>';
    assert.equal((await get(settings)).googleAnalyticsId, undefined);
    env.GOOGLE_ANALYTICS_ID = id;
    assert.equal((await get(settings)).googleAnalyticsId, id);
    for (const headers of [
      owner,
      { dnt: '1' },
      { 'sec-gpc': '1' },
      { 'user-agent': 'Googlebot/2.1' },
    ])
      assert.equal((await get(settings, headers)).googleAnalyticsId, undefined);
  } finally {
    delete env.GOOGLE_ANALYTICS_ID;
  }
}

// Simulate successful script loading without accessing Google. The context-level
// handler prevents all other outbound connections in these browser checks.
export async function checkGoogle(guest, env) {
  env.GOOGLE_ANALYTICS_ID = id;
  let loads = 0;
  await guest.route('https://www.googletagmanager.com/gtag/js**', (route) => {
    expect(route.request().url()).toBe('https://www.googletagmanager.com/gtag/js?id=' + id);
    loads++;
    return route.fulfill({ contentType: 'text/javascript', body: '' });
  });
  const events = () =>
    guest.evaluate(() =>
      Array.from(window.dataLayer || [], (x) => Array.from(x)).filter((x) => x[0] === 'event'),
    );
  try {
    await guest.goto('/?utm_source=vk&private=test-input');
    const banner = guest.locator('aside.consent-bar[aria-label="Аналитика сайта"]');
    await expect(banner).toContainText('Google Analytics');
    await expect(guest.locator('h1.hero__title')).toBeVisible();
    const viewport = guest.viewportSize();
    const dialog = guest.getByRole('dialog', { name: 'Настройки аналитики' });
    for (const size of [
      { width: 960, height: 900 },
      { width: 1280, height: 720 },
      { width: 320, height: 740 },
      { width: 375, height: 812 },
    ]) {
      await guest.setViewportSize(size);
      await expect(guest.locator('header.site-header + main')).toBeVisible();
      await expect
        .poll(() => banner.evaluate((el) => Math.round(el.getBoundingClientRect().bottom)))
        .toBe(size.height);
      await expect
        .poll(() =>
          banner.evaluate((el) =>
            ['.hero__cta-primary', '.cover-base button'].every(
              (selector) =>
                document.querySelector(selector).getBoundingClientRect().bottom <=
                el.getBoundingClientRect().top,
            ),
          ),
        )
        .toBe(true);
      if (size.width === 375) {
        await banner.getByRole('button', { name: 'Настроить аналитику' }).click();
        await expect(dialog.getByRole('checkbox')).toHaveCount(2);
        await expect(dialog.locator('input:checked')).toHaveCount(0);
        await dialog.getByRole('button', { name: 'Закрыть' }).click();
        await expect(dialog).toBeHidden();
      }
      await guest.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await expect
        .poll(() =>
          banner.evaluate(
            (el) =>
              document.querySelector('footer').getBoundingClientRect().bottom <=
              el.getBoundingClientRect().top + 1,
          ),
        )
        .toBe(true);
      await guest.evaluate(() => window.scrollTo(0, 0));
      await expect
        .poll(() => banner.evaluate((el) => Math.round(el.getBoundingClientRect().bottom)))
        .toBe(size.height);
    }
    await guest.setViewportSize({ width: 1280, height: 900 });
    expect(loads).toBe(0);
    const salon = { name: 'Статистика салона', exact: true };
    const google = { name: 'Google Analytics 4', exact: true };
    const save = { name: 'Сохранить выбор', exact: true };
    const preferences = guest.getByRole('button', { name: 'Настройки аналитики' });
    await expect(banner.getByRole('checkbox', salon)).not.toBeChecked();
    await expect(banner.getByRole('checkbox', google)).not.toBeChecked();
    await banner.getByRole('checkbox', salon).check();
    await banner.getByRole('button', save).click();
    await guest.setViewportSize(viewport);
    await preferences.click();
    await expect(dialog.getByRole('checkbox', salon)).toBeChecked();
    await expect(dialog.getByRole('checkbox', google)).not.toBeChecked();
    await dialog.getByRole('checkbox', google).check();
    expect(loads).toBe(0);
    await dialog.getByRole('button', save).click();
    await expect.poll(async () => (await events()).length).toBe(1);
    const book = guest.locator('.hero__cta-primary');
    await book.evaluate((el) => el.addEventListener('click', (e) => e.preventDefault()));
    await book.click();
    await guest.locator('.service-row a').first().click();
    await guest.getByRole('searchbox').fill('test-input');
    await expect
      .poll(async () => (await events()).map((e) => e[1]))
      .toEqual(['page_view', 'booking_click', 'category_click', 'page_view', 'price_search']);
    const logs = await events();
    expect(logs[1][2]).toMatchObject({ salon_area: 'cover', salon_source: 'vk', send_to: id });
    expect(logs[3][2].page_location).toEqual(new URL(guest.url()).origin + '/services');
    expect(JSON.stringify(logs)).not.toMatch(/test-input|utm_source|visitor|session|#cat-/i);
    await preferences.click();
    await dialog.getByRole('checkbox', google).uncheck();
    await dialog.getByRole('button', save).click();
    expect(await guest.evaluate((id) => window['ga-disable-' + id], id)).toBe(true);
    await guest.locator('header a.brand').click();
    await expect(guest.locator('h1.hero__title')).toBeVisible();
    expect(await events()).toEqual(logs);
    expect(loads).toBe(1);
    await preferences.click();
    await expect(dialog.getByRole('checkbox', salon)).toBeChecked();
    await expect(dialog.getByRole('checkbox', google)).not.toBeChecked();
    await dialog.getByRole('button', { name: 'Отклонить все' }).click();
    expect(
      await guest.evaluate(() => localStorage.getItem('molodost.analytics.visit.v1')),
    ).toBeNull();

    console.log(
      'GA4 consent, clean event payloads, SPA page views, click goals and withdrawal passed.',
    );
  } finally {
    delete env.GOOGLE_ANALYTICS_ID;
  }
}
