import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { importSnapshot, requiredMedia } from './import.mjs';

const id = '11111111-1111-4111-8111-111111111111';
const preview = '22222222-2222-4222-8222-222222222222';
const time = '2026-02-01 12:00:00';
const document = (section, data) => ({
  section,
  document: JSON.stringify(data),
  revision: 3,
  updated_at: time,
});
const tables = () => ({
  content: [
    document('settings', { logoUrl: '/media/' + id + '.svg', faviconUrl: '/images/mark.svg' }),
  ],
  gallery: [],
  products: [],
  promotions: [],
  vacancies: [],
  analytics_events: [],
  team_audit: [],
  team_memberships: [],
  team_google_logins: [],
});

async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(), 'salon-import-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const source = join(dir, 'source');
  const dest = join(dir, 'new');
  await mkdir(source);
  const file = 'logo.svg';
  const body = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>');
  await writeFile(join(source, file), body);
  const media = {
    key: id + '.svg',
    file,
    type: 'image/svg+xml; charset=utf-8',
    size: body.length,
    sha256: createHash('sha256').update(body).digest('hex'),
  };
  const data = { tables: tables(), media: [media] };
  async function run() {
    const snapshot = join(source, 'snapshot.json');
    await writeFile(snapshot, JSON.stringify(data));
    return importSnapshot(snapshot, dest);
  }
  return { dir, source, dest, media, run, data, body };
}

test('media includes archived records, immutable previews, old previews and private listings', () => {
  const rows = tables();
  rows.content.push(document('blocks', [{ payload: { slides: ['/media/' + id + '.svg'] } }]));
  const item = { id, mime: 'video/mp4', size: 423, archived: true, thumbnail: true };
  rows.gallery = [
    document('gallery', {
      items: [
        { ...item, previewId: preview },
        { ...item, id: preview },
      ],
    }),
  ];
  rows.vacancies = [
    document('vacancies', { items: [{ imageUrl: '/api/vacancies/images/' + id + '.webp' }] }),
  ];
  const manifest = requiredMedia(rows);
  assert.equal(manifest.length, 6);
  assert.deepEqual(
    manifest.find((m) => m.key === 'gallery/' + id + '.mp4'),
    {
      key: 'gallery/' + id + '.mp4',
      type: 'video/mp4',
      size: 423,
      url: '/api/gallery/files/' + id,
      adminUrl: '/api/admin/gallery/files/' + id,
    },
  );
  assert.ok(manifest.some((m) => m.key === 'gallery/' + preview + '-preview.jpg'));
  assert.ok(manifest.some((m) => m.key === 'gallery/' + id + '-' + preview + '-preview.jpg'));
  assert.equal(
    manifest.find((m) => m.type === 'image/webp').adminUrl,
    '/api/admin/vacancies/images/' + id + '.webp',
  );
});

test('only archived works pending deletion can omit media, with IDs still validated', () => {
  const work = {
    id,
    mime: 'video/mp4',
    size: 423,
    thumbnail: true,
    archived: true,
    deletionPending: true,
  };
  const media = (...items) =>
    requiredMedia({ ...tables(), content: [], gallery: [document('gallery', { items })] });
  assert.deepEqual(media(work), []);
  assert.equal(media({ ...work, archived: false }).length, 2);
  assert.equal(media({ ...work, deletionPending: 'true' }).length, 2);
  assert.throws(() => media(work, { ...work, archived: false }), /Invalid gallery data/);
  assert.throws(() => media({ ...work, id: '../other' }), /Invalid gallery data/);
  assert.throws(() => media({ ...work, mime: 'text/plain' }), /Invalid gallery data/);
});

test('initial import retains analytics, revisions, audit and roles without sessions or invites', async (t) => {
  const { run, dest, data, media, body } = await fixture(t);
  const member = {
    id,
    email: 'member@example.test',
    provider: 'google',
    role: 'editor',
    invited_role: 'admin',
    hours: 24,
    invited_at: time,
    expires_at: time,
    token_hash: null,
    revoked_at: null,
    accepted_at: time,
    subject: 'google:example',
    display_name: 'Member',
    last_login: null,
    active: 0,
    auth_epoch: 7,
    event_id: preview,
  };
  data.tables.team_memberships.push(member, {
    ...member,
    id: preview,
    subject: null,
    accepted_at: null,
    token_hash: 'discard',
  });
  data.tables.team_google_logins.push({ session_hash: 'discard' });
  data.tables.team_audit.push({ id, actor: 'owner', description: 'test', created_at: time });
  const event = {
    id,
    recorded_at: 1770000000000,
    day: '2026-02-01',
    hour: 12,
    visitor: 'visitor',
    session: 'visit',
    page: '/',
    action: 'visit',
    area: 'home',
    target: '',
    source: 'direct',
    device: 'mobile',
    target_id: '',
  };
  data.tables.analytics_events.push(event);
  const result = await run();
  assert.equal(result.bytes, body.length);
  assert.equal(result.counts.team_memberships, 1);
  assert.equal(result.counts.team_google_logins, 0);
  const sqlite = new DatabaseSync(join(dest, 'site.sqlite'), { readOnly: true });
  try {
    assert.deepEqual({ ...sqlite.prepare('SELECT * FROM content').get() }, data.tables.content[0]);
    assert.deepEqual(
      sqlite
        .prepare('SELECT * FROM team_memberships')
        .all()
        .map((r) => ({ ...r })),
      [{ ...member, auth_epoch: 8 }],
    );
    assert.equal(sqlite.prepare('SELECT * FROM team_google_logins').get(), undefined);
    assert.deepEqual(
      { ...sqlite.prepare('SELECT * FROM team_audit').get() },
      data.tables.team_audit[0],
    );
    assert.deepEqual({ ...sqlite.prepare('SELECT * FROM analytics_events').get() }, event);
  } finally {
    sqlite.close();
  }
  const { openBucket } = await import('./storage.mjs');
  const bucket = await openBucket(join(dest, 'media'));
  const file = await bucket.get(media.key);
  assert.deepEqual(Buffer.from(await new Response(file.body).arrayBuffer()), body);
  await assert.rejects(run, { code: 'EEXIST' });
});

test('reject incomplete snapshots, duplicates, untrusted paths and mismatched bytes without output', async (t) => {
  for (const change of [
    ({ data }) => delete data.tables.gallery,
    ({ data }) => {
      data.tables.content[0].document = '{"truncated":';
    },
    ({ data }) => data.tables.content.push(data.tables.content[0]),
    ({ data }) => data.tables.content.push(document('services', {})),
    ({ data }) => data.tables.promotions.push(document('promotions', { items: null })),
    ({ data }) =>
      data.tables.products.push(
        document('products', { items: [{ imageUrl: '/api/products/images/../wrong.jpg' }] }),
      ),
    ({ data }) =>
      data.tables.gallery.push(
        document('gallery', { items: [{ id, mime: 'image/jpeg', size: 2048, archived: true }] }),
      ),
    ({ data }) => {
      data.media = [];
    },
    ({ data, media }) => data.media.push(media),
    ({ media }) => {
      media.key = '../site.sqlite';
    },
    ({ media }) => {
      media.type = 'image/jpeg';
    },
    ({ media }) => {
      media.size += 1;
    },
    ({ media }) => {
      media.sha256 = '0'.repeat(64);
    },
    async ({ dir, media, body }) => {
      await writeFile(join(dir, 'outside.svg'), body);
      media.file = '../outside.svg';
    },
    async ({ source, media }) => {
      await symlink(join(source, media.file), join(source, 'alias'));
      media.file = 'alias';
    },
  ]) {
    const state = await fixture(t);
    await change(state);
    await assert.rejects(state.run);
    assert.deepEqual(
      await readdir(state.dir).then((names) => names.filter((n) => n !== 'outside.svg')),
      ['source'],
    );
  }
});

test('never replaces an existing directory, even without a database', async (t) => {
  const { dest, run } = await fixture(t);
  await mkdir(dest);
  await writeFile(join(dest, 'keep'), 'original');
  await assert.rejects(run, { code: 'EEXIST' });
  assert.equal(await readFile(join(dest, 'keep'), 'utf8'), 'original');
});
