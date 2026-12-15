import { expect } from '@playwright/test';

// Called on the isolated Worker browser page. Even the reset only touches in-memory data.
export async function checkBlocks(page) {
  const editUrl = '/admin/blocks';
  const rows = page.locator('.block-row');
  const hero = rows.filter({ has: page.locator('.tag--hero') });
  const drawer = page.locator('dialog.drawer');
  const button = (scope, name) => scope.getByRole('button', { name, exact: true });
  const save = async () => {
    await button(drawer, 'Сохранить').click();
    await expect(drawer).toHaveCount(0);
  };
  const create = async (type) => {
    await button(page, 'Добавить блок').click();
    await drawer.getByLabel('Тип блока').selectOption(type);
  };

  await page.goto(editUrl);
  await expect(rows).toHaveCount(4);
  const initialTypes = await rows.locator('.tag').allTextContents();
  const initialVisibility = await rows.locator('.status-toggle').allTextContents();
  await button(hero, 'Изменить').click();
  const image = drawer.locator('.image-uploader img');
  const picker = page.waitForEvent('filechooser');
  await button(drawer, 'Загрузить').click();
  const chooser = await picker;
  await chooser.setFiles({
    name: 'photo.png',
    mimeType: 'image/png',
    buffer: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
      'base64',
    ),
  });
  await expect(image).toHaveAttribute('src', /^\/media\/.+\.png$/);
  const uploaded = await image.getAttribute('src');
  await drawer.getByLabel('Начало заголовка').fill('Новая обложка');
  await drawer.getByLabel('Продолжение заголовка').fill('салона');
  await drawer.getByLabel('Текст над заголовком').fill('Для наших гостей');
  await drawer.getByLabel('Подзаголовок').fill('Запишитесь к мастеру');
  await drawer.getByLabel('Расположение по вертикали').selectOption('top');
  await drawer.getByLabel('Расположение по горизонтали').selectOption('right');
  await drawer.getByLabel('Прокрутка вниз').selectOption({ label: 'Показывать' });
  await drawer.getByLabel('Светлая подложка').check();
  await drawer.getByLabel('Кнопка 2 · текст').fill('Маршрут');
  await drawer.getByLabel('Кнопка 2 · ссылка').fill('#');
  await button(drawer, 'Сохранить').click();
  await expect(drawer.getByRole('alert')).toBeVisible();
  await drawer.getByLabel('Кнопка 2 · ссылка').fill('/contacts');
  await save();
  await expect(hero).toContainText('Новая обложка салона');

  await page.goto('/');
  const banner = page.locator('.hero');
  await expect(banner.locator('.hero__title')).toContainText('Новая обложка');
  await expect(banner).toContainText('Для наших гостей');
  await expect(banner).toContainText('Запишитесь к мастеру');
  await expect(banner.getByRole('link', { name: /Маршрут/ })).toHaveAttribute('href', '/contacts');
  const cover = banner.locator('.hero__bg img');
  await expect(cover).toHaveAttribute('src', uploaded);
  await expect.poll(() => cover.evaluate((img) => img.naturalWidth)).toBe(1);
  await expect(banner).toHaveClass(/hero--top/);
  await expect(banner).toHaveClass(/hero--h-right/);
  await expect(banner.locator('.hero__bg-overlay')).toBeVisible();
  await expect(banner.locator('.hero__scroll-cue')).toBeVisible();
  await banner.locator('.hero__scroll-cue').click();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);

  await page.goto(editUrl);
  await button(hero, 'Изменить').click();
  await expect(drawer.getByLabel('Расположение по вертикали')).toHaveValue('top');
  await expect(drawer.getByLabel('Расположение по горизонтали')).toHaveValue('right');
  await expect(drawer.getByLabel('Светлая подложка')).toBeChecked();
  await button(drawer, 'Удалить').click();
  await save();

  await create('stats');
  await drawer.getByLabel('Значение').fill('27');
  await drawer.getByLabel('Подпись').fill('новых оттенков');
  await button(drawer, 'Добавить показатель').click();
  await button(drawer, 'Удалить показатель').last().click();
  await save();

  await create('advantages');
  await drawer.getByLabel('Заголовок блока').fill('Наша команда');
  await drawer.getByLabel('Значок').fill('scissors');
  await drawer.getByLabel('Название преимущества').fill('Подбор стрижки');
  await drawer.getByLabel('Описание преимущества').fill('Вместе с мастером');
  await button(drawer, 'Добавить преимущество').click();
  await drawer.getByLabel('Значок').last().fill('✦');
  await drawer.getByLabel('Название преимущества').last().fill('Выбор цвета');
  await button(drawer, 'Добавить преимущество').click();
  await button(drawer, 'Удалить преимущество').last().click();
  await save();

  await create('cta-strip');
  await drawer.getByLabel('Заголовок', { exact: true }).fill('Записаться на консультацию');
  await save();
  const created = rows.filter({ hasText: 'Записаться на консультацию' });
  await expect(rows).toHaveCount(7);
  await button(created, 'Переместить выше').click();
  await expect(rows.nth(5)).toContainText('Записаться на консультацию');
  await button(created, 'На сайте').click();
  await expect(button(created, 'Скрыт')).toBeVisible();
  await page.goto('/');
  await expect(banner.locator('.hero__title')).toContainText('Новая обложка');
  await expect(cover).toHaveCount(0);
  await expect(page.getByText('новых оттенков')).toBeVisible();
  await expect(page.getByText('Подбор стрижки')).toBeVisible();
  await expect(page.getByText('✦', { exact: true })).toBeVisible();
  await expect(page.getByText('Записаться на консультацию')).toHaveCount(0);
  await page.goto(editUrl);
  await button(created, 'Скрыт').click();
  await expect(button(created, 'На сайте')).toBeVisible();
  await page.goto('/');
  await expect(page.getByText('Записаться на консультацию')).toBeVisible();
  await page.goto(editUrl);
  await button(created, 'Переместить ниже').click();
  await expect(rows.nth(6)).toContainText('Записаться на консультацию');
  await button(created, 'Удалить блок').click();
  const cancel = button(page.getByRole('dialog'), 'Отмена');
  await expect(cancel).toBeFocused();
  await cancel.press('Enter');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(created).toBeVisible();
  await button(created, 'Удалить блок').click();
  await button(page.getByRole('dialog'), 'Удалить').click();
  await expect(rows).toHaveCount(6);
  await create('hero');
  await drawer.getByLabel('Начало заголовка').fill('Вторая обложка');
  await save();
  await expect(rows.last()).toContainText('Вторая обложка');
  await button(page, 'Восстановить исходные блоки').click();
  await button(page.getByRole('dialog'), 'Сбросить').click();
  await expect(rows).toHaveCount(4);
  await page.reload();
  await expect(rows.locator('.tag')).toHaveText(initialTypes);
  await expect(rows.locator('.status-toggle')).toHaveText(initialVisibility);
  await button(hero, 'Изменить').click();
  await expect(image).toHaveAttribute('src', '/images/cover.webp');
  await expect(drawer.getByLabel('Начало заголовка')).toHaveValue('');
  await drawer.getByLabel('Начало заголовка').fill('Не сохранять');
  await button(drawer, 'Отмена').click();
  await expect(drawer).toHaveCount(0);
  await expect(hero).not.toContainText('Не сохранять');
}
