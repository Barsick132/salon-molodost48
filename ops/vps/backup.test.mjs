import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createBackup } from './backup.mjs';
import { openBucket, openDatabase } from './storage.mjs';

const id = '20cf8110-23df-46f0-89d0-ad597e4ecdef';
const key = 'gallery/' + id + '.webm';
const filename = encodeURIComponent(key);
async function setup(t) {
  const root = await fs.realpath(await fs.mkdtemp(join(tmpdir(), 'molodost backup-')));
  const data = join(root, 'data');
  const dest = join(root, 'backups');
  const db = openDatabase(join(data, 'site.sqlite'), new URL('../../drizzle/', import.meta.url));
  t.after(async () => {
    db.close();
    await fs.rm(root, { recursive: true, force: true });
  });
  const media = join(data, 'media');
  const bucket = await openBucket(media);
  await bucket.put(key, Buffer.from('clip'));
  db.sqlite
    .prepare('INSERT INTO gallery (section, document, revision) VALUES (?, ?, ?)')
    .run(
      'gallery',
      JSON.stringify({ items: [{ id, mime: 'video/webm', size: 4, archived: true }] }),
      7,
    );
  return { root, data, dest, media, bucket, sqlite: db.sqlite };
}

test('CLI creates a private restorable archive of committed WAL state, excluding uploads in progress', async (t) => {
  const { root, data, dest, media, sqlite } = await setup(t);
  await fs.writeFile(join(media, '.partial'), 'unfinished upload');
  sqlite.exec('BEGIN IMMEDIATE; UPDATE gallery SET revision = 8');
  execFileSync(process.execPath, [
    fileURLToPath(new URL('backup.mjs', import.meta.url)),
    data,
    dest,
  ]);
  sqlite.exec('ROLLBACK');
  const names = await fs.readdir(dest);
  assert.equal(names.length, 1);
  const archive = join(dest, names[0]);
  assert.match(archive, /\.tar\.gz$/);
  assert.equal((await fs.stat(archive)).mode & 0o777, 0o600);
  execFileSync('tar', ['-xzf', archive, '-C', root]);
  const restored = new DatabaseSync(join(root, 'site.sqlite'), { readOnly: true });
  try {
    assert.equal(restored.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
    assert.equal(restored.prepare('SELECT revision FROM gallery').get().revision, 7);
  } finally {
    restored.close();
  }
  assert.deepEqual(await fs.readdir(join(root, 'media')), [filename]);
  assert.equal(await fs.readFile(join(root, 'media', filename), 'utf8'), 'clip');
});

test('backups can finish after a gallery file is removed but before its record is cleared', async (t) => {
  const { root, data, dest, bucket, sqlite } = await setup(t);
  const item = { id, mime: 'video/webm', size: 4, archived: true, deletionPending: true };
  const document = JSON.stringify({ items: [item] });
  sqlite.prepare('UPDATE gallery SET document = ?').run(document);
  await bucket.delete(key);
  const archive = await createBackup(data, dest);
  execFileSync('tar', ['-xzf', archive, '-C', root]);
  assert.deepEqual(await fs.readdir(join(root, 'media')), []);
  const restored = new DatabaseSync(join(root, 'site.sqlite'), { readOnly: true });
  try {
    assert.equal(restored.prepare('SELECT document FROM gallery').get().document, document);
  } finally {
    restored.close();
  }
});

test('a concurrent replacement never publishes an archive of mixed media generations', async (t) => {
  const { data, dest, media, bucket } = await setup(t);
  const read = fs.readdir;
  let scans = 0;
  t.mock.method(fs, 'readdir', async (dir, ...args) => {
    if (dir === media && ++scans === 2) await bucket.put(key, Buffer.from('next'));
    return read(dir, ...args);
  });
  const archive = await createBackup(data, dest);
  assert.ok(scans >= 4);
  assert.equal(
    execFileSync('tar', ['-xOzf', archive, 'media/' + filename], { encoding: 'utf8' }),
    'next',
  );
});

test('rotation retains seven successful backups and never touches unrelated files', async (t) => {
  const { data, dest, media, bucket } = await setup(t);
  await fs.mkdir(dest);
  await fs.writeFile(join(dest, 'molodost-other.tar.gz'), 'unrelated');
  const copies = [];
  for (let i = 0; i < 8; i++) copies.push(await createBackup(data, dest));
  await bucket.delete(key);
  await assert.rejects(createBackup(data, dest), /missing/i);
  await fs.symlink(join(data, 'site.sqlite'), join(media, filename));
  await assert.rejects(createBackup(data, dest), /media/i);
  const files = (await fs.readdir(dest)).map((name) => join(dest, name)).sort();
  assert.deepEqual(files, [join(dest, 'molodost-other.tar.gz'), ...copies.slice(1)].sort());
});

test('a full disk aborts before a new backup consumes the last GiB', async (t) => {
  const { data, dest } = await setup(t);
  t.mock.method(fs, 'statfs', async () => ({ bsize: 4096, bavail: 262144 }));
  await assert.rejects(createBackup(data, dest), /space/i);
  assert.deepEqual(await fs.readdir(dest), []);
});
