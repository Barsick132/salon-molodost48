import { expect, test } from '@playwright/test';

/**
 * Admin login page \u2014 the public landing page has no admin nav-link
 * so we land directly on /admin/login. The login form renders
 * identically in dev / preview / prod.
 */
test.describe('Admin login page (public route)', () => {
  test('форма логина с email, password, remember и submit', async ({ page }) => {
    await page.goto('/admin/login');

    await expect(page.locator('h1')).toContainText('Вход');
    await expect(page.locator('input[type=email]')).toBeVisible();
    await expect(page.locator('input[type=password]')).toBeVisible();
    await expect(page.locator('input[type=checkbox]')).toBeChecked(); // remember defaults to true
    await expect(page.locator('button.submit')).toBeVisible();
  });

  test('submit button disabled пока поля пустые', async ({ page }) => {
    await page.goto('/admin/login');
    await expect(page.locator('button.submit')).toBeDisabled();

    await page.locator('input[type=email]').fill('a@b.co');
    await expect(page.locator('button.submit')).toBeDisabled(); // still missing password

    await page.locator('input[type=password]').fill('hunter2-correct-horse');
    await expect(page.locator('button.submit')).toBeEnabled();
  });

  test('тогл пароля показывает/скрывает ввод', async ({ page }) => {
    await page.goto('/admin/login');
    const pwd = page.locator('input[type=password]');
    await expect(pwd).toBeVisible();

    await page.locator('button.field__toggle').click();
    await expect(page.locator('input[type=text]')).toBeVisible();
    await expect(page.locator('input[type=password]')).toHaveCount(0);

    await page.locator('button.field__toggle').click();
    await expect(page.locator('input[type=password]')).toBeVisible();
  });

  test('remember hint обновляется по тоглу чекбокса', async ({ page }) => {
    await page.goto('/admin/login');
    // default remember=true \u2192 "сессия 30 дней"
    await expect(page.locator('.remember__hint')).toContainText('30 дней');

    // The native input is hidden behind the styled `.remember__box`; we
    // use force:true to bypass the visibility check (click works the
    // same in real browsers because the wrapping <label> catches the
    // click and toggles the input).
    await page.locator('input[type=checkbox]').setChecked(false, { force: true });
    await expect(page.locator('.remember__hint')).toContainText('только эта сессия');
  });
});
