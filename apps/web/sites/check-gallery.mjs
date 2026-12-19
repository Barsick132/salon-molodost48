import { expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

// A one-second, silent, solid-colour WebM generated for this test.
export const clip = Buffer.from(
  'GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQJChYECGFOAZwEAAAAAAAJYEU2bdLpNu4tTq4QVSalmU6yBoU27i1OrhBZUrmtTrIHWTbuMU6uEElTDZ1OsggEjTbuMU6uEHFO7a1OsggJC7AEAAAAAAABZAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAVSalmsCrXsYMPQkBNgIxMYXZmNjEuNy4xMDNXQYxMYXZmNjEuNy4xMDNEiYhAj0AAAAAAABZUrmvIrgEAAAAAAAA/14EBc8WIdQVCcydhLMCcgQAitZyDdW5kiIEAhoVWX1ZQOIOBASPjg4QL68IA4JCwgTC6gTCagQJVsIRVuYEBElTDZ/tzc59jwIBnyJlFo4dFTkNPREVSRIeMTGF2ZjYxLjcuMTAzc3PWY8CLY8WIdQVCcydhLMBnyKFFo4dFTkNPREVSRIeUTGF2YzYxLjE5LjEwMSBsaWJ2cHhnyKFFo4hEVVJBVElPTkSHkzAwOjAwOjAxLjAwMDAwMDAwMAAfQ7Z1QJnngQCjtIEAAICQAgCdASowADAAAEcIhYWIhYSIAgIABrhpfmffOAD+/nPf///Cmv/8Ka//wpr/hAijloEAyADRAQAFEKwAGAAYWC/0AAiQAACjloEBkADRAQAFEKwAGAAYWC/0AAiQAACjloECWADRAQAFEKwAGAAYWC/0AAiQAACjloEDIADRAQAFEKwAGAAYWC/0AAiQAAAcU7trkbuPs4EAt4r3gQHxggGj8IED',
  'base64',
);

export async function checkGallery(page) {
  const button = (name, scope = page) => scope.getByRole('button', { name, exact: true });
  const modal = page.locator('dialog[open]');
  const cards = page.getByRole('article');
  const copper = cards.filter({ hasText: 'Медный оттенок' });
  const movie = cards.filter({ hasText: 'Видео без названия' });
  const showArchived = page.getByRole('checkbox', { name: 'Показать архивные', exact: true });
  const search = page.getByLabel('Поиск по подписям');
  const save = async () => {
    await button('Сохранить', modal).click();
    await expect(modal).toHaveCount(0);
  };
  const upload = async (files) => page.locator('input[type=file]').setInputFiles(files);
  const fit = async (width) => {
    await page.setViewportSize({ width, height: 850 });
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
      .toBeLessThanOrEqual(width);
  };
  await page.goto('/admin/gallery');
  await expect(page.getByRole('switch')).not.toBeChecked();
  await fit(390);
  await button('Настроить модуль').click();
  await modal.getByLabel('Название модуля').fill('Портфолио');
  await save();
  await expect(page.locator('h1')).toHaveText('Портфолио');
  const photo = async (name) => ({
    name: name + '.webp',
    mimeType: 'image/webp',
    buffer: await readFile(new URL('../public/images/' + name + '.webp', import.meta.url)),
  });
  await upload(await photo('copper'));
  await modal.getByLabel('Название работы').fill('Медный оттенок');
  await modal.getByLabel('Описание работы').fill('Скрытая подпись');
  await modal.getByLabel('Показывать описание').uncheck();
  await expect(modal.getByLabel('Опубликовать работу')).toHaveCount(0);
  await modal.getByLabel('Ссылка на категорию').selectOption({ index: 1 });
  await save();
  await upload([{ name: 'test.webm', mimeType: 'video/webm', buffer: clip }, await photo('nails')]);
  await expect(cards).toHaveCount(3);
  await expect(showArchived).not.toBeChecked();
  await expect(button('Отправить в архив')).toHaveCount(3);
  await expect(button('Опубликовать')).toHaveCount(0);
  await expect(button('Удалить работу')).toHaveCount(0);
  await expect(button('Удалить навсегда')).toHaveCount(0);
  await page.getByRole('switch').click();
  await button('Включить', modal).click();
  await expect(page.getByRole('switch')).toBeChecked();
  await page.getByRole('link', { name: 'Блок на главной' }).click();
  await expect(modal.getByLabel('Заголовок блока')).toHaveAttribute('placeholder', 'Портфолио');
  await modal.getByLabel('Заголовок блока').fill('Свежие работы');
  await button('Карусель', modal).click();
  await modal.getByLabel('Количество').fill('2');
  await button('Предпросмотр', modal).click();
  await expect(modal.frameLocator('iframe').locator('section.gallery .work')).toHaveCount(2);
  await button('К форме', modal).click();
  await save();
  await page.goto('/');
  await expect(page.locator('section.gallery .carousel .work')).toHaveCount(2);
  await expect(page.locator('section.gallery h2')).toHaveText('Свежие работы');
  await button('Прокрутить вперёд').click();
  await expect(button('Прокрутить назад')).toBeEnabled();
  await page.goto('/admin/blocks');
  const row = page.locator('.block-row').filter({ hasText: 'Свежие работы' });
  await button('Изменить', row).click();
  await button('Выбрать вручную', modal).click();
  await modal.locator('.picker button').last().click();
  await modal.locator('.picker button').first().click();
  await button('Позже', modal).first().click();
  await button('Сетка', modal).click();
  await modal.getByLabel('Описания работ').check();
  await save();
  await button('Переместить выше', row).click();
  await expect(page.locator('.block-row').nth(1)).toContainText('Свежие работы');
  await page.goto('/');
  await expect(page.locator('.home>section').nth(1)).toHaveClass(/gallery/);
  const works = page.locator('section.gallery .grid .work');
  await expect(works).toHaveCount(2);
  await expect(works.first()).not.toContainText('Медный оттенок');
  await expect(works.last()).toContainText('Медный оттенок');
  await expect(page.locator('section.gallery')).not.toContainText('Скрытая подпись');

  // Archiving hides both media types without changing the saved manual order.
  await page.goto('/admin/gallery');
  await button('Отправить в архив', copper).click();
  await expect(cards).toHaveCount(2);
  await button('Отправить в архив', movie).click();
  await expect(cards).toHaveCount(1);
  await page.goto('/');
  await expect(works).toHaveCount(1);
  await expect(works).not.toContainText('Медный оттенок');
  await page.goto('/gallery');
  await expect(page.locator('.work')).toHaveCount(1);
  await expect(button('Видео')).toHaveCount(0);

  await page.goto('/admin/gallery');
  await expect(cards).toHaveCount(1);
  await showArchived.check();
  await expect(cards).toHaveCount(3);
  await expect(button('Вернуть из архива')).toHaveCount(2);
  await fit(320);
  await search.fill('медный');
  await expect(cards).toHaveCount(1);
  await expect(copper).toContainText('В архиве');
  await showArchived.uncheck();
  await expect(cards).toHaveCount(0);
  await showArchived.check();
  await button('Вернуть из архива', copper).click();
  await expect(button('Отправить в архив', copper)).toBeVisible();
  await search.clear();
  await button('Вернуть из архива', movie).click();
  await expect(button('Отправить в архив')).toHaveCount(3);
  await fit(390);
  await page.goto('/');
  await expect(works).toHaveCount(2);
  await expect(works.last()).toContainText('Медный оттенок');
  await expect(works.last()).not.toContainText('Скрытая подпись');
  await works.last().click();
  await expect(modal.getByRole('link')).toHaveAttribute('href', /services#cat-/);
  await page.keyboard.press('ArrowRight');
  await expect(modal.locator('h3')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(modal).toHaveCount(0);
  await page.getByRole('link', { name: 'Смотреть все' }).click();
  await expect(page.locator('h1')).toHaveText('Портфолио');
  await expect(page.locator('.work')).toHaveCount(3);
  await button('Видео').click();
  await expect(page.locator('.work')).toHaveCount(1);
  await page.locator('.work').click();
  const player = modal.locator('video');
  await expect.poll(() => player.evaluate((v) => v.videoWidth)).toBe(48);
  await player.evaluate(async (video) => {
    video.muted = true;
    await video.play();
  });
  await expect.poll(() => player.evaluate((video) => video.currentTime)).toBeGreaterThan(0);
  await page.keyboard.press('Escape');
  for (const width of [320, 390, 768, 971, 1024, 1181, 1440]) await fit(width);
  await page.goto('/admin/blocks');
  await button('На сайте', row).click();
  await expect(button('Скрыт', row)).toBeVisible();
  await page.goto('/');
  await expect(page.locator('header a[href="/gallery"]')).toHaveText('Портфолио');
  await expect(page.locator('.home>section.gallery')).toHaveCount(0);
  await page.goto('/admin/gallery');
  await page.getByRole('switch').click();
  await expect(page.getByRole('switch')).not.toBeChecked();
  await page.goto('/gallery');
  await expect(page.getByRole('heading', { name: 'Страница не найдена' })).toBeVisible();
  await page.goto('/admin/blocks');
  await button('Добавить блок').click();
  await modal.locator('[data-type=faq]').click();
  await modal.getByLabel('Вопрос', { exact: true }).fill('Как выбрать услугу?');
  await modal.getByLabel('Ответ', { exact: true }).fill('Позвоните в салон.');
  await save();
  await page.goto('/');
  await page.locator('.faq summary').click();
  await expect(page.locator('.faq details p')).toHaveText('Позвоните в салон.');
  await page.goto('/admin/blocks');
  await button('Восстановить исходные блоки').click();
  await button('Сбросить', modal).click();
  await expect(page.locator('.block-row')).toHaveCount(6);
  await page.goto('/admin/gallery');
  for (let i = 3; i > 0; i--) {
    await button('Отправить в архив').first().click();
    await expect(cards).toHaveCount(i - 1);
  }
  await page.reload();
  await showArchived.check();
  await expect(button('Вернуть из архива')).toHaveCount(3);

  const remove = (scope) => button('Удалить навсегда', scope).click();
  await fit(320);
  await remove(copper);
  await expect(modal).toContainText('Медный оттенок');
  await button('Отмена', modal).click();
  await expect(button('Вернуть из архива', copper)).toBeVisible();
  for (const card of [copper, movie]) {
    await remove(card);
    await remove(modal);
    await expect(modal).toHaveCount(0);
    await expect(card).toHaveCount(0);
  }
  await page.reload();
  await showArchived.check();
  await expect(cards).toHaveCount(1);
  await expect(button('Вернуть из архива')).toBeVisible();
  console.log(
    'Gallery, archive, restoration, permanent deletion, video, preview, selection and FAQ passed.',
  );
}
