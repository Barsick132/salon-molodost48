import assert from 'node:assert/strict';

// Test the same built Worker with only the bindings that Sites provides.
export async function checkStaging({ worker, env, db, origin }) {
  const stage = {
    DB: env.DB,
    BUCKET: env.BUCKET,
    ADMIN_EMAIL: env.ADMIN_EMAIL,
    GOOGLE_ANALYTICS_ID: 'G-TESTABC123',
    GOOGLE_SITE_VERIFICATION: 'test-Site_Verification123',
  };
  const load = (path, init, flags) =>
    worker.fetch(new Request(origin + path, init), { ...stage, ...flags });
  const response = await load('/');
  assert.equal(response.status, 200);
  assert.match(response.headers.get('x-robots-tag') ?? '', /noindex/);
  const html = await response.text();
  assert.match(html, /<meta name="robots" content="noindex[^"]*"[^>]*data-site-noindex/);
  assert.match(html, /<meta name="robots"[^>]*data-sites-staging/);
  for (const flags of [{ VPS_PRIVATE_PREVIEW: true }, { VPS_GOOGLE_ONLY: true }]) {
    const vps = await (await load('/', {}, flags)).text();
    assert.match(vps, /<meta name="robots"[^>]*data-site-noindex/);
    assert.doesNotMatch(vps, /data-sites-staging/);
  }
  assert.doesNotMatch(html, /google-site-verification|test-Site_Verification123|G-TESTABC123/);
  const initial = JSON.parse(html.match(/id="initial-page">([\s\S]+?)<\/script>/)[1]);
  assert.equal(initial.settings.analyticsExcluded, true);
  assert.equal(initial.settings.googleAnalyticsId, undefined);
  for (const path of [
    '/contacts',
    '/services/nogtevoy-servis',
    '/images/cover.webp',
    '/api/settings',
  ]) {
    const result = await load(path, { method: path.startsWith('/api/') ? 'GET' : 'HEAD' });
    assert.equal(result.status, 200);
    assert.match(result.headers.get('x-robots-tag') ?? '', /noindex/);
  }
  const robots = await (await load('/robots.txt')).text();
  assert.match(robots, /^Allow: \/$/m);
  assert.doesNotMatch(robots, /Sitemap:|Disallow:/i);
  assert.equal((await load('/sitemap.xml')).status, 404);
  for (const flags of [{}, { SEARCH_INDEXING: 'true', MEASUREMENT_ENABLED: 'true' }]) {
    const settings = await (await load('/api/settings', {}, flags)).json();
    assert.equal(settings.analyticsExcluded, true);
    assert.equal(settings.googleAnalyticsId, undefined);
    const seo = await (await load('/api/seo?path=/', {}, flags)).json();
    assert.match(seo.robots, /^noindex/);
    assert.equal(seo.siteVerification, null);
  }

  const count = () => db.prepare('SELECT count(*) AS n FROM analytics_events').get().n;
  const before = count();
  const event = await load('/api/measure', {
    method: 'POST',
    headers: { origin, 'content-type': 'application/json' },
    body: JSON.stringify({
      id: crypto.randomUUID(),
      visitor: crypto.randomUUID(),
      session: crypto.randomUUID(),
      consent: true,
      action: 'view',
      area: 'content',
      page: 'home',
      source: 'vk',
      device: 'mobile',
    }),
  });
  assert.equal(event.status, 204);
  assert.equal(count(), before);

  // Enabling just one capability must leave the other off.
  const seoOnly = await (await load('/api/settings', {}, { SEARCH_INDEXING: true })).json();
  assert.equal(seoOnly.analyticsExcluded, true);
  assert.equal(seoOnly.googleAnalyticsId, undefined);
  const statsOnly = await load('/sitemap.xml', {}, { MEASUREMENT_ENABLED: true });
  assert.equal(statsOnly.status, 404);
  console.log('Staging excludes search and measurements even with Google settings present.');
}
