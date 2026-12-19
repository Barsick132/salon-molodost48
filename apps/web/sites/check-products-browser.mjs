import { expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

export async function checkProducts(admin, guest) {
  const modal = admin.getByRole('dialog');
  const field = (name) => modal.getByLabel(name, { exact: true });
  const button = (name, scope = admin) => scope.getByRole('button', { name, exact: true });
  const save = async () => {
    await button('Сохранить', modal).click();
    await expect(modal).toHaveCount(0);
  };
  const fit = async (page, width) => {
    await page.setViewportSize({ width, height: 850 });
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
      .toBeLessThanOrEqual(width);
  };
  const toggle = admin.getByRole('switch', { name: 'Включить модуль' });
  const rows = admin.locator('.product-row');
  const title = 'Масло для волос';
  const other = 'Крем для рук';
  const create = async (name) => {
    await button('Добавить товар').click();
    await field('Название товара').fill(name);
    await field('Описание').fill('Уход после салона');
    await field('Цена, ₽').fill('0');
    await expect(button('Сохранить', modal)).toBeDisabled();
    await field('Цена, ₽').fill('1250');
  };

  await admin.goto('/admin/products');
  await expect(toggle).not.toBeChecked();
  await button('Настроить модуль').click();
  await field('Описание раздела').fill('Домашний уход');
  await save();
  await create(title);
  await field('Бренд').fill('M48');
  await field('Категория товара').fill('Для волос');
  await field('Как использовать').fill('Нанести по длине.');
  await field('Демонстрационный товар').check();
  await field('Связанные услуги').selectOption({ index: 1 });
  await modal.locator('input[type=file]').setInputFiles({
    name: 'product.webp',
    mimeType: 'image/webp',
    buffer: await readFile(new URL('../public/images/copper.webp', import.meta.url)),
  });
  await field('Описание фотографии').fill('Флакон');
  await save();
  await create(other);
  const category = modal.getByRole('combobox', { name: 'Категория товара' });
  const picker = button('Показать варианты', modal);
  await expect(picker.locator('.lucide-chevron-down')).toBeVisible();
  await picker.click();
  await modal.getByRole('option', { name: 'Для волос' }).click();
  await expect(category).toHaveValue('Для волос');
  await category.press('ArrowDown');
  await expect(category).toHaveAttribute('aria-expanded', 'true');
  await category.press('Escape');
  await expect(category).toHaveAttribute('aria-expanded', 'false');
  await category.fill('Для рук');
  await save();
  await expect(rows).toHaveCount(2);
  await toggle.click();
  await button('Включить', modal).click();
  await expect(toggle).toBeChecked();
  await admin.getByRole('link', { name: 'Блок на главной' }).click();
  await button(title, modal).click();
  await expect(modal.frameLocator('iframe').locator('.products-display h3')).toHaveText([title]);
  await save();
  const block = admin.locator('.block-row').filter({ hasText: 'Управлять товарами' });
  const home = guest.locator('section.products');
  await guest.goto('/');
  await expect(home.locator('h3')).toHaveText([title]);
  await home.getByRole('link', { name: 'Все товары' }).click();
  await expect(guest.locator('.products-display h2')).toHaveText([other, title]);
  await expect(guest.locator('main')).toContainText('Домашний уход');
  for (const width of [320, 390, 768, 1024, 1280, 1560]) await fit(guest, width);
  await guest.getByRole('link', { name: title, exact: true }).click();
  const detail = guest.locator('.product-detail');
  await expect(detail).toContainText('Нанести по длине.');
  await expect(detail).toContainText('Демонстрационный');
  await expect(detail.locator('a[href^="/services#cat-"]')).toBeVisible();
  await expect(detail.locator('a[href^="tel:"]')).toHaveCount(0);
  await expect(guest.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
  await expect
    .poll(() => detail.getByAltText('Флакон').evaluate((img) => img.naturalWidth))
    .toBeGreaterThan(0);
  const url = guest.url();
  await fit(guest, 360);
  await block.locator('.status-toggle').click();
  await expect(block.locator('.status-toggle')).toHaveAttribute('aria-pressed', 'false');
  await guest.goto('/');
  await expect(guest.locator('.hero')).toBeVisible();
  await expect(home).toHaveCount(0);
  await guest.goto('/products');
  await guest.getByRole('link', { name: other, exact: true }).click();
  await expect(detail.locator('a.site-action')).toBeVisible();
  await block.locator('.status-toggle').click();
  await expect(block.locator('.status-toggle')).toHaveAttribute('aria-pressed', 'true');
  await block.getByRole('link', { name: 'Управлять товарами' }).click();
  await fit(admin, 390);
  const row = rows.filter({ hasText: title });
  await expect(row).toContainText('Выбран для главной');
  await button('Редактировать', row).click();
  await field('Объём').fill('50 мл');
  await save();
  await button('Отправить в архив', row).click();
  await expect(rows).toHaveCount(1);
  await guest.goto(url);
  await expect(guest.locator('.nf__code')).toHaveText('404');
  await guest.goto('/');
  await expect(guest.locator('.hero')).toBeVisible();
  await expect(home).toHaveCount(0);
  await admin.getByLabel('Показать архивные').check();
  await button('Вернуть из архива', row).click();
  await expect(button('Отправить в архив', row)).toBeVisible();
  await guest.reload();
  await expect(home).toContainText('50 мл');
  await toggle.click();
  await expect(toggle).not.toBeChecked();
  await guest.goto('/products');
  await expect(guest.locator('.nf__code')).toHaveText('404');
  await expect(guest.locator('header a[href="/products"]')).toHaveCount(0);
  await admin.getByLabel('Показать архивные').uncheck();
  for (let count = 2; count; count--) {
    await button('Отправить в архив', rows.first()).click();
    await expect(rows).toHaveCount(count - 1);
  }
  await fit(admin, 1280);
  console.log(
    'Products, photos, service links, independent home visibility, demo labels and archive passed.',
  );
}
