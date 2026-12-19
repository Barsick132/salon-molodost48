// Exercise the actual release bundle, including the migration and Worker entry point.
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { checkVacancyStorage } from './check-vacancies.mjs';
import { checkPromotionStorage } from './check-promotions.mjs';
import { checkProductStorage } from './check-products.mjs';
import { checkAnalyticsStorage } from './check-analytics.mjs';
import { checkBackup } from './check-backup.mjs';
import { checkSeoStorage } from './check-seo.mjs';
import { checkGoogleSettings } from './check-google.mjs';
import { checkStaging } from './check-staging.mjs';

const dist = new URL('../../../dist/', import.meta.url);
const { default: worker } = await import(new URL('server/index.js', dist));
const db = new DatabaseSync(':memory:');
const migrations = new URL('.openai/drizzle/', dist);
for (const name of (await readdir(migrations)).filter((s) => s.endsWith('.sql')).sort()) {
  db.exec(await readFile(new URL(name, migrations), 'utf8'));
}

const images = new Map();
const env = {
  SEARCH_INDEXING: true,
  MEASUREMENT_ENABLED: true,
  ADMIN_EMAIL: 'owner@example.org',
  DB: {
    batch(statements) {
      db.exec('SAVEPOINT d1_batch');
      try {
        const results = statements.map((statement) =>
          statement.run ? statement.run() : statement.all(),
        );
        db.exec('RELEASE d1_batch');
        return results;
      } catch (error) {
        db.exec('ROLLBACK TO d1_batch; RELEASE d1_batch');
        throw error;
      }
    },
    prepare(sql) {
      const query = db.prepare(sql);
      return {
        first: () => query.get(),
        all: () => ({ results: query.all() }),
        bind: (...args) => ({
          first: () => query.get(...args),
          all: () => ({ results: query.all(...args) }),
          run: () => ({ meta: query.run(...args) }),
        }),
      };
    },
  },
  BUCKET: {
    async put(key, body) {
      images.set(key, await new Response(body).arrayBuffer());
    },
    get(key, { range } = {}) {
      const file = images.get(key);
      if (!file) return null;
      const data = range ? file.slice(range.offset, range.offset + range.length) : file;
      return { body: new Response(data).body, size: file.byteLength, httpEtag: '"test"' };
    },
    delete(key) {
      images.delete(key);
    },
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
const change = (path, method, body, headers = owner) =>
  fetchSite('/api/admin/' + path, {
    method,
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

await checkStaging({ worker, env, db, origin });
await checkBackup({ fetchSite, owner, db, images });
await checkAnalyticsStorage({ fetchSite, owner, get, db });

// An authenticated lookup can only search for an address. It never edits the site.
const originalFetch = globalThis.fetch;
try {
  let searches = 0;
  globalThis.fetch = async (url, init) => {
    searches++;
    assert.equal(new URL(url).origin, 'https://photon.komoot.io');
    assert.equal(new URL(url).searchParams.get('q'), 'липецк ангарская 23а');
    assert.equal(new URL(url).searchParams.get('lang'), 'default');
    assert.equal(init.credentials, 'omit');
    assert.equal(init.headers, undefined);
    return Response.json({
      features: [
        {
          properties: {
            city: 'Липецк',
            street: 'Ангарская улица',
            osm_key: 'building',
            housenumber: '23А',
          },
          geometry: { type: 'Point', coordinates: [39.4761357, 52.583635] },
        },
      ],
    });
  };
  const query = { address: 'Липецк, Ангарская 23 А' };
  const post = (body, headers = owner) => change('site/map/search', 'POST', body, headers);
  assert.equal((await post(query, { origin })).status, 401);
  assert.equal((await post(query, { ...owner, origin: 'https://other.example' })).status, 403);
  assert.equal((await post({ address: '' })).status, 400);
  assert.equal(searches, 0);
  const before = await get('/api/settings');
  const results = await post(query);
  assert.equal(results.status, 200);
  assert.deepEqual((await results.json())[0].origin, { lat: 52.583635, lon: 39.4761357 });
  assert.equal(searches, 1);
  assert.deepEqual(await get('/api/settings'), before);
  globalThis.fetch = async () => {
    throw new Error('offline');
  };
  assert.equal((await post(query)).status, 503);
} finally {
  globalThis.fetch = originalFetch;
}
await checkGoogleSettings({ get, owner, env });
await checkSeoStorage({ fetchSite, get, owner, env });
if (process.argv.includes('--browser')) {
  const { checkBrowser } = await import('./browser.mjs');
  await checkBrowser(fetchSite, owner, env);
}
for (const asset of ['/images/cover.webp', '/images/mark.svg']) {
  const photo = await fetchSite(asset);
  assert.equal(photo.status, 200);
  assert.ok(photo.headers.get('Content-Type').startsWith('image/'));
}
const html = await (await fetchSite('/')).text();
assert.match(html, /<div id="app">/);
for (const page of [
  '/services',
  '/contacts',
  '/promotions',
  '/products',
  '/admin/promotions',
  '/admin/products',
  '/vacancies',
  '/admin/vacancies',
  '/admin/services',
  '/admin/analytics',
  '/admin/login',
]) {
  assert.match(await (await fetchSite(page)).text(), /<div id="app">/);
}
const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)];
assert.ok(assets.length > 0);
for (const [, path] of assets) assert.equal((await fetchSite(path)).status, 200);
assert.equal((await fetchSite('/assets/missing.js')).status, 404);

assert.equal((await get('/readyz')).ok, true);
assert.equal((await fetchSite('/api/admin/auth/me')).status, 401);
assert.equal((await get('/api/admin/auth/me', owner)).role, 'owner');
assert.equal(
  (
    await fetchSite('/api/admin/services', {
      headers: { ...owner, 'oai-authenticated-user-email': 'guest@example.org' },
    })
  ).status,
  403,
);
assert.equal(
  (await change('site/brand', 'PUT', {}, { ...owner, origin: 'https://other.example' })).status,
  403,
);
assert.equal((await change('site/brand', 'PUT', { accentColor: 'invalid' })).status, 400);
assert.equal((await change('site/brand', 'PUT', { brandName: 'Тест' })).status, 200);
assert.equal((await get('/api/settings')).brand.name, 'Тест');

const { palettes } = await get('/api/settings');
const putPalettes = (value, headers) =>
  change('site/palettes', 'PUT', { palettes: value }, headers);
const custom = structuredClone(palettes);
custom.dark.accent = '#fce670';
custom.light.accent = '#344156';
assert.equal((await putPalettes(custom, { origin })).status, 401);
assert.equal((await putPalettes({ light: custom.light })).status, 400);
assert.equal(
  (await putPalettes({ ...custom, dark: { ...custom.dark, text: custom.dark.background } })).status,
  400,
);
assert.equal(
  (await putPalettes({ ...custom, light: { ...custom.light, footer: '</style>' } })).status,
  400,
);
assert.deepEqual((await get('/api/settings')).palettes, palettes);
assert.equal((await putPalettes(custom)).status, 200);
assert.deepEqual((await get('/api/admin/site', owner)).palettes, custom);
const themedHtml = await (await fetchSite('/contacts')).text();
assert.ok(themedHtml.includes('--color-accent:#fce670'));
assert.ok(themedHtml.includes('--color-accent:#344156'));
assert.equal((await putPalettes(palettes)).status, 200);

// The launch can leave demo offers and job adverts visible without submitting them for search.
async function checkHeldListing(path) {
  const held = (url) =>
    worker.fetch(new Request(origin + url), { ...env, SEARCH_HOLD_LISTINGS: true });
  const section = path.slice(0, path.lastIndexOf('/'));
  const xml = await (await held('/sitemap.xml')).text();
  assert.ok(xml.includes(origin + '/contacts'));
  assert.ok(!xml.includes(origin + section));
  for (const url of [section, path]) {
    const page = await held(url);
    assert.equal(page.status, 200);
    assert.match(page.headers.get('x-robots-tag') ?? '', /noindex/);
    assert.match(await page.text(), /name="robots" content="noindex/);
    assert.match((await (await held('/api/seo?path=' + url)).json()).robots, /^noindex/);
    assert.match((await get('/api/seo?path=' + url)).robots, /^index/);
  }
}
await checkVacancyStorage({ fetchSite, owner, get, change, checkHeldListing });
await checkPromotionStorage({ fetchSite, owner, get, change, checkHeldListing });
await checkProductStorage({ fetchSite, owner, get, change });

const album = '/api/admin/gallery';
const publicAlbum = '/api/gallery';
assert.equal((await fetchSite(album)).status, 401);
assert.equal((await fetchSite(publicAlbum)).status, 404);
// The optional browser run leaves one archived upload in this same database.
const initialItems = (await get(album, owner)).items;
assert.ok(initialItems.every((item) => item.archived));
const sendFile = (mime, body, path = album + '/upload') =>
  fetchSite(path, { method: 'POST', headers: { ...owner, 'Content-Type': mime }, body });
const editAlbum = async (path, body, method = 'PATCH') => {
  const { revision } = await get(album, owner);
  const result = await change('gallery/' + path, method, body, {
    ...owner,
    'If-Match': String(revision),
  });
  assert.equal(result.status, 200);
};
const checkFiles = async (path, visible, adminStatus = 200) => {
  for (const file of [path, path + '/preview']) {
    assert.equal((await fetchSite(album + file, { headers: owner })).status, adminStatus);
    assert.equal((await fetchSite(album + file)).status, 401);
    for (const method of ['GET', 'HEAD']) {
      assert.equal((await fetchSite(publicAlbum + file, { method })).status, visible ? 200 : 404);
    }
  }
};
assert.equal((await sendFile('video/mp4', 'invalid')).status, 415);
assert.equal((await sendFile('text/plain', 'invalid')).status, 415);
assert.deepEqual((await get(album, owner)).items, initialItems);
const photoBytes = await (await fetchSite('/images/copper.webp')).arrayBuffer();
const { item: work } = await (await sendFile('image/webp', photoBytes)).json();
assert.equal(work.archived, false);
const imagePath = '/files/' + work.id;
const thumbnail = new Uint8Array([255, 216, 255, 0, 1]);
assert.equal((await sendFile('image/jpeg', thumbnail, album + imagePath + '/preview')).status, 200);
await checkFiles(imagePath, false);
await editAlbum('options', { enabled: true, title: 'Портфолио' }, 'PUT');
await checkFiles(imagePath, true);
assert.equal((await get('/api/settings')).gallery.title, 'Портфолио');
assert.deepEqual(
  (await get(publicAlbum)).items.map((i) => i.id),
  [work.id],
);
await editAlbum('items/' + work.id, {
  title: 'Волосы',
  description: 'Скрыто',
  showDescription: false,
});
assert.equal((await get(publicAlbum)).items[0].description, '');

// An upload to an enabled gallery is public even before a caption is saved.
const { clip } = await import('./check-gallery.mjs');
const { item: movie } = await (await sendFile('video/webm', clip)).json();
assert.equal(movie.archived, false);
const moviePath = '/files/' + movie.id;
assert.equal((await fetchSite(publicAlbum + moviePath)).status, 200);
assert.equal((await get(publicAlbum)).items.length, 2);
assert.equal((await sendFile('image/jpeg', thumbnail, album + moviePath + '/preview')).status, 200);
await checkFiles(moviePath, true);

// Simulate a gallery saved before archives existed, including an unpublished photo.
const galleryRow = db.prepare("SELECT document, revision FROM gallery WHERE section = 'gallery'");
const snapshot = galleryRow.get();
const legacy = JSON.parse(snapshot.document);
const oldPhoto = legacy.items.find((i) => i.id === work.id);
// Exercise both the legacy thumbnail key and the versioned video poster.
const photoPreview = 'gallery/' + work.id + '-' + oldPhoto.previewId + '-preview.jpg';
images.set('gallery/' + work.id + '-preview.jpg', images.get(photoPreview));
assert.ok(images.delete(photoPreview));
delete oldPhoto.previewId;
delete oldPhoto.archived;
oldPhoto.published = false;
oldPhoto.publishedAt = null;
const oldMovie = legacy.items.find((i) => i.id === movie.id);
delete oldMovie.archived;
oldMovie.published = true;
oldMovie.publishedAt = '2025-04-01T00:00:00.000Z';
db.prepare("UPDATE gallery SET document = ? WHERE section = 'gallery'").run(JSON.stringify(legacy));
const migrated = await get(album, owner);
assert.equal(migrated.revision, snapshot.revision);
assert.ok(migrated.items.every((i) => typeof i.archived === 'boolean' && !('published' in i)));
assert.deepEqual(
  (await get(publicAlbum)).items.map((i) => [i.id, i.publishedAt]),
  [
    [work.id, work.createdAt],
    [movie.id, oldMovie.publishedAt],
  ],
);
await checkFiles(imagePath, true);
assert.equal(
  (
    await change(
      'gallery/items/' + work.id,
      'PATCH',
      { archived: true },
      { ...owner, 'If-Match': '0' },
    )
  ).status,
  409,
);
await editAlbum('items/' + movie.id, { title: 'Видео' });
assert.equal(
  (await fetchSite(publicAlbum + moviePath, { method: 'HEAD' })).headers.get('Content-Length'),
  String(clip.length),
);
const range = await fetchSite(publicAlbum + moviePath, { headers: { Range: 'bytes=1-16' } });
assert.equal(range.status, 206);
assert.equal(range.headers.get('Content-Range'), 'bytes 1-16/' + clip.length);
assert.deepEqual(Buffer.from(await range.arrayBuffer()), clip.subarray(1, 17));
assert.equal(
  (await fetchSite(publicAlbum + moviePath, { headers: { Range: 'bytes=999999-' } })).status,
  416,
);
const slot = (await get('/api/blocks')).blocks.find((b) => b.type === 'gallery');
const editSlot = async (body) =>
  assert.equal((await change('blocks/' + slot.id, 'PATCH', body)).status, 200);
await editSlot({ payload: { count: 1, kind: 'video' } });
assert.deepEqual(
  (await get('/api/blocks')).works.map((i) => i.id),
  [movie.id],
);
await editSlot({ payload: { source: 'manual', selection: [work.id, movie.id] } });
assert.deepEqual(
  (await get('/api/blocks')).works.map((i) => i.id),
  [work.id, movie.id],
);
await editAlbum('items/' + work.id, { archived: true });
await checkFiles(imagePath, false);
assert.deepEqual(
  (await get(publicAlbum)).items.map((i) => i.id),
  [movie.id],
);
assert.deepEqual(
  (await get('/api/blocks')).works.map((i) => i.id),
  [movie.id],
);
assert.ok(!JSON.stringify(await get('/api/blocks')).includes(work.id));
await editAlbum('items/' + movie.id, { archived: true });
await checkFiles(moviePath, false);
assert.equal(
  (await fetchSite(publicAlbum + moviePath, { headers: { Range: 'bytes=1-16' } })).status,
  404,
);
assert.equal((await get('/api/settings')).gallery, null);
assert.equal((await fetchSite(publicAlbum)).status, 404);
assert.equal((await get('/api/blocks')).works.length, 0);
assert.ok(!(await get('/api/blocks')).blocks.some((b) => b.type === 'gallery'));
const savedSlot = (await get('/api/admin/blocks', owner)).blocks.find((b) => b.id === slot.id);
assert.deepEqual(savedSlot.payload.selection, [work.id, movie.id]);
await editAlbum('items/' + movie.id, { archived: false });
await editAlbum('items/' + work.id, { archived: false });
await checkFiles(moviePath, true);
await checkFiles(imagePath, true);
assert.equal((await get('/api/settings')).gallery.title, 'Портфолио');
const restored = (await get('/api/blocks')).works;
assert.deepEqual(
  restored.map((i) => i.id),
  [work.id, movie.id],
);
assert.equal(restored[0].title, 'Волосы');
assert.equal(restored[0].description, '');
assert.equal((await get(album, owner)).items.find((i) => i.id === work.id).description, 'Скрыто');
// Older clients can still send DELETE. It must archive the item and preserve both files.
await editAlbum('items/' + work.id, undefined, 'DELETE');
await checkFiles(imagePath, false);
assert.equal((await get(album, owner)).items.find((i) => i.id === work.id).archived, true);
await editAlbum('items/' + work.id, { archived: false });
await checkFiles(imagePath, true);
await editSlot({ enabled: false });
assert.equal((await get('/api/blocks')).works.length, 0);
assert.equal((await get(publicAlbum)).items.length, 2);
await editAlbum('options', { enabled: false, title: 'Портфолио' }, 'PUT');
assert.equal((await fetchSite(publicAlbum)).status, 404);
await checkFiles(moviePath, false);
await checkFiles(imagePath, false);
assert.equal((await get(album, owner)).items.length, initialItems.length + 2);

// Even with the module disabled, permanent removal requires an archived work.
const staff = (role) => {
  const id = 'gallery-' + role;
  const email = id + '@example.org';
  db.prepare(
    `INSERT INTO team_memberships
      (id,email,provider,role,hours,invited_at,expires_at,subject,accepted_at,active,event_id)
      VALUES (?,?,'sites',?,24,'now','later',?,'now',1,?)`,
  ).run(id, email, role, 'sites:' + id, id);
  return { origin, 'oai-authenticated-user-email': email, 'oai-authenticated-user-id': id };
};
const editor = staff('editor');
const admin = staff('admin');
assert.equal((await get('/api/admin/auth/me', editor)).role, 'editor');
const expectedFiles = new Map(images);
const selected = [work.id, movie.id];
for (const [item, actor] of [
  [work, owner],
  [movie, admin],
]) {
  const path = '/items/' + item.id;
  const before = (await get(album, owner)).revision;
  const remove = (headers, revision, base = album) =>
    fetchSite(base + path + '/permanent', {
      method: 'DELETE',
      headers: { ...headers, 'If-Match': String(revision) },
    });
  assert.equal((await remove(actor, before)).status, 409);
  await editAlbum(path.slice(1), { archived: true });
  const { revision } = await get(album, owner);
  assert.equal((await remove(actor, before)).status, 409);
  assert.equal((await remove({ origin }, revision)).status, 401);
  assert.equal((await remove(editor, revision)).status, 403);
  assert.equal((await remove(owner, revision, publicAlbum)).status, 405);
  assert.deepEqual(images, expectedFiles);

  const deleted = await remove(actor, revision);
  assert.equal(deleted.status, 200);
  assert.deepEqual(await deleted.json(), await get(album, owner));
  const keys = [...expectedFiles.keys()].filter((key) => key.startsWith('gallery/' + item.id));
  assert.equal(keys.length, 2);
  for (const key of keys) expectedFiles.delete(key);
  assert.deepEqual(images, expectedFiles);
  await checkFiles('/files/' + item.id, false, 404);
  selected.shift();
  const block = (await get('/api/admin/blocks', owner)).blocks.find((b) => b.id === slot.id);
  assert.equal(block.payload.source, 'manual');
  assert.deepEqual(block.payload.selection, selected);
}
assert.deepEqual((await get(album, owner)).items, initialItems);
await editSlot({ enabled: true });
assert.ok(!(await get('/api/blocks')).blocks.some((b) => b.id === slot.id));
assert.equal((await change('blocks/reset-defaults', 'POST', {})).status, 200);
console.log(
  'Gallery storage, archive, restoration, permanent deletion, ranges and selections passed.',
);

const { categories } = await get('/api/services');
assert.equal(categories.length, 4);
assert.equal(categories.flatMap((c) => c.services).length, 66);
const service = categories[0].services[0];
const version = (await get('/api/admin/services', owner)).revision;
const patchService = (headers) =>
  change('services/' + service.id, 'PATCH', { priceFrom: 1750 }, headers);
const catalogueHeaders = { ...owner, 'If-Match': String(version) };
assert.equal((await patchService(owner)).status, 428);
assert.equal((await patchService(catalogueHeaders)).status, 200);
assert.equal((await patchService(catalogueHeaders)).status, 409);
assert.equal(
  (await change('services/categories/' + categories[0].id, 'DELETE', undefined, catalogueHeaders))
    .status,
  409,
);
assert.equal((await get('/api/services')).categories[0].services[0].priceFrom, 1750);
assert.equal((await change('site/visibility', 'PUT', { servicesPageEnabled: false })).status, 200);
assert.equal((await fetchSite('/api/services')).status, 404);
assert.equal((await get('/api/admin/services', owner)).services.length, 66);
const { blocks } = await get('/api/blocks');
assert.equal((await change('blocks/' + blocks[0].id, 'PATCH', { enabled: false })).status, 200);
assert.equal((await get('/api/blocks')).blocks.length, blocks.length - 1);
const adminBlocks = (await get('/api/admin/blocks', owner)).blocks;
assert.ok(adminBlocks.some((b) => b.id === blocks[0].id && !b.enabled));
assert.equal(
  adminBlocks.filter((b) => b.enabled && b.type !== 'gallery').length,
  blocks.length - 1,
);
const form = new FormData();
const picture = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"/>';
form.append('file', new Blob([picture], { type: 'image/svg+xml' }), 'logo.svg');
const upload = await fetchSite('/api/admin/media', { headers: owner, method: 'POST', body: form });
assert.equal(upload.status, 200);
const { url } = await upload.json();
const media = await fetchSite(url);
assert.equal(await media.text(), picture);
assert.match(media.headers.get('Content-Security-Policy'), /sandbox/);
assert.equal(
  (await fetchSite('/api/admin' + url, { method: 'DELETE', headers: owner })).status,
  200,
);
assert.equal((await fetchSite(url)).status, 404);
const meta = await change('site/brand', 'PUT', {
  seoTitle: 'Салон <тест>',
  seoDescription: '"Тест" & уход',
  faviconUrl: '/media/test.png',
});
assert.equal(meta.status, 200);
const document = await (await fetchSite('/')).text();
assert.ok(document.includes('<title>Салон &lt;тест&gt;</title>'));
assert.ok(document.includes('content="&quot;Тест&quot; &amp; уход"'));
assert.ok(document.includes('rel="icon" href="/media/test.png"'));
db.close();
console.log('Sites bundle passed SPA, access, SQLite persistence, catalogue and media checks.');
