import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { expect } from '@playwright/test';

const path = '/api/admin/analytics';
export async function checkAnalyticsStorage({ fetchSite, owner, get, db }) {
  const report = (query = '') => get(path + query, owner);
  const base = {
    consent: true,
    visitor: crypto.randomUUID(),
    session: crypto.randomUUID(),
    action: 'view',
    area: 'content',
    page: 'home',
    source: 'vk',
    device: 'mobile',
  };
  const send = async (fields = {}, headers = {}) =>
    (
      await fetchSite('/api/measure', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', origin: owner.origin, ...headers },
        body: JSON.stringify({ ...base, id: crypto.randomUUID(), ...fields }),
      })
    ).status;
  assert.equal((await fetchSite(path)).status, 401);
  assert.equal(
    (
      await fetchSite(path, {
        headers: { ...owner, 'oai-authenticated-user-email': 'other@example.org' },
      })
    ).status,
    403,
  );
  assert.equal((await get('/api/settings', owner)).analyticsExcluded, true);
  assert.equal((await get('/api/settings')).analyticsExcluded, false);
  for (const query of ['?days=365', '?from=2025-02-30&to=2025-03-01', '?days=7&days=1']) {
    assert.equal((await fetchSite(path + query, { headers: owner })).status, 400);
  }
  db.exec('SAVEPOINT analytics_test');
  try {
    assert.equal(await send({}, { origin: 'https://elsewhere.example' }), 403);
    for (const fields of [
      { consent: false },
      { url: '/' },
      { action: 'search', target: 'text' },
      { page: 'admin' },
      { action: 'category', target: 'unknown' },
    ]) {
      assert.equal(await send(fields), 400);
    }
    for (const headers of [
      owner,
      { dnt: '1' },
      { 'sec-gpc': '1' },
      { 'user-agent': 'Googlebot/2.1' },
    ])
      assert.equal(await send({}, headers), 204);
    assert.equal(await send({ target: 'а'.repeat(600) }), 413);
    const initial = await report();
    assert.equal(initial.firstDay, null);
    assert.equal(initial.trend.length, 7);
    assert.equal(initial.current.visits, 0);
    const id = crypto.randomUUID();
    assert.equal(await send({ id }), 204);
    assert.equal(await send({ id }), 204);
    const cat = (await get('/api/services')).categories[0];
    assert.equal(await send({ action: 'category', area: 'services', target: cat.id }), 204);
    assert.equal(await send({ page: 'services' }), 204);
    for (let i = 0; i < 2; i++)
      assert.equal(await send({ page: 'services', action: 'book', area: 'header' }), 204);
    assert.equal(await send({ action: 'social', area: 'footer', target: 'vk' }), 204);
    assert.equal(await send({ session: crypto.randomUUID(), source: 'direct' }), 204);
    assert.equal(
      await send({ visitor: crypto.randomUUID(), device: 'desktop', page: 'contacts' }),
      204,
    );
    const data = await report();
    assert.deepEqual(data.current, {
      visitors: 2,
      visits: 3,
      views: 4,
      clicks: 4,
      converted: 1,
      convertedVisitors: 1,
      bookings: 1,
    });
    assert.equal(data.goals.find((row) => row.action === 'book').clicks, 2);
    assert.equal(data.goals.find((row) => row.action === 'social').visits, 1);
    assert.equal(data.pages.find((row) => row.page === 'services').converted, 1);
    assert.equal(data.clicks.find((row) => row.action === 'category').target, cat.name);
    assert.equal(data.clicks.find((row) => row.action === 'category').targetId, cat.id);
    assert.equal(data.devices.find((row) => row.label === 'Телефон').visits, 2);
    assert.equal(data.entries.find((row) => row.label === 'Главная').visits, 2);
    assert.equal(data.sources.find((row) => row.label === 'ВКонтакте').visits, 2);
    assert.equal(
      data.activity.reduce((sum, h) => sum + h.views, 0),
      4,
    );
    const stored = db
      .prepare('SELECT visitor,session FROM analytics_events ORDER BY rowid LIMIT 1')
      .get();
    assert.notEqual(stored.visitor, base.visitor);
    assert.notEqual(stored.session, base.session);
    for (const key of [base.visitor, base.session, stored.visitor, stored.session])
      assert.ok(!JSON.stringify(data).includes(key));
    const today = await report('?days=1');
    const yesterday = today.previousTo;
    const copy = db.prepare(`INSERT INTO analytics_events
      (id,recorded_at,day,hour,visitor,session,page,action,area,target,source,device)
      SELECT ?,recorded_at-86400000,?,hour,visitor,session,page,action,area,target,source,device FROM analytics_events WHERE action='view' LIMIT 1`);
    copy.run('previous', yesterday);
    copy.run('expired', '2001-01-01');
    assert.equal(await send(), 204);
    assert.equal((await report('?days=1')).previous.views, 1);
    assert.equal((await report('?from=' + yesterday + '&to=' + yesterday)).trend.length, 24);
    assert.equal(
      db.prepare("SELECT COUNT(*) n FROM analytics_events WHERE id='expired'").get().n,
      0,
    );
    await checkClickTargets(db, send, report);
    for (let i = 0; i < 92; i++) await send({ action: 'phone', area: 'footer' });
    assert.equal(
      db
        .prepare('SELECT COUNT(*) n FROM analytics_events WHERE visitor=? AND recorded_at>?')
        .get(stored.visitor, Date.now() - 60000).n,
      90,
    );
  } finally {
    db.exec('ROLLBACK TO analytics_test; RELEASE analytics_test');
  }
  console.log('Analytics access, retention, deduplication, goals and periods passed.');
}

async function checkClickTargets(db, send, report) {
  const title = 'Новогодняя скидка';
  const first = { id: crypto.randomUUID(), title, startDate: '', endDate: '', archived: false };
  const second = { ...first, id: crypto.randomUUID() };
  const save = () =>
    db
      .prepare(
        "INSERT OR REPLACE INTO promotions(section,document,revision) VALUES('promotions',?,1)",
      )
      .run(JSON.stringify({ options: { enabled: true }, items: [first, second] }));
  save();
  const open = (item) => send({ action: 'promotion', area: 'promotions', target: item.id });
  assert.equal(await open(first), 204);
  assert.equal(await open(second), 204);
  // This is how old, label-only events look after the additive migration.
  db.prepare(
    `INSERT INTO analytics_events
      (id,recorded_at,day,hour,visitor,session,page,action,area,target,source,device)
      SELECT ?,recorded_at,day,hour,visitor,session,page,action,area,target,source,device
      FROM analytics_events WHERE target_id = ? LIMIT 1`,
  ).run('legacy', first.id);
  const groups = async () => (await report()).clicks.filter((row) => row.action === 'promotion');
  assert.deepEqual(
    (await groups()).map((row) => row.targetId).sort(),
    ['', first.id, second.id].sort(),
  );
  first.title = 'Зимняя скидка';
  save();
  assert.equal(await open(first), 204);
  first.archived = true;
  save();
  const rows = await groups();
  assert.equal(rows.length, 3);
  assert.equal(rows[0].targetId, first.id);
  assert.equal(rows[0].target, first.title);
  assert.equal(rows[0].clicks, 2);
  assert.equal(rows[0].visits, 1);
  assert.equal(await open(first), 400);
  const detail = { page: 'promotion', target: first.id };
  assert.equal(await send(detail), 400);
  assert.equal(await send({ ...detail, action: 'book', area: 'promotions' }), 400);
  assert.equal(await send({ ...detail, action: 'book', area: 'header' }), 204);
  assert.equal(await send({ ...detail, action: 'phone', area: 'footer' }), 204);
  const globalClicks = (await report()).clicks.filter((row) => row.page === 'promotion');
  assert.equal(globalClicks.length, 2);
  assert.ok(globalClicks.every((row) => !row.target && !row.targetId));
  const product = { id: crypto.randomUUID(), title: 'Масло', archived: false, price: 1200 };
  const products = db.prepare(
    "INSERT OR REPLACE INTO products(section,document,revision) VALUES('products',?,1)",
  );
  const setProducts = (enabled) =>
    products.run(JSON.stringify({ options: { enabled }, items: [product] }));
  setProducts(true);
  const click = { page: 'products', action: 'product', area: 'products', target: product.id };
  assert.equal(await send(click), 204);
  assert.equal(await send({ page: 'product', target: product.id }), 204);
  const row = (await report()).clicks.find((item) => item.action === 'product');
  assert.equal(row.targetId, product.id);
  assert.equal(row.target, product.title);
  setProducts(false);
  assert.equal(await send(click), 400);
}

export async function checkAnalytics(admin, guest, fetchSite, owner) {
  const button = (scope, name) => scope.getByRole('button', { name, exact: true });
  const snapshot = async () => (await fetchSite(path, { headers: owner })).json();
  const sent = [];
  guest.on('request', (req) => {
    if (new URL(req.url()).pathname === '/api/measure') sent.push(req.postDataJSON());
  });
  await admin.goto('/admin/analytics');
  await expect(admin.locator('h1')).toHaveText('Аналитика');
  await expect(admin.getByText('За этот период пока нет данных')).toBeVisible();
  await guest.goto('/?utm_source=vk&utm_campaign=private');
  await button(guest, 'Отклонить').click();
  await expect(guest.locator('h1.hero__title')).toBeVisible();
  await guest.reload();
  await button(guest, 'Настройки аналитики').click();
  expect(sent).toHaveLength(0);
  const dialog = guest.getByRole('dialog', { name: 'Настройки аналитики' });
  await button(dialog, 'Разрешить').click();
  await expect.poll(async () => (await snapshot()).current.views).toBe(1);
  const book = guest.locator('.hero__cta-primary');
  await book.evaluate((el) => el.addEventListener('click', (event) => event.preventDefault()));
  await book.click();
  await book.click();
  await guest.locator('.service-row a').first().click();
  await guest.getByRole('searchbox').fill('private');
  await expect
    .poll(async () => (await snapshot()).current)
    .toMatchObject({
      views: 2,
      visitors: 1,
      visits: 1,
      converted: 1,
      bookings: 1,
      clicks: 4,
    });
  const data = await snapshot();
  expect(data.clicks).toContainEqual(
    expect.objectContaining({ action: 'book', page: 'home', area: 'cover', clicks: 2, visits: 1 }),
  );
  expect(data.sources[0].label).toBe('ВКонтакте');
  expect(JSON.stringify(sent)).not.toContain('private');
  await button(guest, 'Настройки аналитики').click();
  await button(dialog, 'Отклонить').click();
  expect(
    await guest.evaluate(() => localStorage.getItem('molodost.analytics.visit.v1')),
  ).toBeNull();
  await guest.goto('/contacts');
  await expect(guest.locator('.contact-card .address')).toBeVisible();
  expect(sent).toHaveLength(6);

  await button(admin, 'Обновить').click();
  await button(admin, 'Онлайн-запись').click();
  const clicks = admin.getByRole('table', { name: 'Клики по элементам' });
  await expect(clicks.locator('tbody tr')).toHaveCount(1);
  await expect(clicks).toContainText('Обложка');
  const download = admin.waitForEvent('download');
  await button(admin, 'Скачать CSV').click();
  const csv = await readFile(await (await download).path(), 'utf8');
  expect(csv).toContain('ВКонтакте');
  expect(csv).toContain('Обложка');
  expect(csv).not.toContain(sent[0].visitor);
  await button(admin, 'Выбрать даты').click();
  await admin.getByLabel('С', { exact: true }).fill(data.to);
  await admin.getByLabel('По', { exact: true }).fill(data.to);
  await button(admin, 'Применить').click();
  const tabs = admin.getByRole('group', { name: 'Разделы отчёта' });
  for (const width of [320, 390, 768, 1280]) {
    await admin.setViewportSize({ width, height: 900 });
    for (const name of ['Страницы', 'Клики', 'Источники', 'Входы', 'Устройства', 'По времени']) {
      await button(tabs, name).click();
      expect(
        await admin.evaluate(() => document.documentElement.scrollWidth),
        name + ' at ' + width,
      ).toBeLessThanOrEqual(width);
    }
  }
  console.log(
    'Analytics opt-in, withdrawal, public navigation, report filters, CSV and responsive tabs passed.',
  );
}
