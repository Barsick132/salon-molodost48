// Exercise the actual release bundle, including the migration and Worker entry point.
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';

const dist = new URL('../../../dist/', import.meta.url);
const { default: worker } = await import(new URL('server/index.js', dist));
const db = new DatabaseSync(':memory:');
const migrations = new URL('.openai/drizzle/', dist);
for (const name of (await readdir(migrations)).filter((s) => s.endsWith('.sql')).sort()) {
  db.exec(await readFile(new URL(name, migrations), 'utf8'));
}

const images = new Map();
const env = {
  ADMIN_EMAIL: 'owner@example.org',
  DB: {
    prepare(sql) {
      const query = db.prepare(sql);
      return {
        first: () => query.get(),
        bind: (...args) => ({
          first: () => query.get(...args),
          run: () => ({ meta: query.run(...args) }),
        }),
      };
    },
  },
  BUCKET: {
    async put(key, body) { images.set(key, await new Response(body).arrayBuffer()); },
    get(key) { return images.has(key) ? { body: images.get(key), httpEtag: '"test"' } : null; },
    delete(key) { images.delete(key); },
  },
};
const origin = 'https://example.org';
const owner = {
  origin,
  'oai-authenticated-user-email': env.ADMIN_EMAIL,
  'oai-authenticated-user-id': 'owner',
};
function fetchSite(path, init = {}) {
  return worker.fetch(new Request(origin + path, init), env);
}
const get = async (path, headers) => {
  const response = await fetchSite(path, { headers });
  assert.equal(response.status, 200, path);
  return response.json();
};
const change = (path, method, body, headers = owner) => fetchSite('/api/admin/' + path, {
  method, headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
});

if (process.argv.includes('--browser')) {
  const { checkBrowser } = await import('./browser.mjs');
  await checkBrowser(fetchSite, owner);
}
for (const asset of ['/images/cover.webp', '/images/mark.svg']) {
  const photo = await fetchSite(asset);
  assert.equal(photo.status, 200);
  assert.ok(photo.headers.get('Content-Type').startsWith('image/'));
}
const html = await (await fetchSite('/')).text();
assert.match(html, /<div id="app">/);
for (const page of ['/services', '/contacts', '/admin/services', '/admin/login']) {
  assert.equal(await (await fetchSite(page)).text(), html);
}
const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)];
assert.ok(assets.length > 0);
for (const [, path] of assets) assert.equal((await fetchSite(path)).status, 200);
assert.equal((await fetchSite('/assets/missing.js')).status, 404);

assert.equal((await get('/readyz')).ok, true);
assert.equal((await fetchSite('/api/admin/auth/me')).status, 401);
assert.equal((await get('/api/admin/auth/me', owner)).role, 'admin');
assert.equal((await fetchSite('/api/admin/services', { headers: { ...owner, 'oai-authenticated-user-email': 'guest@example.org' } })).status, 403);
assert.equal((await change('site/brand', 'PUT', {}, { ...owner, origin: 'https://other.example' })).status, 403);
assert.equal((await change('site/brand', 'PUT', { accentColor: 'invalid' })).status, 400);
assert.equal((await change('site/brand', 'PUT', { brandName: 'Тест' })).status, 200);
assert.equal((await get('/api/settings')).brand.name, 'Тест');

const { palettes } = await get('/api/settings');
const putPalettes = (value, headers) => change('site/palettes', 'PUT', { palettes: value }, headers);
const custom = structuredClone(palettes);
custom.dark.accent = '#fce670';
custom.light.accent = '#344156';
assert.equal((await putPalettes(custom, { origin })).status, 401);
assert.equal((await putPalettes({ light: custom.light })).status, 400);
assert.equal((await putPalettes({ ...custom, dark: { ...custom.dark, text: custom.dark.background } })).status, 400);
assert.equal((await putPalettes({ ...custom, light: { ...custom.light, footer: '</style>' } })).status, 400);
assert.deepEqual((await get('/api/settings')).palettes, palettes);
assert.equal((await putPalettes(custom)).status, 200);
assert.deepEqual((await get('/api/admin/site', owner)).palettes, custom);
const themedHtml = await (await fetchSite('/contacts')).text();
assert.ok(themedHtml.includes('--color-accent:#fce670'));
assert.ok(themedHtml.includes('--color-accent:#344156'));
assert.equal((await putPalettes(palettes)).status, 200);

const { categories } = await get('/api/services');
assert.equal(categories.length, 4);
assert.equal(categories.flatMap((c) => c.services).length, 66);
const service = categories[0].services[0];
assert.equal((await change('services/' + service.id, 'PATCH', { priceFrom: 1750 })).status, 200);
assert.equal((await get('/api/services')).categories[0].services[0].priceFrom, 1750);
assert.equal((await change('site/visibility', 'PUT', { servicesPageEnabled: false })).status, 200);
assert.equal((await fetchSite('/api/services')).status, 404);
assert.equal((await get('/api/admin/services', owner)).services.length, 66);
const { blocks } = await get('/api/blocks');
assert.equal((await change('blocks/' + blocks[0].id, 'PATCH', { enabled: false })).status, 200);
assert.equal((await get('/api/blocks')).blocks.length, blocks.length - 1);
const adminBlocks = (await get('/api/admin/blocks', owner)).blocks;
assert.ok(adminBlocks.some(b => b.id === blocks[0].id && !b.enabled));
assert.equal(adminBlocks.filter(b => b.enabled).length, blocks.length - 1);
const form = new FormData();
const picture = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"/>';
form.append('file', new Blob([picture], { type: 'image/svg+xml' }), 'logo.svg');
const upload = await fetchSite('/api/admin/media', { headers: owner, method: 'POST', body: form });
assert.equal(upload.status, 200);
const { url } = await upload.json();
const media = await fetchSite(url);
assert.equal(await media.text(), picture);
assert.match(media.headers.get('Content-Security-Policy'), /sandbox/);
assert.equal((await fetchSite('/api/admin' + url, { method: 'DELETE', headers: owner })).status, 200);
assert.equal((await fetchSite(url)).status, 404);
const meta = await change('site/brand', 'PUT', {
  seoTitle: 'Салон <тест>', seoDescription: '"Тест" & уход', faviconUrl: '/media/test.png',
});
assert.equal(meta.status, 200);
const document = await (await fetchSite('/services')).text();
assert.ok(document.includes('<title>Салон &lt;тест&gt;</title>'));
assert.ok(document.includes('content="&quot;Тест&quot; &amp; уход"'));
assert.ok(document.includes('rel="icon" href="/media/test.png"'));
db.close();
console.log('Sites bundle passed SPA, access, SQLite persistence, catalogue and media checks.');
