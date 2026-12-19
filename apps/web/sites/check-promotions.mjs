import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { expect } from '@playwright/test';

const photo = () => readFile(new URL('../public/images/copper.webp', import.meta.url));

export async function checkPromotionStorage({ fetchSite, owner, get, change, checkHeldListing }) {
  const admin = '/api/admin/promotions';
  const list = '/api/promotions';
  const menu = async () => (await get('/api/settings')).promotions;
  const publicIds = async () => (await get(list)).items.map((item) => item.id);
  const home = async () => get('/api/blocks');
  const selectedIds = async () => (await home()).promotions.map((item) => item.id);
  const initial = await get(admin, owner);
  assert.equal(initial.options.enabled, false);
  assert.equal((await fetchSite(admin)).status, 401);
  assert.equal((await fetchSite(list)).status, 404);
  assert.equal(await menu(), null);
  let revision = initial.revision;
  const write = async (path, body, status = 200, match = revision) => {
    const result = await change('promotions' + path, path ? 'PUT' : 'POST', body, {
      ...owner,
      'If-Match': String(match),
    });
    assert.equal(result.status, status, 'promotions' + path);
    if (!result.ok) return;
    const data = await result.json();
    assert.equal(data.revision, ++revision);
    return data.items;
  };
  const options = { enabled: true, title: 'Предложения салона', description: '' };
  await write('/options', options);
  assert.equal(await menu(), null);
  const form = new FormData();
  form.append('file', new Blob([await photo()], { type: 'image/webp' }), 'color.webp');
  const upload = await fetchSite(admin + '/images', { method: 'POST', headers: owner, body: form });
  assert.equal(upload.status, 200);
  const { url: imageUrl } = await upload.json();
  assert.ok(imageUrl.startsWith(list + '/images/'));
  const preview = imageUrl.replace(list, admin);
  assert.equal((await fetchSite(preview)).status, 401);
  assert.equal((await fetchSite(preview, { headers: owner })).status, 200);
  const details = { title: 'Тон & блеск', description: 'Окрашивание', badge: '−10%', imageUrl };
  assert.equal((await change('promotions', 'POST', details, {})).status, 401);
  await write('', details, 409, initial.revision);
  await write('', { ...details, imageUrl: imageUrl.replace(list, '/api/vacancies') }, 400);
  await write('', { ...details, startDate: '2028-03-01', endDate: '2028-02-29' }, 400);
  const [future] = await write('', { ...details, startDate: '9999-12-31' });
  const [past] = await write('', { ...details, endDate: '2000-01-01' });
  assert.equal(await menu(), null);
  assert.equal((await fetchSite(list)).status, 404);
  assert.equal((await fetchSite(imageUrl)).status, 404);
  const [first] = await write('', details);
  const [second] = await write('', { title: 'Маникюр', description: 'С покрытием' });
  const [other] = await write('', { title: 'Стрижка', description: 'Только для общей страницы' });
  assert.deepEqual(await publicIds(), [other.id, second.id, first.id]);
  assert.equal((await menu()).title, options.title);
  assert.equal((await fetchSite(imageUrl, { method: 'HEAD' })).status, 200);
  const share = async () => (await fetchSite('/promotions/' + first.id)).text();
  const sitemap = async () => (await fetchSite('/sitemap.xml')).text();
  const detailPath = '/promotions/' + first.id;
  await checkHeldListing(detailPath);
  assert.ok((await sitemap()).includes(owner.origin + detailPath));
  assert.ok(!(await sitemap()).includes(future.id));
  assert.ok(!(await sitemap()).includes(past.id));
  assert.match(await share(), /property="og:title" content="Тон &amp; блеск — /);
  assert.ok((await share()).includes(imageUrl));
  const selection = [future.id, first.id, past.id, second.id];
  const block = { type: 'promotions', payload: { selection } };
  const result = await change('blocks', 'POST', block);
  assert.equal(result.status, 200);
  const {
    block: { id },
  } = await result.json();
  const saved = async () =>
    (await get('/api/admin/blocks', owner)).blocks.find((item) => item.id === id);
  const editBlock = async (body) =>
    assert.equal((await change('blocks/' + id, 'PATCH', body)).status, 200);
  assert.deepEqual(await selectedIds(), [first.id, second.id]);
  for (const record of [other, future, past])
    assert.ok(!JSON.stringify(await home()).includes(record.id));
  const ids = [
    second.id,
    first.id,
    other.id,
    past.id,
    future.id,
    ...initial.items.map((item) => item.id),
  ];
  await write('/order', { ids });
  assert.deepEqual(await publicIds(), ids.slice(0, 3));
  assert.deepEqual(await selectedIds(), [first.id, second.id]);
  await write('/' + first.id, { ...details, archived: true });
  assert.ok(!(await sitemap()).includes(first.id));
  assert.equal((await fetchSite(detailPath)).status, 404);
  assert.deepEqual(await selectedIds(), [second.id]);
  assert.equal((await fetchSite(imageUrl)).status, 404);
  assert.ok(!(await share()).includes(imageUrl));
  assert.deepEqual((await saved()).payload.selection, selection);
  await write('/' + first.id, details);
  assert.deepEqual(await selectedIds(), [first.id, second.id]);
  await editBlock({ enabled: false });
  assert.deepEqual(await selectedIds(), []);
  assert.deepEqual(await publicIds(), ids.slice(0, 3));
  await editBlock({ enabled: true, payload: { selection: [] } });
  assert.ok(!(await home()).blocks.some((b) => b.id === id));
  await editBlock({ payload: { selection } });
  await write('/options', { ...options, enabled: false });
  assert.equal(await menu(), null);
  assert.deepEqual(await selectedIds(), []);
  assert.equal((await fetchSite(list)).status, 404);
  assert.equal((await fetchSite(imageUrl)).status, 404);
  assert.deepEqual((await saved()).payload.selection, selection);
  assert.equal((await change('blocks/' + id, 'DELETE')).status, 200);
  console.log(
    'Promotion scheduling, selections, list order, archives and protected photos passed.',
  );
}

export async function checkPromotions(admin, guest) {
  const modal = admin.getByRole('dialog');
  const field = (name) => modal.getByLabel(name, { exact: true });
  const button = (name, scope = admin) => scope.getByRole('button', { name, exact: true });
  const save = async () => {
    await button('Сохранить', modal).click();
    await expect(modal).toHaveCount(0);
  };
  const toggle = admin.getByRole('switch', { name: 'Включить модуль' });
  const rows = admin.locator('.promotion-row');
  const title = 'Сияние цвета';
  const other = 'Маникюр с уходом';
  const extra = 'Предложение для двоих';
  const start = async (name) => {
    await button('Добавить акцию').click();
    await field('Название акции').fill(name);
    await field('Описание').fill('Уход в подарок при первом визите.');
  };
  const fit = async (page, width) => {
    await page.setViewportSize({ width, height: 850 });
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
      .toBeLessThanOrEqual(width);
  };
  await admin.goto('/admin/promotions');
  await expect(toggle).not.toBeChecked();
  await button('Настроить модуль').click();
  await field('Описание раздела').fill('Только в этом сезоне');
  await save();
  await start(title);
  await field('Условия').fill('Для новых гостей салона');
  await field('Метка').fill('−20%');
  await field('Дата начала').fill('2025-01-01');
  await field('Дата окончания').fill('2024-12-31');
  await expect(button('Сохранить', modal)).toBeDisabled();
  await field('Дата окончания').fill('2099-12-31');
  await modal
    .locator('input[type=file]')
    .setInputFiles({ name: 'color.webp', mimeType: 'image/webp', buffer: await photo() });
  await field('Описание фотографии').fill('Медные локоны');
  await expect(
    modal.getByLabel('Предпросмотр акции').getByAltText('Медные локоны'),
  ).toHaveAttribute('src', /^blob:/);
  await save();
  await expect(rows.first().locator('img')).toHaveAttribute(
    'src',
    /^\/api\/admin\/promotions\/images\//,
  );
  await start(other);
  await save();
  await start(extra);
  await save();
  await expect(rows).toHaveCount(3);
  await toggle.click();
  await button('Включить', modal).click();
  await expect(toggle).toBeChecked();
  await admin.getByRole('link', { name: 'Блок на главной' }).click();
  await button(other, modal).click();
  await button(title, modal).click();
  await button('Переместить выше «' + title + '»', modal).click();
  await expect(modal.frameLocator('iframe').locator('.offers h3')).toHaveText([title, other]);
  await save();
  const block = admin.locator('.block-row').filter({ hasText: 'Управлять акциями' });
  await expect(block).toHaveCount(1);
  const home = guest.locator('section.promotions');
  await guest.goto('/');
  await expect(home.locator('h3')).toHaveText([title, other]);
  await expect(home).not.toContainText(extra);
  await home.getByRole('link', { name: 'Все акции' }).click();
  await expect(guest.locator('.offers h2')).toHaveText([extra, other, title]);
  await expect(guest.locator('main')).toContainText('Только в этом сезоне');
  for (const width of [320, 390, 768, 971, 1280]) await fit(guest, width);
  await guest.getByRole('link', { name: title, exact: true }).click();
  await expect(guest.locator('main')).toContainText('Для новых гостей салона');
  await expect(guest.locator('link[rel="canonical"]')).toHaveAttribute('href', guest.url());
  await expect(guest).toHaveTitle(new RegExp(title));
  await expect(guest.locator('main .site-action')).toHaveAttribute('href', /^https:\/\//);
  await expect
    .poll(() => guest.getByAltText('Медные локоны').evaluate((img) => img.naturalWidth))
    .toBeGreaterThan(0);
  await fit(guest, 390);
  await block.locator('.status-toggle').click();
  await expect(block.locator('.status-toggle')).toHaveAttribute('aria-pressed', 'false');
  await guest.goto('/');
  await expect(guest.locator('.hero')).toBeVisible();
  await expect(home).toHaveCount(0);
  await button('Меню', guest).click();
  await guest
    .getByRole('navigation', { name: 'Мобильное меню' })
    .getByRole('link', { name: 'Акции' })
    .click();
  await expect(guest.locator('.offers h2')).toHaveCount(3);
  await block.locator('.status-toggle').click();
  await expect(block.locator('.status-toggle')).toHaveAttribute('aria-pressed', 'true');
  await block.getByRole('link', { name: 'Управлять акциями' }).click();
  await fit(admin, 390);
  const row = rows.filter({ hasText: title });
  await expect(row).toContainText('Выбрана для главной');
  await button('Отправить в архив', row).click();
  await expect(rows).toHaveCount(2);
  // The stale list must revalidate on detail navigation without a document reload.
  await guest.getByRole('link', { name: title, exact: true }).click();
  await expect(guest.locator('main .nf__code')).toHaveText('404');
  await expect(guest.locator('main a.site-action')).toHaveCount(0);
  await expect(guest.getByRole('button', { name: 'На главную' })).toBeVisible();
  await guest.goto('/');
  await expect(home.locator('h3')).toHaveText([other]);
  await admin.getByRole('checkbox', { name: 'Показать архивные' }).check();
  await button('Вернуть из архива', row).click();
  await expect(button('Отправить в архив', row)).toBeVisible();
  await guest.reload();
  await expect(home.locator('h3')).toHaveText([title, other]);
  await toggle.click();
  await expect(toggle).not.toBeChecked();
  await guest.goto('/promotions');
  await expect(guest.locator('h1')).toHaveText('Страница не найдена');
  await expect(guest.locator('header a[href="/promotions"]')).toHaveCount(0);
  // Leave an inactive module for the subsequent isolated storage tests.
  await admin.getByRole('checkbox', { name: 'Показать архивные' }).uncheck();
  for (let count = 3; count; count--) {
    await button('Отправить в архив', rows.first()).click();
    await expect(rows).toHaveCount(count - 1);
  }
  await fit(admin, 1280);
  console.log(
    'Promotion editor, independent home selection, mobile navigation and restore passed.',
  );
}
