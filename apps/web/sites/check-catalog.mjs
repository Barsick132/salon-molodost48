import { expect } from '@playwright/test';

const typography = (locator) =>
  locator.evaluate((el) => {
    const { fontFamily, fontStyle, fontWeight, textTransform } = getComputedStyle(el);
    return { fontFamily, fontStyle, fontWeight, textTransform };
  });

async function checkServicesModule(page) {
  const master = page.getByRole('switch', { name: 'Включить модуль' });
  const priceList = page.getByRole('link', { name: 'Открыть прайс' });
  const blockLink = page.getByRole('link', { name: 'Блок на главной' });
  const block = page.locator('.block-row').filter({ has: page.locator('.tag--catalogue') });
  const toggle = block.locator('.status-toggle');
  const preview = page.locator('section.services');
  const setHeading = async (value) => {
    await page.getByRole('button', { name: 'Настроить модуль' }).click();
    const dialog = page.getByRole('dialog');
    const title = dialog.getByLabel('Заголовок', { exact: true });
    const previous = await title.inputValue();
    await title.fill(value);
    await dialog.getByRole('button', { name: 'Сохранить' }).click();
    await expect(dialog).toHaveCount(0);
    return previous;
  };
  const checkHome = async (enabled, showBlock) => {
    await page.goto('/');
    await expect(page.locator('.hero')).toBeVisible();
    await expect(preview).toHaveCount(showBlock ? 1 : 0);
    await expect(page.locator('header a[href="/services"]')).toHaveCount(enabled ? 1 : 0);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('button', { name: 'Меню', exact: true }).click();
    const menu = page.getByRole('navigation', { name: 'Мобильное меню' });
    await expect(menu).toBeVisible();
    await expect(menu.locator('a[href="/services"]')).toHaveCount(enabled ? 1 : 0);
    await page.setViewportSize({ width: 1280, height: 900 });
  };

  await expect(master).toBeChecked();
  await expect(priceList).toHaveAttribute('href', '/services');
  await expect(page.locator('[data-test="visibility-card"]')).toHaveCount(0);
  const previousTitle = await setHeading('Прайс для проверки');

  // Switching off the module hides the page, menu and even an enabled homepage block.
  await page.setViewportSize({ width: 320, height: 760 });
  const position = await master.boundingBox();
  await master.press('Space');
  await expect(master).not.toBeChecked();
  expect((await master.boundingBox()).y).toBeCloseTo(position.y, 0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await expect(priceList).toHaveCount(0);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/services');
  await expect(page.getByRole('heading', { name: 'Страница не найдена' })).toBeVisible();
  await checkHome(false, false);
  await expect(page.locator('a[href="/services"]')).toHaveCount(0);

  await page.goto('/admin/services');
  await expect(page.locator('.data-row')).toHaveCount(66);
  await expect(master).not.toBeChecked();
  await blockLink.click();
  await expect(page).toHaveURL(/\/admin\/blocks\?focus=catalogue$/);
  await expect(toggle).toBeInViewport();
  await expect(toggle).toBeFocused();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(block.locator('.reason')).toBeVisible();
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');

  // A hidden homepage block stays hidden when the module and its menu link return.
  await page.goto('/admin/services');
  await expect(master).not.toBeChecked();
  await master.click();
  await expect(master).toBeChecked();
  await expect(priceList).toBeVisible();
  await checkHome(true, false);
  await page.goto('/services');
  await expect(page.locator('.hero-title')).toHaveText('Прайс для проверки');
  await expect(page.locator('header a[href="/services"]')).toBeVisible();
  const heading = await typography(page.locator('.hero-title'));
  const wordmark = await typography(page.locator('header .site-wordmark'));

  await page.goto('/admin/services');
  await expect(page.locator('.admin-sidebar .site-wordmark')).toBeVisible();
  expect(await typography(page.locator('.admin-sidebar .site-wordmark'))).toEqual(wordmark);
  expect(await typography(page.locator('.page-head h1'))).toEqual(heading);
  await blockLink.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await checkHome(true, true);
  await expect(preview.locator('h2')).toHaveText('Прайс для проверки');
  await page.goto('/admin/services');
  await setHeading(previousTitle);
}

// This test only runs against the bundled Worker with the in-memory DB and bucket.
export async function checkCatalog(page) {
  const button = (name) => page.getByRole('button', { name, exact: true });
  const form = page.locator('dialog[open]');
  const save = async () => {
    await form.locator('button[type=submit]').click();
    await expect(form).toHaveCount(0);
  };
  const categories = page.locator('.cat-card');
  const category = categories.filter({ hasText: 'Тестовый раздел' });
  const rows = page.locator('.data-row');
  const service = rows.filter({ hasText: 'Тестовая услуга' });
  await page.goto('/admin/services');
  await expect(rows).toHaveCount(66);
  await checkServicesModule(page);
  await page.setViewportSize({ width: 956, height: 870 });
  const difference = await page.locator('.filters').evaluate((filters) => {
    const filter = filters.querySelector('select').getBoundingClientRect();
    const check = filters.querySelector('input[type=checkbox]').getBoundingClientRect();
    return Math.abs(filter.y + filter.height / 2 - check.y - check.height / 2);
  });
  expect(difference).toBeLessThan(1);
  const undo = button('Отменить перенос');
  await expect(rows.first().getByTitle('Выше')).toBeDisabled();
  await expect(rows.nth(29).getByTitle('Ниже')).toBeDisabled();
  await expect(rows.nth(30).getByTitle('Выше')).toBeDisabled();
  await button('Категории').click();
  await button('Добавить категорию').click();
  await form.getByLabel('Название').fill('Тестовый раздел');
  const icon = form.getByRole('combobox', { name: 'Значок', exact: true });
  await icon.click();
  const scissors = form.getByRole('option', { name: 'Ножницы', exact: true });
  await expect(scissors.locator('.lucide-scissors')).toBeVisible();
  await scissors.click();
  await expect(icon.locator('.lucide-scissors')).toBeVisible();
  await expect(icon).toContainText('Ножницы');
  await form.getByLabel('Адрес категории').fill('salon-test');
  await save();
  await category.getByTitle('Редактировать').click();
  await expect(icon).toContainText('Ножницы');
  await form.getByLabel('Описание').fill('Описание категории');
  await form.locator('input[type=file]').setInputFiles({
    name: 'test.svg',
    mimeType: 'image/svg+xml',
    buffer: Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><circle cx="12" cy="12" r="8"/></svg>',
    ),
  });
  await expect(form.locator('img')).toHaveAttribute('src', /^\/media\//);
  await save();
  await category.locator('.grip').dragTo(categories.nth(2));
  await expect(categories.nth(2)).toContainText('Тестовый раздел');
  await undo.click();
  await expect(categories.last()).toContainText('Тестовый раздел');
  await category.getByTitle('Выше').click();
  await expect(categories.nth(3)).toContainText('Тестовый раздел');
  const categorySwitch = category.getByRole('switch', {
    name: 'Активность категории «Тестовый раздел»',
  });
  await expect(categorySwitch).toBeChecked();
  await categorySwitch.press('Space');
  await expect(categorySwitch).not.toBeChecked();
  await expect(category).toContainText('скрыта');
  await category.getByTitle('Активировать', { exact: true }).click();
  await expect(category).not.toContainText('скрыта');
  await expect(categorySwitch).toBeChecked();

  // Leave a confirmation for an empty category open while another tab adds services.
  const other = await page.context().newPage();
  await other.goto('/admin/services');
  await other.getByRole('button', { name: 'Категории', exact: true }).click();
  const otherCategory = other.locator('.cat-card').filter({ hasText: 'Тестовый раздел' });
  await expect(otherCategory).toContainText('0 услуг');
  await otherCategory.getByTitle('Удалить').click();
  const otherDialog = other.getByRole('dialog');
  await expect(otherDialog).toContainText('Удалить категорию');

  await button('Услуги').click();
  await page.locator('.filter select').selectOption({ label: 'Тестовый раздел' });
  for (const name of ['Первая', 'Тестовая услуга']) {
    await button('Добавить услугу').click();
    await form.getByLabel('Название').fill(name);
    await form.getByLabel('Цена от').fill('0');
    await save();
  }
  await expect(service).toContainText('0 ₽');
  const deletion = other.waitForResponse((r) => r.request().method() === 'DELETE');
  await otherDialog.getByRole('button', { name: 'Удалить' }).click();
  expect((await deletion).status()).toBe(409);
  await expect(otherDialog).toContainText('Каталог изменился');
  await otherDialog.getByRole('button', { name: 'OK' }).click();
  await expect(otherCategory).toContainText('2 услуги');
  await other.getByRole('button', { name: 'Услуги', exact: true }).click();
  const otherService = other.locator('.data-row').filter({ hasText: 'Тестовая услуга' });
  await otherService.getByTitle('Редактировать').click();
  await otherDialog.getByLabel('Название').fill('Новый заголовок');

  await service.locator('.grip').dragTo(rows.first());
  await expect(rows.first()).toContainText('Тестовая услуга');
  await undo.click();
  await expect(rows.first()).toContainText('Первая');
  await page.setViewportSize({ width: 320, height: 760 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await service.getByTitle('Выше').click();
  await expect(rows.first()).toContainText('Тестовая услуга');
  await page.setViewportSize({ width: 1280, height: 900 });
  await service.getByTitle('Редактировать').click();
  await form.getByLabel('Описание').fill('Уход за волосами');
  await form.getByLabel('Цена от').fill('700');
  await form.getByLabel('Цена до').fill('950');
  await form.getByLabel('Длительность').fill('45');
  await form.getByLabel('Отметить как популярную').check();
  await save();
  const edit = other.waitForResponse((r) => r.request().method() === 'PATCH');
  await otherDialog.getByRole('button', { name: 'Сохранить' }).click();
  const conflict = await edit;
  expect(conflict.status()).toBe(409);
  expect(conflict.request().postDataJSON()).toEqual({ name: 'Новый заголовок' });
  await expect(otherDialog.getByRole('alert')).toContainText('Каталог изменился');
  await expect(otherDialog.getByLabel('Название')).toHaveValue('Новый заголовок');
  await expect(otherDialog.getByRole('button', { name: 'Сохранить' })).toBeDisabled();
  await otherDialog.getByRole('button', { name: 'Отмена' }).click();
  await expect(otherService).toContainText('700–950 ₽');
  await otherService.getByTitle('Редактировать').click();
  await expect(otherDialog.getByLabel('Цена от')).toHaveValue('700');
  await expect(otherDialog.getByRole('button', { name: 'Сохранить' })).toBeEnabled();
  await otherDialog.getByRole('button', { name: 'Отмена' }).click();
  await other.close();
  const serviceSwitch = service.getByRole('switch', {
    name: 'Активность услуги «Тестовая услуга»',
  });
  await expect(serviceSwitch).toBeChecked();
  await serviceSwitch.click();
  await expect(service).toHaveCount(0);
  await page.getByLabel('Показывать неактивные').check();
  await expect(serviceSwitch).not.toBeChecked();
  await serviceSwitch.click();
  await expect(serviceSwitch).toBeChecked();
  await expect(service.getByTitle('Деактивировать')).toBeVisible();

  await page.goto('/services#cat-salon-test');
  const published = page.locator('#cat-salon-test');
  await expect(published).toBeInViewport();
  await expect(published.getByRole('heading')).toBeInViewport();
  await expect(published.locator('h2 .lucide-scissors')).toBeVisible();
  await expect(published).toContainText('Описание категории');
  await expect(published.locator('img')).toHaveAttribute('src', /^\/media\//);
  const first = published.locator('.service-row').first();
  for (const text of ['Тестовая услуга', 'Уход за волосами', '700–950 ₽', '45 мин', 'Популярное']) {
    await expect(first).toContainText(text);
  }
  await page.goto('/admin/services');
  await service.getByTitle('Удалить').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Удалить' }).click();
  await expect(service).toHaveCount(0);
  await button('Категории').click();
  await category.getByTitle('Удалить').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Удалить' }).click();
  await expect(categories).toHaveCount(4);
  await button('Услуги').click();
  await expect(rows).toHaveCount(66);
  console.log(
    'Category and service creation, editing, photo upload, ordering, visibility, links and deletion passed.',
  );
}
