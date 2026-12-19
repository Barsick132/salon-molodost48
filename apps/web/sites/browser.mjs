import { checkTeam } from './check-team.mjs';
import { checkThemes, checkThemeSync } from './check-themes.mjs';
import { checkLoft, checkNames } from './check-loft.mjs';
import { checkGallery } from './check-gallery.mjs';
import { checkCatalog } from './check-catalog.mjs';
import { checkBlocks } from './check-blocks.mjs';
import { checkSettings } from './check-settings.mjs';
import { checkVacancies } from './check-vacancies.mjs';
import { checkProducts } from './check-products-browser.mjs';
import { checkPromotions } from './check-promotions.mjs';
import { checkAnalytics } from './check-analytics.mjs';
import { checkSeo } from './check-seo.mjs';
import { checkGoogle } from './check-google.mjs';
import { chromium, expect } from '@playwright/test';

// Run the shipped Vue app against the shipped Worker. Identity is injected only
// here, at the same boundary where Sites normally supplies it.
export async function checkBrowser(fetchSite, owner, env) {
  const browser = await chromium.launch();
  try {
    const baseURL = owner.origin;
    const errors = [];
    // Delay a single matching request in the existing in-process transport.
    // This keeps every test request inside the isolated Worker.
    const gates = new Map();
    function hold(path) {
      const { promise, resolve } = Promise.withResolvers();
      gates.set(path, promise);
      return resolve;
    }
    const serve = async (route, email) => {
      const req = route.request();
      const url = new URL(req.url());
      if (url.origin !== baseURL) return route.abort();
      const gate = gates.get(url.pathname);
      if (gate) {
        gates.delete(url.pathname);
        await gate;
      }
      const headers = new Headers(await req.allHeaders());
      if (email) {
        for (const [name, value] of Object.entries(owner)) {
          if (name.startsWith('oai-'))
            headers.set(
              name,
              name.endsWith('-email')
                ? email
                : email === owner['oai-authenticated-user-email']
                  ? value
                  : 'member-' + email,
            );
        }
      }
      const response = await fetchSite(url.pathname + url.search, {
        method: req.method(),
        headers,
        body: req.postDataBuffer() ?? undefined,
      });
      await route.fulfill({
        status: response.status,
        headers: Object.fromEntries(response.headers),
        body: Buffer.from(await response.arrayBuffer()),
      });
    };
    const createContext = async (getEmail = () => '', options = {}) => {
      const context = await browser.newContext({ baseURL, ...options });
      context.setDefaultTimeout(10000);
      context.on('page', (tab) => tab.on('pageerror', (err) => errors.push(err.message)));
      await context.route('**/*', (route) => serve(route, getEmail()));
      return context;
    };
    await checkTeam({ createContext, owner, fetchSite });
    expect(errors).toEqual([]);
    if (process.argv.includes('--team-only')) return;
    let email = '';
    const context = await createContext(() => email);
    const page = await context.newPage();
    await page.goto('/');
    await expect(page.locator('h1.hero__title')).toBeVisible();
    await expect(page.locator('article.service-row')).toHaveCount(4);
    await expect
      .poll(() => page.locator('.hero__bg img').evaluate((img) => img.naturalWidth))
      .toBeGreaterThan(1000);
    await checkThemes(page);
    await checkLoft(page);
    const phone = await createContext(undefined, {
      isMobile: true,
      hasTouch: true,
      deviceScaleFactor: 3,
    });
    await checkNames(phone, fetchSite);
    await phone.close();
    for (const width of [320, 359, 360, 375, 390, 650, 651, 768, 971, 1024, 1181, 1440]) {
      await page.setViewportSize({ width, height: 850 });
      await page.evaluate(() => document.fonts.ready);
      const header = page.getByRole('banner');
      await expect(header).toBeVisible();
      const names = page.locator('.brand__text, .footer-wordmark > .fitted-name');
      await expect(names).toHaveText(['Молодость', 'Молодость']);
      const lines = await names.evaluateAll((labels) =>
        labels.map((el) =>
          Math.round(el.offsetHeight / parseFloat(getComputedStyle(el).lineHeight)),
        ),
      );
      expect(lines, 'Brand name at ' + width + 'px').toEqual([1, 1]);
      expect(await header.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        width,
      );
    }
    await page.locator('.service-row a').nth(2).click();
    await expect(page.locator('section.category').nth(2).getByRole('heading')).toBeInViewport();
    await page.goto('/services');
    await expect(page.locator('section.category')).toHaveCount(4);
    await page.locator('.search-input').fill('стрижка челки');
    await expect(page.locator('section.category')).toHaveCount(1);
    await page.locator('.search-clear').click();
    await expect(page.locator('section.category')).toHaveCount(4);
    await page.goto('/admin');
    await expect(page.locator('a[href*="signin-with-chatgpt"]')).toBeVisible();
    await expect(page.locator('input[type="password"]')).toHaveCount(0);
    email = 'other@example.org';
    await page.goto('/admin');
    await expect(page.getByRole('alert')).toContainText('нет доступа');
    email = owner['oai-authenticated-user-email'];
    await page.goto('/admin');
    await expect(page.locator('.services-tab .data-row')).toHaveCount(66);
    const statsGuest = await createContext();
    await checkAnalytics(page, await statsGuest.newPage(), fetchSite, owner);
    await statsGuest.close();
    const googleGuest = await createContext();
    await checkGoogle(await googleGuest.newPage(), env);
    await googleGuest.close();
    const seoGuest = await createContext();
    await checkSeo(page, await seoGuest.newPage(), hold);
    await seoGuest.close();
    await page.goto('/admin/settings');
    const brand = page.getByLabel('Название', { exact: true });
    await expect(brand).toHaveValue('Молодость');
    const site = await context.newPage();
    const guest = await createContext();
    await checkThemeSync(page, site, await guest.newPage());
    await site.close();
    await guest.close();
    await brand.fill('Проверка сохранения');
    await page
      .locator('section.card')
      .filter({ has: page.getByRole('heading', { name: 'Бренд' }) })
      .getByRole('button', { name: 'Сохранить' })
      .click();
    await expect(page.getByText('Бренд сохранён').first()).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await expect(page.locator('header .brand__text')).toHaveText('Проверка сохранения');
    const hidden = await fetchSite('/api/admin/site/map', {
      method: 'PUT',
      headers: { ...owner, 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider: 'hidden' }),
    });
    expect(hidden.status).toBe(200);
    await page.goto('/contacts');
    await expect(page.locator('.contact-card .address')).toBeVisible();
    await expect(page.locator('.map-wrap')).toHaveCount(0);
    await page.goto('/admin');
    await page.getByRole('button', { name: 'Открыть меню' }).click();
    await page.getByRole('link', { name: 'Главная страница' }).click();
    await expect(page.locator('.block-row')).toHaveCount(6);
    await checkBlocks(page, hold);
    await page.setViewportSize({ width: 1280, height: 900 });
    await checkGallery(page);
    await page.setViewportSize({ width: 1280, height: 900 });
    await checkCatalog(page);
    const applicant = await createContext();
    await checkVacancies(page, await applicant.newPage());
    await checkPromotions(page, await applicant.newPage());
    await checkProducts(page, await applicant.newPage());
    await applicant.close();
    await checkSettings(page, hold);
    expect(errors).toEqual([]);
    console.log('Sites browser check passed for public routes, owner access and persistent edits.');
  } finally {
    await browser.close();
  }
}
