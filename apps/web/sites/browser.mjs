import { chromium, expect } from '@playwright/test';

// Run the shipped Vue app against the shipped Worker. Identity is injected only
// here, at the same boundary where Sites normally supplies it.
export async function checkBrowser(fetchSite, owner) {
  const browser = await chromium.launch();
  try {
    const baseURL = owner.origin;
    const page = await browser.newPage({ baseURL });
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on('pageerror', (err) => errors.push(err.message));
    let email = '';
    await page.route('**/*', async (route) => {
      const req = route.request();
      const url = new URL(req.url());
      if (url.origin !== baseURL) return route.abort();
      const headers = new Headers(await req.allHeaders());
      if (email) {
        for (const [name, value] of Object.entries(owner)) {
          if (name.startsWith('oai-')) headers.set(name, name.endsWith('-email') ? email : value);
        }
      }
      const response = await fetchSite(url.pathname + url.search, {
        method: req.method(), headers, body: req.postDataBuffer() ?? undefined,
      });
      await route.fulfill({
        status: response.status,
        headers: Object.fromEntries(response.headers),
        body: Buffer.from(await response.arrayBuffer()),
      });
    });
    await page.goto('/');
    await expect(page.locator('h1.hero__title')).toBeVisible();
    await expect(page.locator('article.service-row')).toHaveCount(4);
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
    await page.goto('/admin/settings');
    const brand = page.getByLabel('Название', { exact: true });
    await expect(brand).toHaveValue('Молодость');
    await brand.fill('Проверка сохранения');
    await page.locator('section.card').filter({ has: page.getByRole('heading', { name: 'Бренд' }) })
      .getByRole('button', { name: 'Сохранить' }).click();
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
    expect(errors).toEqual([]);
    console.log('Sites browser check passed for public routes, owner access and persistent edits.');
  } finally {
    await browser.close();
  }
}
