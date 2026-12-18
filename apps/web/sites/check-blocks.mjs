import { expect } from '@playwright/test';

// Called on the isolated Worker browser page. Even the reset only touches in-memory data.
export async function checkBlocks(page, hold) {
  const editUrl = '/admin/blocks';
  const rows = page.locator('.block-row');
  const hero = rows.filter({ has: page.locator('.tag--hero') });
  const drawer = page.locator('dialog.drawer');
  const title = drawer.getByLabel('Заголовок', { exact: true });
  const editedTitle = 'Новая обложка салона';
  const button = (scope, name) => scope.getByRole('button', { name, exact: true });
  const save = async () => {
    await button(drawer, 'Сохранить').click();
    await expect(drawer).toHaveCount(0);
  };
  const create = async (type) => {
    await button(page, 'Добавить блок').click();
    await page.locator('dialog.options [data-type="' + type + '"]').click();
  };

  await page.goto(editUrl);
  await expect(rows).toHaveCount(6);
  const initialTypes = await rows.locator('.tag').allTextContents();
  const initialVisibility = await rows.locator('.status-toggle').allTextContents();
  const gallery = rows.filter({ has: page.locator('.tag--gallery') });
  const releaseGallery = hold('/api/admin/gallery');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(gallery).toContainText('Загружаем работы');
  await expect(button(gallery, 'Изменить')).toBeDisabled();
  releaseGallery();
  await expect(button(gallery, 'Изменить')).toBeEnabled();

  await button(hero, 'Изменить').click();
  await expect(title).toHaveValue('Молодость');
  await title.fill('');
  await save();
  await button(hero, 'Изменить').click();
  await expect(title).toHaveValue('');
  await drawer.getByLabel('Текст над заголовком').fill('Обновлённая обложка');
  await save();
  await button(hero, 'Изменить').click();
  await expect(title).toHaveValue('');
  await expect(drawer.getByLabel(/(Начало|Продолжение) заголовка/)).toHaveCount(0);
  const image = drawer.locator('.image-uploader img');
  const uploadPhoto = async () => {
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
    return image.getAttribute('src');
  };
  const motion = drawer.getByLabel('Анимация блока');
  await expect(motion).toBeChecked();
  await motion.uncheck();
  const uploaded = await uploadPhoto();
  await button(drawer, 'Выбрать фото 2').click();
  await expect(image).toHaveAttribute('src', '/images/manicure.webp');
  await button(drawer, 'Удалить').click();
  await expect(image).toHaveAttribute('src', '/images/copper.webp');
  await button(drawer, 'Добавить фото').click();
  const additional = await uploadPhoto();
  await button(drawer, 'Переместить фото влево').click();
  await expect(button(drawer, 'Выбрать фото 2')).toHaveAttribute('aria-pressed', 'true');
  await expect(image).toHaveAttribute('src', additional);
  expect(await drawer.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  await title.fill(editedTitle);
  await button(drawer, 'Предпросмотр').click();
  await expect(drawer.frameLocator('iframe').locator('.hero__title')).toHaveText(editedTitle);
  await button(drawer, 'К форме').click();
  await drawer.getByLabel('Текст над заголовком').fill('Для наших гостей');
  await drawer.getByLabel('Подзаголовок').fill('Запишитесь к мастеру');
  await drawer.getByLabel('Расположение по вертикали').selectOption('top');
  await drawer.getByLabel('Расположение по горизонтали').selectOption('right');
  await drawer.getByLabel('Прокрутка вниз').selectOption({ label: 'Показывать' });
  await drawer.getByLabel('Усилить подложку').check();
  await drawer.getByLabel('Кнопка 2 · текст').fill('Маршрут');
  await drawer.getByLabel('Кнопка 2 · ссылка').fill('#');
  await button(drawer, 'Сохранить').click();
  await expect(drawer.getByRole('alert')).toBeVisible();
  await drawer.getByLabel('Кнопка 2 · ссылка').fill('/contacts');
  await save();
  await expect(hero).toContainText(editedTitle);

  await page.goto('/');
  const banner = page.locator('.hero');
  await expect(banner.locator('.hero__title')).toHaveText(editedTitle);
  await expect(banner).toContainText('Для наших гостей');
  await expect(banner).toContainText('Запишитесь к мастеру');
  await expect(banner.getByRole('link', { name: /Маршрут/ })).toHaveAttribute('href', '/contacts');
  const cover = banner.locator('.hero__bg img');
  await expect(cover).toHaveAttribute('src', uploaded);
  await expect.poll(() => cover.evaluate((img) => img.naturalWidth)).toBe(1);
  await expect(banner).toHaveAttribute('data-motion', 'off');
  await button(banner, 'Следующее фото').click();
  await expect(cover).toHaveCount(1);
  await expect(cover).toHaveAttribute('src', additional);
  await button(banner, 'Предыдущее фото').click();
  await expect(cover).toHaveCount(1);
  await expect(cover).toHaveAttribute('src', uploaded);
  await expect(banner).toHaveClass(/hero--top/);
  await expect(banner).toHaveClass(/hero--h-right/);
  await expect(banner.locator('.hero__bg-overlay')).toBeVisible();
  await expect(banner.locator('.hero__scroll-cue')).toBeVisible();
  await banner.locator('.hero__scroll-cue').click();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);

  await page.goto(editUrl);
  await button(hero, 'Изменить').click();
  await expect(title).toHaveValue(editedTitle);
  await expect(drawer.getByLabel('Расположение по вертикали')).toHaveValue('top');
  await expect(drawer.getByLabel('Расположение по горизонтали')).toHaveValue('right');
  await expect(drawer.getByLabel('Усилить подложку')).toBeChecked();
  await expect(motion).not.toBeChecked();
  await motion.check();
  await expect(image).toHaveAttribute('src', uploaded);
  await button(drawer, 'Удалить').click();
  await expect(button(drawer, 'Выбрать фото 2')).toHaveCount(0);
  await save();

  await create('stats');
  await expect(motion).toBeChecked();
  await motion.uncheck();
  await drawer.getByLabel('Значение').fill('27');
  await drawer.getByLabel('Подпись').fill('новых оттенков');
  await button(drawer, 'Добавить показатель').click();
  await button(drawer, 'Удалить показатель').last().click();
  await save();

  await create('advantages');
  await drawer.getByLabel('Заголовок блока').fill('Наша команда');
  const icons = drawer.getByRole('combobox', { name: 'Значок', exact: true });
  const option = (name) => drawer.getByRole('option', { name, exact: true });
  await icons.click();
  await expect(drawer.getByRole('searchbox')).toHaveCount(0);
  await expect(option('Ножницы').locator('.lucide-scissors')).toBeVisible();
  await option('Ножницы').click();
  await expect(icons).toHaveText('Ножницы');
  await expect(icons.locator('.lucide-scissors')).toBeVisible();
  await icons.press('ArrowDown');
  await expect(option('Ножницы')).toHaveAttribute('aria-selected', 'true');
  await icons.press('Escape');
  await expect(icons).toBeFocused();
  await expect(drawer.getByRole('listbox')).toHaveCount(0);
  const viewport = page.viewportSize();
  for (const width of [320, 956, 1280]) {
    await page.setViewportSize({ width, height: 870 });
    const layout = await icons.evaluate((button) => {
      const label = button.querySelector('span');
      const arrow = button.querySelector('.lucide-chevron-down');
      return {
        overflow: button.closest('form').scrollWidth - button.closest('form').clientWidth,
        inset: button.getBoundingClientRect().right - arrow.getBoundingClientRect().right,
        clipped: label.scrollWidth > label.clientWidth,
        lines: Math.round(label.offsetHeight / parseFloat(getComputedStyle(label).lineHeight)),
      };
    });
    expect(layout.overflow, 'Form width at ' + width).toBeLessThanOrEqual(1);
    expect(layout.inset, 'Icon arrow at ' + width).toBeGreaterThanOrEqual(10);
    expect(layout.clipped).toBe(false);
    expect(layout.lines).toBe(1);
  }
  await page.setViewportSize(viewport);
  await drawer.getByLabel('Название преимущества').fill('Подбор стрижки');
  await drawer.getByLabel('Описание преимущества').fill('Вместе с мастером');
  await button(drawer, 'Добавить преимущество').click();
  await icons.last().press('Enter');
  await icons.last().press('End');
  await icons.last().press('Enter');
  await drawer.getByLabel('Свой символ', { exact: true }).fill('✦');
  await drawer.getByLabel('Название преимущества').last().fill('Выбор цвета');
  await button(drawer, 'Добавить преимущество').click();
  await button(drawer, 'Удалить преимущество').last().click();
  await save();

  await create('cta-strip');
  await drawer.getByLabel('Заголовок', { exact: true }).fill('Записаться на консультацию');
  await save();
  const created = rows.filter({ hasText: 'Записаться на консультацию' });
  await expect(rows).toHaveCount(9);
  await button(created, 'Переместить выше').click();
  await expect(rows.nth(7)).toContainText('Записаться на консультацию');
  await button(created, 'На сайте').click();
  await expect(button(created, 'Скрыт')).toBeVisible();
  await page.goto('/');
  await expect(banner.locator('.hero__title')).toHaveText(editedTitle);
  await expect(cover).toHaveCount(0);
  await expect(button(banner, 'Следующее фото')).toHaveCount(0);
  await expect(banner).not.toHaveAttribute('data-motion', 'off');
  await expect(page.locator('.stats').filter({ hasText: 'новых оттенков' })).toHaveAttribute(
    'data-motion',
    'off',
  );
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
  await expect(rows.nth(8)).toContainText('Записаться на консультацию');
  await button(created, 'Удалить блок').click();
  const cancel = button(page.getByRole('dialog'), 'Отмена');
  await expect(cancel).toBeFocused();
  await cancel.press('Enter');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(created).toBeVisible();
  await button(created, 'Удалить блок').click();
  await button(page.getByRole('dialog'), 'Удалить').click();
  await expect(rows).toHaveCount(8);
  await create('hero');
  await expect(title).toHaveValue('Молодость');
  await title.fill('Вторая обложка');
  await save();
  await expect(rows.last()).toContainText('Вторая обложка');
  await button(page, 'Восстановить исходные блоки').click();
  await button(page.getByRole('dialog'), 'Сбросить').click();
  await expect(rows).toHaveCount(6);
  await page.reload();
  await expect(rows.locator('.tag')).toHaveText(initialTypes);
  await expect(rows.locator('.status-toggle')).toHaveText(initialVisibility);
  await button(hero, 'Изменить').click();
  await expect(image).toHaveAttribute('src', '/images/cover.webp');
  await expect(button(drawer, 'Выбрать фото 3')).toBeVisible();
  await expect(motion).toBeChecked();
  await expect(title).toHaveValue('Молодость');
  await title.fill('Не сохранять');
  await button(drawer, 'Отмена').click();
  await expect(drawer).toHaveCount(0);
  await expect(hero).not.toContainText('Не сохранять');
}
