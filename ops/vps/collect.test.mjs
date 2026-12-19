import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { collect } from './collect.mjs';
import { importSnapshot } from './import.mjs';

const id = '11111111-1111-4111-8111-111111111111';
const svg = '<svg xmlns="http://www.w3.org/2000/svg"/>';
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
);
function row(section, value) {
  return { section, revision: 1, updated_at: '2026-01-01', document: JSON.stringify(value) };
}

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'collect-test-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const backup = join(root, 'backup.json');
  const out = join(root, 'out');
  const attachments = join(root, 'attachments');
  await mkdir(attachments);
  const tables = {
    content: [
      row('settings', { logoUrl: '/media/' + id + '.svg', url: 'https://external.invalid' }),
    ],
    gallery: [],
    products: [],
    promotions: [],
    vacancies: [],
    team_memberships: [],
    team_google_logins: [],
    analytics_events: [],
    team_audit: [],
  };
  async function run(request) {
    await writeFile(backup, JSON.stringify({ tables }));
    return collect(backup, out, attachments, request);
  }
  return { run, root, out, attachments, tables, result: join(out, 'snapshot.json') };
}

test('only public URLs, private file supplied later, successful downloads reused and importable', async (t) => {
  const { run, root, result, attachments, tables } = await fixture(t);
  tables.gallery.push(
    row('gallery', { items: [{ id, archived: true, mime: 'image/png', size: png.length }] }),
  );
  const calls = [];
  const fetchPublic = async (url, options) => {
    calls.push([String(url), options]);
    return String(url).endsWith('.svg')
      ? new Response(svg, { headers: { 'Content-Type': 'image/svg+xml; charset=utf-8' } })
      : new Response(null, { status: 404 });
  };
  const key = 'gallery/' + id + '.png';
  assert.deepEqual((await run(fetchPublic)).missing, [key]);
  await assert.rejects(readFile(result), { code: 'ENOENT' });
  assert.deepEqual(
    calls.map(([url]) => url),
    [
      'https://salon-molodost48.tidysnow.chatgpt.site/media/' + id + '.svg',
      'https://salon-molodost48.tidysnow.chatgpt.site/api/gallery/files/' + id,
    ],
  );
  for (const [, options] of calls) {
    assert.equal(options.redirect, 'error');
    assert.equal(options.credentials, 'omit');
    assert.equal(options.headers, undefined);
  }
  await mkdir(join(attachments, 'gallery'));
  await writeFile(join(attachments, key), png);
  assert.deepEqual((await run(fetchPublic)).missing, []);
  assert.equal(calls.length, 2);
  const imported = await importSnapshot(result, join(root, 'database'));
  assert.equal(imported.files, 2);
});

test('HTML, redirects, wrong MIME, size errors and unsafe attachments cannot enter snapshot', async (t) => {
  const { run, result, attachments, root } = await fixture(t);
  for (const response of [
    Response.redirect('https://untrusted.invalid/'),
    new Response('<html></html>', { headers: { 'Content-Type': 'image/svg+xml' } }),
    new Response(svg, { headers: { 'Content-Type': 'image/jpeg' } }),
    new Response(svg, { headers: { 'Content-Type': 'image/svg+xml', 'Content-Length': '11' } }),
  ]) {
    assert.deepEqual((await run(async () => response)).missing, [id + '.svg']);
  }
  await writeFile(join(root, 'external.svg'), svg);
  await symlink(join(root, 'external.svg'), join(attachments, id + '.svg'));
  assert.deepEqual(
    (await run(async () => new Response(svg, { headers: { 'Content-Type': 'image/svg+xml' } })))
      .missing,
    [id + '.svg'],
  );
  await assert.rejects(readFile(result), { code: 'ENOENT' });
});

test('never use another directory or resume a different snapshot', async (t) => {
  const { run, out, tables } = await fixture(t);
  const offline = async () => {
    throw new Error('offline');
  };
  await mkdir(out);
  await assert.rejects(run(offline));
  await rm(out, { recursive: true });
  await run(offline);
  tables.content[0].revision++;
  await assert.rejects(run(offline));
});

test('corrupt partial files are fetched again before the snapshot is sealed', async (t) => {
  const { run, root, out, tables, result } = await fixture(t);
  tables.gallery.push(row('gallery', { items: [{ id, size: png.length, mime: 'image/png' }] }));
  const image = () => new Response(svg, { headers: { 'Content-Type': 'image/svg+xml' } });
  const missing = await run(async (url) =>
    String(url).endsWith('.svg')
      ? image()
      : new Response(png.subarray(0, 45), { headers: { 'Content-Type': 'image/png' } }),
  );
  assert.deepEqual(missing.missing, ['gallery/' + id + '.png']);
  const cached = (await readdir(out)).find((name) => name.endsWith('.svg'));
  await writeFile(join(out, cached), 'damaged data');
  const ready = await run(async (url) =>
    String(url).endsWith('.svg')
      ? image()
      : new Response(png, { headers: { 'Content-Type': 'image/png' } }),
  );
  assert.deepEqual(ready.missing, []);
  assert.equal((await importSnapshot(result, join(root, 'db'))).files, 2);
});
