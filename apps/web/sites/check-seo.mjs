import assert from 'node:assert/strict';
import { expect } from '@playwright/test';

const missingCategory = '/services/unknown-category';

// Keep temporary changes local to the smoke suite's in-memory SQLite database.
async function checkSeoVisibility({ fetchSite, get, owner, env }, settings) {
  const sql = (statement) => env.DB.prepare(statement).bind().run();
  const update = async (path, body, method = 'PUT') => {
    const headers = { ...owner, 'Content-Type': 'application/json' };
    if (path.startsWith('services'))
      headers['If-Match'] = String((await get('/api/admin/services', owner)).revision);
    const result = await fetchSite('/api/admin/' + path, {
      method,
      headers,
      body: JSON.stringify(body),
    });
    assert.equal(result.status, 200, path);
    return result.json();
  };
  await sql('SAVEPOINT seo_visibility');
  try {
    const pin = { lat: 52.60191, lon: 39.58062 };
    await update('site/map', {
      provider: 'salon',
      district: {
        address: settings.contact.address,
        origin: pin,
        x: 0,
        y: 0,
        level: 2,
        marker: 'logo',
        imageUrl: '',
        note: '',
      },
    });
    for (const path of ['/', '/contacts']) {
      const { structuredData } = await get('/api/seo?path=' + path);
      assert.equal(structuredData.geo['@type'], 'GeoCoordinates');
      assert.equal(Number(structuredData.geo.latitude), pin.lat);
      assert.equal(Number(structuredData.geo.longitude), pin.lon);
    }
    await update('site/map', { provider: 'hidden' });
    assert.equal((await get('/api/seo?path=/contacts')).structuredData.geo, undefined);

    const slug = 'new-category';
    const url = '/services/' + slug;
    const sitemap = async () => (await fetchSite('/sitemap.xml')).text();
    const { category } = await update(
      'services/categories',
      { slug, name: 'Новое направление' },
      'POST',
    );
    assert.ok(!(await sitemap()).includes(url));
    assert.equal((await fetchSite(url)).status, 404);
    await update('services', { categoryId: category.id, name: 'Новая услуга' }, 'POST');
    assert.ok((await sitemap()).includes(owner.origin + url + '</loc>'));
    assert.equal((await fetchSite(url)).status, 200);
    await update('services/categories/' + category.id, { isActive: false }, 'PATCH');
    assert.ok(!(await sitemap()).includes(url));
    const hidden = await fetchSite(url);
    assert.equal(hidden.status, 404);
    assert.match(hidden.headers.get('x-robots-tag'), /noindex/);
    await update('site/visibility', { servicesPageEnabled: false });
    assert.ok(!(await sitemap()).includes('/services'));
    assert.equal((await fetchSite('/прайс-лист')).status, 404);
  } finally {
    await sql('ROLLBACK TO seo_visibility');
    await sql('RELEASE seo_visibility');
  }
}

// The Worker must provide a meaningful document even before Vue starts.
export async function checkSeoStorage(context) {
  const { fetchSite, get, owner, env } = context;
  const { origin } = owner;
  const settings = await get('/api/settings');
  const redirect = await fetchSite('/Services?utm_source=test');
  assert.equal(redirect.status, 301);
  assert.equal(redirect.headers.get('location'), origin + '/services?utm_source=test');
  for (const [path, target] of [
    ['/главная', '/'],
    ['/Прайс-лист/', '/services'],
    [encodeURI('/прайс-лист'), '/services'],
    ['/SERVICES/Nogtevoy-Servis/', '/services/nogtevoy-servis'],
  ]) {
    for (const method of ['GET', 'HEAD']) {
      const old = await fetchSite(path + '?utm_source=map', { method });
      assert.equal(old.status, 301);
      assert.equal(old.headers.get('location'), origin + target + '?utm_source=map');
    }
  }
  for (const path of ['/акции', '/вакансии', '/отзывы', '/%FF', '/прайс-лист%2Fчужая']) {
    assert.equal((await fetchSite(path)).status, 404);
  }
  const snapshot = async (headers) => {
    const document = await fetchSite('/services', { headers });
    const json = (await document.text()).match(/id="initial-page">([\s\S]+?)<\/script>/)[1];
    assert.ok(!json.includes('<'));
    assert.ok(!json.includes(owner['oai-authenticated-user-email']));
    return JSON.parse(json);
  };
  assert.equal((await snapshot(owner)).settings.analyticsExcluded, true);
  assert.equal((await snapshot({ dnt: '1' })).settings.analyticsExcluded, true);
  assert.equal((await snapshot()).settings.analyticsExcluded, false);
  const { categories } = await get('/api/services');
  assert.deepEqual((await snapshot()).categories, categories);
  const byPath = new Map(categories.map((c) => ['/services/' + c.slug, c]));
  const allServices = categories.flatMap((c) => c.services);
  const serviceNames = new Set(allServices.map((s) => s.name));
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
  const paths = ['/', '/contacts', '/services', ...byPath.keys()];
  assert.deepEqual(
    [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]).sort(),
    paths.map((path) => origin + path).sort(),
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
    // Do not count JSON-LD or the serialized data for Vue as visible HTML.
    const content = html.split('<div id="app">')[1]?.split('<script')[0];
    assert.ok(content);
    assert.equal(content.match(/<h1\b/g)?.length, 1, path);
    const json = html.match(/<script[^>]*type="application\/ld\+json"[^>]*>(.*?)<\/script>/s);
    assert.ok(json);
    const schema = JSON.parse(json[1]);
    assert.deepEqual(schema, head.structuredData);
    assert.match(JSON.stringify(schema), /BeautySalon/);
    if (path === '/services' || byPath.has(path)) {
      assert.ok(schema.hasOfferCatalog, path);
      // Compare whole row labels. «Стрижка» also occurs in several longer names.
      const rows = [...content.matchAll(/<p>([^<]+)<\/p>/g)]
        .map((match) => match[1].split(' · ')[0])
        .filter((name) => serviceNames.has(name));
      const expected = byPath.get(path)?.services ?? allServices;
      const offers = schema.hasOfferCatalog.itemListElement.flatMap(
        (group) => group.itemListElement,
      );
      assert.deepEqual(
        offers.map((item) => item.itemOffered.name),
        expected.map((s) => s.name),
      );
      for (const [i, { priceFrom, priceTo }] of expected.entries()) {
        if (priceTo != null && priceFrom !== priceTo) {
          assert.equal(offers[i].priceSpecification.maxPrice, priceTo);
          assert.equal(offers[i].priceSpecification.minPrice, priceFrom ?? undefined);
          assert.equal(offers[i].priceSpecification.priceCurrency, 'RUB');
        } else if (priceFrom != null) {
          assert.equal(offers[i].price, priceFrom);
          assert.equal(offers[i].priceCurrency, 'RUB');
        } else {
          assert.equal(offers[i].price, undefined);
        }
      }
      assert.deepEqual(
        rows,
        expected.map((service) => service.name),
        path,
      );
      if (path === '/services') {
        for (const route of byPath.keys())
          assert.ok(content.includes('href="' + route + '"'), route);
      }
    } else {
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
    missingCategory,
    '/gallery',
    '/promotions',
    '/products',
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
  await checkSeoVisibility(context, settings);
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

export async function checkSeo(admin, guest, hold) {
  await expect(admin.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
  await expect(admin.locator('link[rel="canonical"]')).toHaveCount(0);
  const requests = [];
  const initialReads = [];
  guest.on('request', (req) => {
    const path = new URL(req.url()).pathname;
    if (['/api/services', '/api/settings', '/api/blocks'].includes(path)) initialReads.push(path);
  });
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
  expect(initialReads).toEqual([]);
  // The active section follows a rotated viewport before any search or rerender.
  const scrollTo = async (i) => {
    const section = guest.locator('section.category').nth(i);
    const slug = (await section.getAttribute('id')).slice(4);
    await section.evaluate((el) =>
      window.scrollTo({
        top: el.getBoundingClientRect().top + window.scrollY - 155,
        behavior: 'instant',
      }),
    );
    await expect(guest.locator('.picker select')).toHaveValue(slug);
  };
  await guest.setViewportSize({ width: 430, height: 920 });
  await scrollTo(1);
  await guest.setViewportSize({ width: 920, height: 430 });
  await scrollTo(2);
  await scrollTo(0);
  await guest.setViewportSize({ width: 1366, height: 860 });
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
  await expect.poll(() => schema.textContent()).toContain('hasOfferCatalog');
  expect(requests).toEqual(['/contacts', '/', '/services']);
  await expect(guest.locator('section.category').first()).toBeVisible();
  const sections = await guest.locator('section.category').evaluateAll((nodes) =>
    nodes.map((node) => ({
      path: '/services/' + node.id.slice(4),
      names: [...node.querySelectorAll('.service-row__name')].map((el) => el.textContent.trim()),
    })),
  );
  for (const { path, names } of sections) {
    await guest.locator(`a[href="${path}"]`).first().click();
    await expect(canonical).toHaveAttribute('href', origin + path);
    await expect.poll(() => schema.textContent()).toContain('hasOfferCatalog');
    await expect(guest.locator('.service-row__name')).toHaveText(names);
    await expect(guest.locator('h1')).toHaveCount(1);
    // A direct visit from search must survive the handoff from HTML to Vue.
    await guest.reload();
    await expect(guest.locator('.service-row__name')).toHaveText(names);
    await expect(canonical).toHaveAttribute('href', origin + path);
    await expect(guest.locator('h1')).toHaveCount(1);
    await desktop.locator('a[href="/services"]').click();
    await expect(canonical).toHaveAttribute('href', origin + '/services');
    await expect(guest.locator('section.category')).toHaveCount(sections.length);
  }
  const unknown = await guest.goto(missingCategory);
  expect(unknown.status()).toBe(404);
  await expect(guest.locator('.nf__code')).toHaveText('404');
  await expect(guest.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
  await expect(canonical).toHaveCount(0);
  const missing = await guest.goto('/gallery');
  expect(missing.status()).toBe(404);
  await expect(guest.locator('.nf__code')).toHaveText('404');
  await expect(guest).toHaveURL(origin + '/gallery');
  await expect(guest.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
  await guest.getByRole('button', { name: 'На главную' }).click();
  await expect(canonical).toHaveAttribute('href', origin + '/');
  await expect(guest.locator('meta[name="robots"]')).toHaveAttribute('content', /^index/);
  const release = hold('/api/gallery');
  const pending = guest.waitForRequest('**/api/gallery');
  await guest.goto('/gallery', { waitUntil: 'domcontentloaded' });
  await pending;
  await desktop.locator('a[href="/contacts"]').click();
  await expect(guest).toHaveURL(origin + '/contacts');
  release();
  await expect(guest.locator('.contact-card .address')).toBeVisible();
  await expect(guest).toHaveURL(origin + '/contacts');
  await guest.goto('/admin/analytics');
  const signIn = guest.locator('a[href*="signin-with-chatgpt"]');
  await expect(signIn).toHaveAttribute(
    'href',
    '/signin-with-chatgpt?return_to=%2Fadmin%2Fanalytics',
  );
  console.log(
    'SEO metadata passed for initial page, SPA navigation, disabled sections and return home.',
  );
}
