import { expect } from '@playwright/test';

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
  const heading = page.locator('[data-test="services-section-card"]');
  const title = heading.getByLabel('Заголовок', { exact: true });
  const previousTitle = await title.inputValue();
  const setHeading = async (value) => {
    await title.fill(value);
    await heading.getByRole('button', { name: 'Сохранить' }).click();
    await expect(heading.locator('.flash--ok')).toBeVisible();
  };
  const visibility = page.locator('[data-test="visibility-card"]');
  const setVisibility = async (value) => {
    await visibility.locator('[data-test="toggle-services-in-nav"]').setChecked(value);
    await visibility.locator('[data-test="toggle-home-services-section"]').setChecked(value);
    await visibility.getByRole('button', { name: 'Сохранить' }).click();
    await expect(visibility.locator('.alert--ok')).toBeVisible();
  };
  await setHeading('Прайс для проверки');
  await setVisibility(false);
  await page.goto('/services');
  await expect(page.locator('.hero-title')).toHaveText('Прайс для проверки');
  await expect(page.locator('header a[href="/services"]')).toHaveCount(0);
  await page.goto('/');
  await expect(page.locator('h1')).toBeVisible();
  await expect(page.locator('section.services')).toHaveCount(0);
  await page.goto('/admin/services');
  await expect(rows).toHaveCount(66);
  const master = visibility.getByRole('checkbox').first();
  await master.uncheck();
  await visibility.getByRole('button', { name: 'Сохранить' }).click();
  await expect(visibility.locator('.alert--ok')).toBeVisible();
  await page.goto('/services');
  await expect(page.getByRole('heading', { name: 'Страница не найдена' })).toBeVisible();
  await page.goto('/');
  await expect(page.locator('.hero')).toBeVisible();
  await expect(page.locator('a[href="/services"]')).toHaveCount(0);
  await page.goto('/admin/services');
  await expect(rows).toHaveCount(66);
  await master.check();
  await setVisibility(true);
  await setHeading(previousTitle);
  await button('Категории').click();
  await button('+ Добавить категорию').click();
  await form.getByLabel('Название').fill('Тестовый раздел');
  await form.getByLabel('Адрес категории').fill('salon-test');
  await save();
  await category.getByTitle('Редактировать').click();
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
  await category.getByTitle('Выше').click();
  await expect(categories.nth(3)).toContainText('Тестовый раздел');
  await category.getByTitle('Деактивировать').click();
  await expect(category).toContainText('скрыта');
  await category.getByTitle('Активировать', { exact: true }).click();
  await expect(category).not.toContainText('скрыта');

  await button('Услуги').click();
  await page.locator('.filter select').selectOption({ label: 'Тестовый раздел' });
  for (const name of ['Первая', 'Тестовая услуга']) {
    await button('+ Добавить услугу').click();
    await form.getByLabel('Название').fill(name);
    await form.getByLabel('Цена от').fill('0');
    await save();
  }
  await expect(service).toContainText('0 ₽');
  await service.getByTitle('Выше').click();
  await expect(rows.first()).toContainText('Тестовая услуга');
  await service.getByTitle('Редактировать').click();
  await form.getByLabel('Описание').fill('Уход за волосами');
  await form.getByLabel('Цена от').fill('700');
  await form.getByLabel('Цена до').fill('950');
  await form.getByLabel('Длительность').fill('45');
  await form.getByLabel('Отметить как популярную').check();
  await save();
  await service.getByTitle('Деактивировать').click();
  await expect(service).toHaveCount(0);
  await page.getByLabel('Показывать неактивные').check();
  await service.getByTitle('Активировать', { exact: true }).click();
  await expect(service.getByTitle('Деактивировать')).toBeVisible();

  await page.goto('/services#cat-salon-test');
  const published = page.locator('#cat-salon-test');
  await expect(published).toBeInViewport();
  await expect(published.getByRole('heading')).toBeInViewport();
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
