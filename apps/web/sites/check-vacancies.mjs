import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { expect } from '@playwright/test';

const photo = () => readFile(new URL('../public/images/copper.webp', import.meta.url));

export async function checkVacancyStorage({ fetchSite, owner, get, change, checkHeldListing }) {
  const admin = '/api/admin/vacancies';
  const list = '/api/vacancies';
  const state = () => get(admin, owner);
  const menu = async () => (await get('/api/settings')).vacancies;
  const blockTypes = async () => (await get('/api/admin/blocks', owner)).blocks.map((b) => b.type);
  const initialBlocks = await blockTypes();
  assert.ok(!initialBlocks.includes('vacancies'));
  assert.equal((await fetchSite(admin)).status, 401);
  assert.equal((await fetchSite(list)).status, 404);
  assert.equal(await menu(), null);

  // The browser suite leaves its test vacancies archived in this same in-memory database.
  const initial = await state();
  assert.equal(initial.options.enabled, false);
  assert.ok(initial.items.every((v) => v.archived));
  const oldIds = initial.items.map((v) => v.id);
  let revision = initial.revision;
  const write = async (suffix, body, status = 200, match = revision) => {
    const res = await change('vacancies' + suffix, suffix ? 'PUT' : 'POST', body, {
      ...owner,
      'If-Match': String(match),
    });
    assert.equal(res.status, status, 'vacancies' + suffix);
    if (!res.ok) return;
    const data = await res.json();
    assert.equal(data.revision, ++revision);
    return data.items;
  };
  const options = { enabled: true, title: 'Команда', description: 'Работа в салоне' };
  await write('/options', options);
  assert.equal(await menu(), null);
  assert.equal((await fetchSite(list)).status, 404);

  const upload = (bytes) => {
    const form = new FormData();
    form.append('file', new Blob([bytes], { type: 'image/webp' }), 'studio.webp');
    return fetchSite(admin + '/images', { method: 'POST', headers: owner, body: form });
  };
  assert.equal((await upload('bad image')).status, 415);
  const original = await photo();
  const uploaded = await upload(original);
  assert.equal(uploaded.status, 200);
  const { url: imageUrl } = await uploaded.json();
  assert.match(imageUrl, /^\/api\/vacancies\/images\/[a-f0-9-]+\.webp$/);
  assert.equal((await fetchSite(imageUrl.replace(list + '/images', '/media'))).status, 404);
  const preview = imageUrl.replace(list, admin);
  assert.equal((await fetchSite(preview)).status, 401);
  const checkPhoto = async (visible) => {
    assert.equal((await fetchSite(preview, { headers: owner })).status, 200);
    for (const method of ['GET', 'HEAD']) {
      const response = await fetchSite(imageUrl, { method });
      assert.equal(response.status, visible ? 200 : 404);
      if (visible && method === 'GET') {
        assert.equal(response.headers.get('content-type'), 'image/webp');
        assert.deepEqual(Buffer.from(await response.arrayBuffer()), original);
      }
    }
  };
  await checkPhoto(false);
  const stylist = { title: 'Стилист', description: 'Укладки и окрашивание', imageUrl };
  assert.equal((await change('vacancies', 'POST', stylist, {})).status, 401);
  const foreign = { ...owner, origin: 'https://other.example', 'If-Match': String(revision) };
  assert.equal((await change('vacancies', 'POST', stylist, foreign)).status, 403);
  assert.equal((await change('vacancies', 'POST', stylist)).status, 409);
  await write('', stylist, 409, initial.revision);
  await write('', { ...stylist, title: '   ' }, 400);
  await write('', { ...stylist, applyTo: 'javascript:alert(1)' }, 400);
  await write('', { ...stylist, imageUrl: 'https://example.org/photo.webp' }, 400);
  await write('', { ...stylist, imageUrl: list + '/images/' + crypto.randomUUID() + '.jpg' }, 400);
  const [first] = await write('', stylist);
  const shared = async () => (await fetchSite('/vacancies/' + first.id)).text();
  const sitemap = async () => (await fetchSite('/sitemap.xml')).text();
  const detailPath = '/vacancies/' + first.id;
  await checkHeldListing(detailPath);
  assert.ok((await sitemap()).includes(owner.origin + detailPath));
  assert.match(await shared(), /property="og:title" content="Стилист — /);
  assert.ok(
    (await shared()).includes('property="og:image" content="https://example.org' + imageUrl),
  );
  await checkPhoto(true);
  assert.equal((await menu()).title, options.title);
  const [second] = await write('', {
    title: 'Администратор',
    description: 'Приём гостей',
    applyTo: 'https://example.org/jobs',
  });
  const publicIds = async () => (await get(list)).items.map((v) => v.id);
  assert.deepEqual(await publicIds(), [second.id, first.id]);
  await write('/order', { ids: [first.id, first.id, ...oldIds] }, 400);
  await write('/order', { ids: [first.id, second.id, ...oldIds] });
  assert.deepEqual(await publicIds(), [first.id, second.id]);
  assert.deepEqual(await blockTypes(), initialBlocks);
  await write('/' + first.id, { ...stylist, archived: true });
  assert.ok(!(await sitemap()).includes(first.id));
  assert.equal((await fetchSite(detailPath)).status, 404);
  assert.ok(!(await shared()).includes(imageUrl));
  await checkPhoto(false);
  assert.deepEqual(await publicIds(), [second.id]);
  await write('/' + first.id, { ...stylist, archived: false });
  await checkPhoto(true);
  assert.deepEqual(await publicIds(), [first.id, second.id]);
  await write('/options', { ...options, enabled: false });
  assert.ok(!(await shared()).includes(imageUrl));
  assert.equal(await menu(), null);
  assert.equal((await fetchSite(list)).status, 404);
  await checkPhoto(false);
  assert.equal((await state()).items.length, initial.items.length + 2);
  console.log('Vacancy storage, revision checks, ordering, archives and photo access passed.');
}

export async function checkVacancies(admin, guest) {
  const toggle = admin.getByRole('switch', { name: 'Включить модуль' });
  const modal = admin.getByRole('dialog');
  const button = (name, scope = admin) => scope.getByRole('button', { name, exact: true });
  const field = (name) => modal.getByLabel(name, { exact: true });
  const save = async () => {
    await button('Сохранить', modal).click();
    await expect(modal).toHaveCount(0);
  };
  const title = 'Стилист-колорист';
  const imageAlt = 'Работа мастера с медным оттенком';
  const rows = admin.locator('article.vacancy-row');
  const row = rows.filter({ hasText: title });
  const showArchived = admin.getByRole('checkbox', { name: 'Показать архивные' });
  const nav = guest.locator('header a[href="/vacancies"]');
  const fit = async (page, width) => {
    await page.setViewportSize({ width, height: 840 });
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
      .toBeLessThanOrEqual(width);
  };
  await admin.setViewportSize({ width: 1280, height: 900 });
  await admin.goto('/admin/vacancies');
  await expect(admin.getByRole('link', { name: 'Вакансии' })).toHaveAttribute(
    'href',
    '/admin/vacancies',
  );
  await expect(toggle).not.toBeChecked();
  await expect(admin.getByRole('link', { name: 'Блок на главной' })).toHaveCount(0);
  await button('Настроить модуль').click();
  await field('Описание раздела').fill('Ищем мастеров в Липецке');
  await save();
  await button('Добавить вакансию').click();
  await field('Название вакансии').fill(title);
  await field('Описание').fill('Консультировать клиентов и работать с цветом.');
  await field('Требования').fill('Портфолио\nОпыт сложного окрашивания');
  await field('Зарплата').fill('от 75 000 ₽');
  await field('Куда откликаться').fill('http://example.org');
  await expect(button('Сохранить', modal)).toBeDisabled();
  await field('Куда откликаться').fill('jobs@example.org');
  await modal.locator('input[type=file]').setInputFiles({
    name: 'color.webp',
    mimeType: 'image/webp',
    buffer: await photo(),
  });
  await field('Описание фотографии').fill(imageAlt);
  await modal.getByRole('radio', { name: 'Справа', exact: true }).check();
  const preview = modal.getByLabel('Предпросмотр вакансии');
  await expect(preview).toBeVisible();
  await expect(preview.getByAltText(imageAlt)).toHaveAttribute('src', /^blob:/);
  await expect(preview.getByRole('listitem')).toHaveText([
    'Портфолио',
    'Опыт сложного окрашивания',
  ]);
  await expect(preview.locator('a[href]')).toHaveCount(0);
  await save();
  await expect(row).toBeVisible();
  await button('Редактировать', row).click();
  await expect(preview.getByAltText(imageAlt)).toHaveAttribute(
    'src',
    /^\/api\/admin\/vacancies\/images\//,
  );
  await expect(field('Описание фотографии')).toHaveValue(imageAlt);
  await expect(modal.getByRole('radio', { name: 'Справа', exact: true })).toBeChecked();
  await field('График').fill('Два через два');
  await save();

  // Check an optional-photo vacancy, movement and undo before opening the section.
  await button('Добавить вакансию').click();
  await field('Название вакансии').fill('Визажист');
  await field('Описание').fill('Вечерний макияж');
  await save();
  await expect(rows.first()).toContainText('Визажист');
  await button('Переместить выше «' + title + '»', row).click();
  await expect(rows.first()).toContainText(title);
  await button('Отменить перенос').click();
  await expect(rows.first()).toContainText('Визажист');
  await button('Отправить в архив', rows.first()).click();
  await expect(rows).toHaveCount(1);
  await toggle.click();
  await button('Включить', modal).click();
  await expect(toggle).toBeChecked();
  await admin.reload();
  await expect(toggle).toBeChecked();
  await expect(row).toBeVisible();
  await expect(admin.getByRole('link', { name: 'Блок на главной' })).toHaveCount(0);

  // A separate visitor gets a navigation link but no new homepage section.
  await guest.goto('/');
  await expect(nav).toHaveText('Вакансии');
  await expect(guest.locator('.hero')).toBeVisible();
  await expect(guest.locator('main')).not.toContainText(title);
  await fit(guest, 390);
  await button('Меню', guest).click();
  await guest
    .getByRole('navigation', { name: 'Мобильное меню' })
    .getByRole('link', { name: 'Вакансии' })
    .click();
  await expect(guest.locator('main')).toContainText('Ищем мастеров в Липецке');
  await expect(guest.locator('main')).not.toContainText('Визажист');
  await guest.locator('main a[href^="/vacancies/"]').first().click();
  await expect(guest.locator('h1')).toHaveText(title);
  await expect(guest.locator('link[rel="canonical"]')).toHaveAttribute('href', guest.url());
  await expect(guest).toHaveTitle(new RegExp(title));
  const detail = guest.url();
  await guest.reload();
  const details = guest.locator('main');
  for (const text of [
    'Консультировать клиентов и работать с цветом.',
    'Портфолио',
    'Опыт сложного окрашивания',
    'Два через два',
    'от 75 000 ₽',
  ]) {
    await expect(details).toContainText(text);
  }
  await expect
    .poll(() => guest.getByAltText(imageAlt).evaluate((img) => img.naturalWidth))
    .toBeGreaterThan(0);
  await expect(guest.getByAltText(imageAlt)).toHaveCSS('object-position', '100% 50%');
  await expect(details.getByRole('link', { name: /Откликнуться/ })).toHaveAttribute(
    'href',
    /^mailto:jobs@example\.org(?:\?|$)/,
  );
  for (const width of [320, 768, 1280]) await fit(guest, width);

  const hidden = async () => {
    await guest.goto(detail);
    await expect(guest.locator('h1')).toHaveText('Страница не найдена');
    await guest.goto('/');
    await expect(guest.locator('.hero')).toBeVisible();
    await expect(nav).toHaveCount(0);
  };
  await fit(admin, 390);
  await button('Отправить в архив', row).click();
  await expect(row).toHaveCount(0);
  await hidden();
  await showArchived.check();
  await button('Вернуть из архива', row).click();
  await expect(button('Отправить в архив', row)).toBeVisible();
  await guest.goto(detail);
  await expect(guest.locator('h1')).toHaveText(title);
  await toggle.click();
  await expect(toggle).not.toBeChecked();
  await hidden();
  await button('Отправить в архив', row).click();
  await expect(button('Вернуть из архива', row)).toBeVisible();
  await admin.setViewportSize({ width: 1280, height: 900 });
  console.log('Vacancy editor, photo, navigation, application link and visibility passed.');
}
