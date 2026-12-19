import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { mkdir, mkdtemp, open, realpath, rename, rm } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const sections = ['content', 'gallery', 'vacancies', 'promotions', 'products'];
const tableNames = [
  ...sections,
  'analytics_events',
  'team_audit',
  'team_memberships',
  'team_google_logins',
];
const types = {
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  mp4: 'video/mp4',
  webm: 'video/webm',
};

function check(ok, message) {
  if (!ok) throw new Error(message);
}

// Mirror sites/gallery.ts and sites/media.ts, including old previews and archived works.
export function requiredMedia(tables) {
  const files = new Map();
  function add(key, url, type, size) {
    const adminUrl = url.replace(/^\/api\//, '/api/admin/');
    const previous = files.get(key);
    check(!previous || previous.size === size, 'Conflicting media references');
    files.set(key, { key, url, adminUrl, type, ...(size === undefined ? {} : { size }) });
  }
  function scan(value) {
    if (value && typeof value === 'object') {
      for (const part of Object.values(value)) scan(part);
    } else if (typeof value === 'string') {
      const prefix = /^\/(?:media|api\/(vacancies|promotions|products)\/images)\//.exec(value);
      if (!prefix) return;
      const url = value.split(/[?#]/, 1)[0];
      const name = url.slice(prefix[0].length);
      const match = /^[a-f0-9-]{36}\.(jpg|png|webp|svg)$/.exec(name);
      check(match && !(prefix[1] && match[1] === 'svg'), 'Invalid media reference');
      add(prefix[1] ? prefix[1] + '/' + name : name, url, types[match[1]]);
    }
  }
  for (const table of sections) {
    for (const row of tables[table]) {
      const data = JSON.parse(row.document);
      const list = row.section === 'services' || row.section === 'blocks';
      check(
        data &&
          typeof data === 'object' &&
          Array.isArray(data) === list &&
          (table === 'content' || Array.isArray(data.items)),
        'Invalid document in ' + table,
      );
      if (table !== 'gallery') {
        scan(data);
        continue;
      }
      const validId = /^[a-f0-9-]{36}$/;
      const seen = new Set();
      for (const item of data.items) {
        const { id, mime, size, previewId } = item;
        const ext = Object.keys(types).find((k) => types[k] === mime && k !== 'svg');
        check(
          ext &&
            typeof id === 'string' &&
            validId.test(id) &&
            !seen.has(id) &&
            (!previewId || validId.test(previewId)) &&
            Number.isSafeInteger(size) &&
            size > 0,
          'Invalid gallery data',
        );
        seen.add(id);
        // A confirmed deletion can outlive either file. Keep its retry record in the snapshot.
        if (item.archived === true && item.deletionPending === true) continue;
        const url = '/api/gallery/files/' + id;
        add('gallery/' + id + '.' + ext, url, mime, size);
        if (item.thumbnail) {
          const suffix = previewId ? '-' + previewId : '';
          add('gallery/' + id + suffix + '-preview.jpg', url + '/preview', 'image/jpeg');
        }
      }
    }
  }
  return [...files.values()];
}

function importTables(sqlite, tables) {
  const counts = {};
  sqlite.exec('BEGIN IMMEDIATE');
  try {
    for (const name of tableNames) {
      counts[name] = 0;
      // Never copy Google sessions, challenges or one-time invitation links.
      if (name === 'team_google_logins') continue;
      const columns = sqlite
        .prepare('SELECT name, type FROM pragma_table_info(?) ORDER BY cid')
        .all(name);
      const insert = sqlite.prepare(
        'INSERT INTO ' + name + ' VALUES (' + columns.map(() => '?').join(',') + ')',
      );
      for (const row of tables[name]) {
        check(row && Object.keys(row).length === columns.length, 'Incomplete row in ' + name);
        const values = columns.map(({ name: field, type }) => {
          const value = row[field];
          check(
            Object.hasOwn(row, field) &&
              (value === null ||
                (type === 'INTEGER' ? Number.isSafeInteger(value) : typeof value === 'string')),
            'Invalid column in ' + name + '.' + field,
          );
          return value;
        });
        if (sections.includes(name)) check(row.section && row.revision > 0, 'Invalid revision');
        if (name === 'team_memberships') {
          if (row.subject === null && row.accepted_at === null && !row.active) continue;
          check(
            row.subject?.startsWith(row.provider + ':') &&
              row.accepted_at &&
              !row.token_hash &&
              !row.revoked_at &&
              row.auth_epoch > 0 &&
              row.auth_epoch < Number.MAX_SAFE_INTEGER,
            'Invalid membership',
          );
        }
        insert.run(...values);
        counts[name]++;
      }
    }
    sqlite.exec('UPDATE team_memberships SET auth_epoch = auth_epoch + 1');
    sqlite.exec('COMMIT');
  } catch (error) {
    sqlite.exec('ROLLBACK');
    throw error;
  }
  check(
    sqlite.prepare('PRAGMA integrity_check').get().integrity_check === 'ok',
    'SQLite check failed',
  );
  return counts;
}

async function copyMedia(root, media, tables, bucket) {
  const expected = new Map(requiredMedia(tables).map((entry) => [entry.key, entry]));
  check(expected.size === media.length, 'Missing or extra media');
  let bytes = 0;
  for (const { key, file, type, size, sha256 } of media) {
    const entry = expected.get(key);
    check(
      entry &&
        typeof type === 'string' &&
        entry.type === type.split(';')[0].trim().toLowerCase() &&
        Number.isSafeInteger(size) &&
        size > 0 &&
        size <= (entry.type.startsWith('video/') ? 50 : 12) * 1024 * 1024 &&
        (entry.size === undefined || entry.size === size) &&
        typeof sha256 === 'string' &&
        /^[a-f0-9]{64}$/.test(sha256),
      'Duplicate or invalid media entry',
    );
    expected.delete(key);

    check(
      typeof file === 'string' &&
        !file.includes('\\') &&
        file.split('/').every((part) => part && part !== '.' && part !== '..'),
      'Invalid file name',
    );
    const path = join(root, file);
    check((await realpath(path)) === path, 'Media symlinks are not allowed');
    const handle = await open(
      path,
      constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
    );
    try {
      const info = await handle.stat();
      check(
        info.isFile() && info.nlink === 1 && info.size === size,
        'Invalid media file or size mismatch',
      );
      // Hash exactly the stream handed to the bucket, without buffering large videos.
      const hash = createHash('sha256');
      let copied = 0;
      const body = handle.readableWebStream().pipeThrough(
        new TransformStream({
          transform(chunk, controller) {
            copied += chunk.byteLength;
            check(copied <= size, 'Media file grew during import');
            hash.update(chunk);
            controller.enqueue(chunk);
          },
        }),
      );
      await bucket.put(key, body, { httpMetadata: { contentType: entry.type } });
      check(copied === size && hash.digest('hex') === sha256, 'Media checksum mismatch');
      bytes += size;
    } finally {
      await handle.close();
    }
  }
  return bytes;
}

export async function importSnapshot(snapshot, destination) {
  const { openDatabase, openBucket } = await import('./storage.mjs');
  const handle = await open(
    snapshot,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  );
  let data;
  try {
    const info = await handle.stat();
    check(info.isFile() && info.size <= 64 * 1024 * 1024, 'Invalid snapshot');
    data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await handle.readFile()));
  } finally {
    await handle.close();
  }
  const { tables, media } = data;
  check(
    tables &&
      Object.keys(tables).length === tableNames.length &&
      tableNames.every((name) => Array.isArray(tables[name])) &&
      Array.isArray(media),
    'Incomplete snapshot',
  );
  const root = await realpath(dirname(resolve(snapshot)));
  const target = resolve(destination);
  const temp = await mkdtemp(join(dirname(target), '.molodost-import-'));
  try {
    const migrations = fileURLToPath(new URL('../../drizzle/', import.meta.url));
    const db = await openDatabase(join(temp, 'site.sqlite'), migrations);
    let counts;
    try {
      counts = importTables(db.sqlite, tables);
    } finally {
      await db.close();
    }
    const bucket = await openBucket(join(temp, 'media'));
    const bytes = await copyMedia(root, media, tables, bucket);
    // mkdir without recursive reserves a never-before-used name. Do not even
    // replace an empty directory supplied by the operator.
    await mkdir(target, { mode: 0o700 });
    await rename(temp, target);
    return { counts, files: media.length, bytes };
  } catch (error) {
    await rm(temp, { recursive: true, force: true });
    throw error;
  }
}

if (import.meta.main) {
  process.umask(0o077);
  try {
    check(
      process.argv.length === 4,
      'Usage: node ops/vps/import.mjs SNAPSHOT.json NEW_DATA_DIRECTORY',
    );
    console.log(JSON.stringify(await importSnapshot(process.argv[2], process.argv[3])));
  } catch (error) {
    // Parsing errors can contain the original data.
    console.error(error instanceof SyntaxError ? 'Invalid JSON in snapshot' : error.message);
    process.exitCode = 1;
  }
}
