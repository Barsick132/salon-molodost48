import { expect } from '@playwright/test';

function themePicker(page) {
  const trigger = page.getByRole('button', { name: 'Тема сайта', exact: true });
  const choice = (name) => page.getByRole('option', { name, exact: true });
  const choose = async (name) => {
    await trigger.click();
    await choice(name).click();
    await expect(trigger).toBeFocused();
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  };
  const scheme = (value) => expect(page.locator('html')).toHaveCSS('color-scheme', value);
  return { trigger, choice, choose, scheme };
}

export async function checkThemes(page) {
  const { trigger, choice, choose, scheme } = themePicker(page);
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

// Both owner tabs share the same browser storage. The guest has a separate
// browser context but uses the very same Worker and settings database.
export async function checkThemeSync(admin, site, guest) {
  const panel = themePicker(admin);
  const home = themePicker(site);
  const visitor = themePicker(guest);
  const field = admin.getByLabel('Название', { exact: true });
  const adminScheme = async (scheme, preference = 'system') => {
    await expect(admin.locator('html')).toHaveAttribute('data-theme', preference);
    await panel.scheme(scheme);
  };
  const setSystem = (colorScheme) =>
    Promise.all([site.emulateMedia({ colorScheme }), admin.emulateMedia({ colorScheme })]);

  await setSystem('light');
  await site.goto('/');
  await adminScheme('light');
  const lightInput = await field.evaluate((el) => getComputedStyle(el).backgroundColor);
  await home.choose('Тёмная');
  await adminScheme('dark', 'dark');
  await expect(field).not.toHaveCSS('background-color', lightInput);
  const darkInput = await field.evaluate((el) => getComputedStyle(el).backgroundColor);
  await admin.reload();
  await expect(panel.trigger).toBeVisible();
  await adminScheme('dark', 'dark');
  await expect(field).toHaveCSS('background-color', darkInput);

  await guest.emulateMedia({ colorScheme: 'light' });
  await guest.goto('/');
  await expect(visitor.trigger).toBeVisible();
  await expect(guest.locator('html')).toHaveAttribute('data-theme', 'system');
  await visitor.scheme('light');
  await visitor.choose('Тёмная');

  const viewport = admin.viewportSize();
  await admin.setViewportSize({ width: 320, height: 740 });
  await panel.choose('Светлая');
  await expect(site.locator('html')).toHaveAttribute('data-theme', 'light');
  await home.scheme('light');
  await setSystem('dark');
  await adminScheme('light', 'light');
  await home.scheme('light');
  await panel.choose('Системная');
  await expect(site.locator('html')).toHaveAttribute('data-theme', 'system');
  await home.scheme('dark');
  await adminScheme('dark');
  await setSystem('light');
  await home.scheme('light');
  await adminScheme('light');
  await expect(field).toHaveCSS('background-color', lightInput);
  await admin.setViewportSize(viewport);

  await guest.reload();
  await expect(visitor.trigger).toBeVisible();
  await expect(guest.locator('html')).toHaveAttribute('data-theme', 'dark');
  await visitor.scheme('dark');
  console.log('Theme sync passed across the owner’s tabs and an independent visitor session.');
}
