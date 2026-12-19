import assert from 'node:assert/strict';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { openBucket, openDatabase } from './storage.mjs';

const migrations = new URL('../../drizzle/', import.meta.url);

async function temporary(t) {
  const dir = await mkdtemp(join(tmpdir(), 'molodost-vps-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

test('migrations survive restarts and conditional writes preserve revisions', async (t) => {
  const path = join(await temporary(t), 'site.sqlite');
  const first = openDatabase(path, migrations);
  try {
    const insert = first.DB.prepare(
      'INSERT OR IGNORE INTO content(section, document, revision) VALUES (?, ?, 1)',
    ).bind('blocks', '[]');
    assert.equal((await insert.run()).meta.changes, 1);
    assert.equal((await insert.run()).meta.changes, 0);
  } finally {
    first.close();
  }
  const { DB, close } = openDatabase(path, migrations);
  t.after(close);
  const query = DB.prepare('SELECT revision FROM content WHERE section = ?');
  assert.equal(await query.bind('settings').first(), null);
  assert.equal((await query.bind('blocks').first()).revision, 1);
  assert.deepEqual((await DB.prepare('SELECT target_id FROM analytics_events').all()).results, []);
});

test('failed schema changes roll back and existing migrations cannot be modified', async (t) => {
  const dir = await temporary(t);
  const path = join(dir, 'site.sqlite');
  const file = join(dir, '0000.sql');
  await writeFile(file, 'CREATE TABLE demo (id INTEGER); SELECT bad FROM demo;');
  assert.throws(() => openDatabase(path, dir), /bad/);
  await writeFile(file, 'CREATE TABLE demo (id INTEGER);');
  openDatabase(path, dir).close();
  await writeFile(file, 'CREATE TABLE demo (name TEXT);');
  assert.throws(() => openDatabase(path, dir), /0000.sql/);
});

test('batch commits as one operation and a failure leaves no partial audit entries', async (t) => {
  const { DB, sqlite, close } = openDatabase(':memory:', migrations);
  t.after(close);
  const insert = DB.prepare(
    "INSERT INTO team_audit VALUES (?, 'test', 'event', CURRENT_TIMESTAMP)",
  );
  const rows = DB.prepare('SELECT id FROM team_audit ORDER BY id');
  sqlite.exec('SAVEPOINT outer_write');
  await assert.rejects(DB.batch([insert.bind('a'), insert.bind('a')]), /UNIQUE/);
  assert.equal(await rows.first(), null);
  const [result] = await DB.batch([insert.bind('a'), insert.bind('b')]);
  assert.equal(result.meta.changes, 1);
  assert.deepEqual(
    (await rows.all()).results.map((row) => row.id),
    ['a', 'b'],
  );
  sqlite.exec('ROLLBACK TO outer_write; RELEASE outer_write');
  assert.equal(await rows.first(), null);
});

test('video streams support ranges, full object size, ETag, cancellation and deletion', async (t) => {
  const bucket = await openBucket(await temporary(t));
  const key = 'gallery/clip.mp4';
  assert.equal(await bucket.get(key), null);
  await bucket.put(key, new Response('0123456789').body, {
    httpMetadata: { contentType: 'video/mp4' },
  });
  const file = await bucket.get(key, { range: { offset: 2, length: 4 } });
  assert.equal(file.size, 10);
  assert.equal(await new Response(file.body).text(), '2345');
  const header = await bucket.get(key, { range: { offset: 0, length: 128 } });
  assert.equal(await new Response(header.body).text(), '0123456789');
  assert.equal(header.httpEtag, file.httpEtag);
  await (await bucket.get(key)).body.cancel();
  await bucket.put(key, new TextEncoder().encode('abcdefghij').buffer);
  const replaced = await bucket.get(key);
  assert.notEqual(replaced.httpEtag, file.httpEtag);
  await bucket.delete(key);
  assert.equal(await new Response(replaced.body).text(), 'abcdefghij');
  assert.equal(await bucket.get(key), null);
  await bucket.delete(key);
});

test('deleting a gallery original and cover removes only their files from disk', async (t) => {
  const dir = await temporary(t);
  const bucket = await openBucket(dir);
  const clip = 'gallery/2ef84377-56e7-4ceb-9a68-5014ca8c94bf';
  const photo = 'gallery/ca5b786d-d57b-4fd6-84c7-191975d05313';
  const removed = [clip + '.mp4', clip + '-b03089f6-0536-4259-8e32-c4a84b95bcb3-preview.jpg'];
  const kept = [photo + '.webp', photo + '-preview.jpg'];
  for (const key of [...removed, ...kept]) await bucket.put(key, Buffer.from(key));
  assert.equal((await readdir(dir)).length, 4);
  for (const key of removed) await bucket.delete(key);
  assert.deepEqual((await readdir(dir)).map(decodeURIComponent).sort(), kept.toSorted());
  const reopened = await openBucket(dir);
  for (const key of kept) {
    assert.equal(await new Response((await reopened.get(key)).body).text(), key);
  }
});

test('a failed upload leaves the previous object intact and paths cannot escape the bucket', async (t) => {
  const dir = await temporary(t);
  const bucket = await openBucket(dir);
  const key = 'products/salon.jpg';
  await bucket.put(key, Buffer.from('original'));
  const interrupted = new ReadableStream({ start: (c) => c.error(new Error('cancelled')) });
  await assert.rejects(bucket.put(key, interrupted), /cancelled/);
  assert.equal((await readdir(dir)).length, 1);
  assert.equal(await new Response((await bucket.get(key)).body).text(), 'original');
  await assert.rejects(bucket.get('../secret'));
  await assert.rejects(bucket.put('/absolute', Buffer.alloc(1)));
  await assert.rejects(bucket.delete('gallery/../../secret'));
});
