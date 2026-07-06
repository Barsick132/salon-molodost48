import { expect, test } from '@playwright/test';

/**
 * Public landing page smoke tests.
 * The mock REST server boots with webServer in playwright.config.ts.
 */
test.describe('Главная страница (публичная)', () => {
  test('рендерит hero, stats, advantages, cta-strip', async ({ page }) => {
    await page.goto('/');

    // Hero: brand title rendered (titleBefore + titleAccent)
    await expect(page.locator('section.hero')).toBeVisible();
    await expect(page.locator('section.hero')).toContainText('Салон красоты');
    await expect(page.locator('section.hero')).toContainText('Молодость');

    // Stats: section + all four stat items rendered
    const stats = page.locator('section.stats');
    await expect(stats).toBeVisible();
    await expect(stats).toContainText('12');
    await expect(stats).toContainText('мастеров');
    await expect(stats).toContainText('рейтинг на Яндексе');

    // Advantages: section + titles
    const adv = page.locator('section.advantages');
    await expect(adv).toBeVisible();
    await expect(adv).toContainText('Премиум-класс');
    await expect(adv).toContainText('Гарантия на услугу');

    // CTA-strip: section + heading
    const ctaStrip = page.locator('section.cta-strip');
    await expect(ctaStrip).toBeVisible();
    await expect(ctaStrip).toContainText('Готовы записаться?');
  });

  test('hero CTA показывает "Записаться онлайн" и ссылается на booking URL', async ({ page }) => {
    await page.goto('/');

    const cta = page.locator('section.hero a.hero__cta-primary').first();
    await expect(cta).toBeVisible();
    await expect(cta).toHaveText('Записаться онлайн');
    await expect(cta).toHaveAttribute('href', 'https://dikidi.ru/#widget=212727');
  });

  test('cta-strip CTA показывает "Записаться онлайн"', async ({ page }) => {
    await page.goto('/');

    const cta = page.locator('section.cta-strip a.cta-strip__btn').first();
    await expect(cta).toBeVisible();
    await expect(cta).toContainText('Записаться онлайн');
    await expect(cta).toHaveAttribute('href', 'https://dikidi.ru/#widget=212727');
  });

  test('site title "Молодость" загружается', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveTitle(/Молодость/);
  });

  test('contact info рендерится в hero meta', async ({ page }) => {
    await page.goto('/');
    // Hero meta shows the address. Working hours used to live here
    // too but were moved to SiteFooter in round 5 because the long
    // string broke the hero layout on mobile.
    const meta = page.locator('section.hero .hero__meta');
    await expect(meta).toContainText('г. Липецк, ул. Пушкина, 4');
  });
});
