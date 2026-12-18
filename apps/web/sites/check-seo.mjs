import assert from 'node:assert/strict';
import { expect } from '@playwright/test';

// The Worker must provide a meaningful document even before Vue starts.
export async function checkSeoStorage({ fetchSite, get, owner, env }) {
  const { origin } = owner;
  const settings = await get('/api/settings');
  const robots = await fetchSite('/robots.txt');
  assert.equal(robots.status, 200);
  assert.match(robots.headers.get('content-type'), /^text\/plain/);
  const rules = await robots.text();
  assert.match(rules, /User-agent:\s*\*/i);
  assert.ok(rules.includes('Sitemap: ' + origin + '/sitemap.xml'));
  const sitemap = await fetchSite('/sitemap.xml');
  assert.equal(sitemap.status, 200);
  assert.match(sitemap.headers.get('content-type'), /xml/);
  const xml = await sitemap.text();
  const paths = ['/', '/contacts', '/services'];
  assert.deepEqual(
    [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]).sort(),
    paths.map((path) => origin + path),
  );

  const titles = new Set();
  const descriptions = new Set();
  for (const path of paths) {
    const response = await fetchSite(path + '?utm_source=example');
    assert.equal(response.status, 200);
    const html = await response.text();
    const head = await get('/api/seo?path=' + encodeURIComponent(path));
    assert.equal(head.canonical, origin + path);
    assert.ok(html.includes(`rel="canonical" href="${head.canonical}"`));
    assert.ok(html.includes(`property="og:url" content="${head.canonical}"`));
    assert.ok(html.includes(`<title>${head.title}</title>`));
    assert.ok(!html.includes('utm_source'));
    assert.match(html, /name="robots" content="index/);
    titles.add(head.title);
    descriptions.add(head.description);
    assert.ok(head.description);
    const content = html.split('<div id="app">')[1];
    assert.ok(content);
    if (path === '/services') {
      assert.ok(content.includes('Стрижка'));
    } else {
      const json = html.match(/<script[^>]*type="application\/ld\+json"[^>]*>(.*?)<\/script>/s);
      assert.ok(json);
      const schema = JSON.parse(json[1]);
      assert.deepEqual(schema, head.structuredData);
      assert.match(JSON.stringify(schema), /BeautySalon/);
      assert.ok(content.includes(settings.contact.address));
    }
    if (path === '/') {
      assert.ok(content.includes('href="/services"'));
      assert.ok(content.includes('href="/contacts"'));
    }
  }
  assert.equal(titles.size, paths.length);
  assert.equal(descriptions.size, paths.length);
  for (const path of [
    '/admin',
    '/admin/login',
    '/admin/analytics',
    '/missing',
    '/gallery',
    '/promotions',
    '/vacancies',
  ]) {
    const status = path.startsWith('/admin') ? 200 : 404;
    const response = await fetchSite(path);
    assert.equal(response.status, status, path);
    const html = await response.text();
    assert.match(html, /name="robots" content="noindex/);
    assert.doesNotMatch(html, /rel="canonical"|property="og:url"|id="salon-schema"/);
    const header = await fetchSite(path, { method: 'HEAD' });
    assert.equal(header.status, status);
    assert.equal(await header.text(), '');
  }
  const previous = env.GOOGLE_SITE_VERIFICATION;
  try {
    env.GOOGLE_SITE_VERIFICATION = 'test-Site_Verification123';
    const tag = 'name="google-site-verification" content="' + env.GOOGLE_SITE_VERIFICATION + '"';
    assert.ok((await (await fetchSite('/')).text()).includes(tag));
    assert.ok(!(await (await fetchSite('/services')).text()).includes(tag));
    env.GOOGLE_SITE_VERIFICATION = 'this-is-not-a-valid-token"><script>';
    assert.doesNotMatch(
      await (await fetchSite('/')).text(),
      /google-site-verification|this-is-not-a-valid-token/,
    );
  } finally {
    if (previous === undefined) delete env.GOOGLE_SITE_VERIFICATION;
    else env.GOOGLE_SITE_VERIFICATION = previous;
  }
  console.log(
    'SEO documents, crawl rules, public sitemap, canonical links, structured data and verification passed.',
  );
}

export async function checkSeo(admin, guest) {
  await expect(admin.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
  await expect(admin.locator('link[rel="canonical"]')).toHaveCount(0);
  const requests = [];
  guest.on('request', (req) => {
    const url = new URL(req.url());
    if (url.pathname === '/api/seo') requests.push(url.searchParams.get('path'));
  });
  await guest.setViewportSize({ width: 1366, height: 860 });
  await guest.goto('/services?utm_campaign=example');
  const { origin } = new URL(guest.url());
  const canonical = guest.locator('link[rel="canonical"]');
  const schema = guest.locator('script#salon-schema');
  await expect(guest.getByRole('searchbox')).toBeVisible();
  await expect(guest).toHaveTitle(/Услуги и цены/);
  await expect(canonical).toHaveAttribute('href', origin + '/services');
  expect(requests).toEqual([]);
  const desktop = guest.locator('header nav.nav-desktop');
  await desktop.locator('a[href="/contacts"]').click();
  await expect(canonical).toHaveAttribute('href', origin + '/contacts');
  await expect(guest).toHaveTitle(/Контакты/);
  await expect(guest.locator('meta[property="og:url"]')).toHaveAttribute(
    'content',
    origin + '/contacts',
  );
  await expect(schema).toHaveCount(1);
  await guest.locator('header a.brand').click();
  await expect(canonical).toHaveAttribute('href', origin + '/');
  await expect(schema).toHaveCount(1);
  await guest.locator('.service-row a').first().click();
  await expect(canonical).toHaveAttribute('href', origin + '/services');
  await expect(schema).toHaveCount(0);
  expect(requests).toEqual(['/contacts', '/', '/services']);
  const missing = await guest.goto('/gallery');
  expect(missing.status()).toBe(404);
  await expect(guest.locator('.nf__code')).toHaveText('404');
  await expect(guest).toHaveURL(origin + '/gallery');
  await expect(guest.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
  await guest.getByRole('button', { name: 'На главную' }).click();
  await expect(canonical).toHaveAttribute('href', origin + '/');
  await expect(guest.locator('meta[name="robots"]')).toHaveAttribute('content', /^index/);
  console.log(
    'SEO metadata passed for initial page, SPA navigation, disabled sections and return home.',
  );
}
