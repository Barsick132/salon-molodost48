import { expect } from '@playwright/test';

export async function checkThemes(page) {
  const trigger = page.getByRole('button', { name: 'Тема сайта', exact: true });
  const choice = (name) => page.getByRole('option', { name, exact: true });
  const choose = async (name) => {
    await trigger.click();
    await choice(name).click();
    await expect(trigger).toBeFocused();
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  };
  const scheme = (value) => expect(page.locator('html')).toHaveCSS('color-scheme', value);
  const background = () =>
    page.locator('body').evaluate((el) => getComputedStyle(el).backgroundColor);
  await page.emulateMedia({ colorScheme: 'light' });
  await scheme('light');
  const light = await background();
  await page.emulateMedia({ colorScheme: 'dark' });
  await scheme('dark');
  const dark = await background();
  expect(light).not.toBe(dark);
  await trigger.click();
  await expect(choice('Системная')).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await scheme('light');
  await page.reload();
  await expect(trigger).toBeVisible();
  await scheme('light');
  expect(await background()).toBe(light);
  await page.setViewportSize({ width: 320, height: 740 });
  await choose('Тёмная');
  await page.emulateMedia({ colorScheme: 'light' });
  await scheme('dark');
  await page.goto('/services');
  await expect(page.getByRole('searchbox')).toBeVisible();
  await scheme('dark');
  await page.goto('/contacts');
  await expect(page.getByRole('button', { name: 'Как проехать?' })).toBeVisible();
  await scheme('dark');
  expect(await background()).toBe(dark);
  await choose('Системная');
  await scheme('light');
  await page.reload();
  await expect(trigger).toBeVisible();
  await page.emulateMedia({ colorScheme: 'dark' });
  await scheme('dark');
  await expect(page.locator('body')).toHaveCSS('background-color', dark);
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');
  await expect(page.locator('article.service-row')).toHaveCount(4);
  await scheme('light');
  console.log(
    'Theme checks passed for OS changes, manual choices, keyboard, navigation and reload.',
  );
}
