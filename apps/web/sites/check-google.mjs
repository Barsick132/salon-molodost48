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
    const banner = guest.locator('aside[aria-label="Аналитика сайта"]');
    await expect(banner).toContainText('Google Analytics');
    await expect(guest.locator('h1.hero__title')).toBeVisible();
    expect(loads).toBe(0);
    await banner.getByRole('button', { name: 'Разрешить' }).click();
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
    await guest.getByRole('button', { name: 'Настройки аналитики' }).click();
    await guest
      .getByRole('dialog', { name: 'Настройки аналитики' })
      .getByRole('button', { name: 'Отклонить' })
      .click();
    expect(await guest.evaluate((id) => window['ga-disable-' + id], id)).toBe(true);
    await guest.locator('header a.brand').click();
    await expect(guest.locator('h1.hero__title')).toBeVisible();
    expect(await events()).toEqual(logs);
    expect(loads).toBe(1);
    console.log(
      'GA4 consent, clean event payloads, SPA page views, click goals and withdrawal passed.',
    );
  } finally {
    delete env.GOOGLE_ANALYTICS_ID;
  }
}
