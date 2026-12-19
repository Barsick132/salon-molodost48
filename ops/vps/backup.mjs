import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import { join } from 'node:path';
import { backup, DatabaseSync } from 'node:sqlite';
import { isDeepStrictEqual } from 'node:util';
import { requiredMedia } from './import.mjs';

const reserve = 1024 ** 3;
const ownedArchive = /^molodost-\d{8}T\d{9}Z-[a-f0-9]{32}\.tar\.gz$/;

async function requireSpace(directory, bytes) {
  const { bavail, bsize } = await fs.statfs(directory);
  if (bavail * bsize < reserve + bytes) throw new Error('Insufficient space for a safe backup');
}

async function inventory(media) {
  const files = new Map();
  for (const name of await fs.readdir(media)) {
    if (name.startsWith('.')) continue; // openBucket only publishes after an atomic rename.
    const stat = await fs.lstat(join(media, name), { bigint: true }).catch((error) => {
      if (error.code !== 'ENOENT') throw error;
    });
    if (!stat) continue; // A rejected upload can disappear before stat.
    if (!stat.isFile() || stat.nlink !== 1n) throw new Error('Unexpected media entry');
    const { ino, size, mtimeNs, ctimeNs } = stat;
    files.set(name, { ino, size: Number(size), mtimeNs, ctimeNs });
  }
  return files;
}

async function snapshot(source, target, files) {
  const sqlite = new DatabaseSync(join(source, 'site.sqlite'), { readOnly: true });
  const copy = join(target, 'site.sqlite');
  try {
    // Pin one WAL snapshot so analytics writes cannot restart the backup.
    sqlite.exec('PRAGMA busy_timeout = 5000; BEGIN');
    const pages = sqlite.prepare('PRAGMA page_count').get().page_count;
    const size = pages * sqlite.prepare('PRAGMA page_size').get().page_size;
    const mediaBytes = [...files.values()].reduce((sum, file) => sum + file.size + 4096, 0);
    // Allow for both the SQLite copy and an incompressible tar stream.
    const archiveBudget = (size + mediaBytes) * 1.02 + 1024 * 1024;
    await requireSpace(target, size + archiveBudget);
    await backup(sqlite, copy);
    await requireSpace(target, archiveBudget);
  } finally {
    sqlite.close();
  }
  const restored = new DatabaseSync(copy, { readOnly: true });
  try {
    if (restored.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok') {
      throw new Error('SQLite backup integrity check failed');
    }
    const tables = {};
    for (const table of ['content', 'gallery', 'products', 'promotions', 'vacancies']) {
      tables[table] = restored.prepare('SELECT section, document FROM ' + table).all();
    }
    return requiredMedia(tables);
  } finally {
    restored.close();
  }
}

async function pack(data, stage, archive, files) {
  const handle = await fs.open(archive, 'wx', 0o600);
  try {
    // Only pack the exact files we inventoried, never live SQLite WAL files.
    const status = spawnSync(
      '/usr/bin/tar',
      [
        '-czf',
        '-',
        '--no-recursion',
        '-C',
        stage,
        'site.sqlite',
        '-C',
        data,
        'media',
        ...[...files.keys()].map((name) => 'media/' + name),
      ],
      {
        stdio: ['ignore', handle.fd, 'pipe'],
        env: { PATH: '/usr/bin:/bin', COPYFILE_DISABLE: '1' },
      },
    );
    if (status.error) throw status.error;
    await handle.sync();
    return status.status === 0;
  } finally {
    await handle.close();
  }
}

async function rotate(directory) {
  const archives = [];
  for (const name of await fs.readdir(directory)) {
    if (!ownedArchive.test(name)) continue;
    const file = await fs.lstat(join(directory, name));
    if (
      file.isFile() &&
      file.uid === process.getuid() &&
      file.nlink === 1 &&
      (file.mode & 0o777) === 0o600
    ) {
      archives.push(name);
    }
  }
  for (const name of archives.sort().slice(0, -7)) await fs.unlink(join(directory, name));
}

export async function createBackup(source, destination) {
  const data = await fs.realpath(source);
  const media = join(data, 'media');
  if (
    !(await fs.lstat(media)).isDirectory() ||
    !(await fs.lstat(join(data, 'site.sqlite'))).isFile()
  ) {
    throw new Error('Invalid data directory');
  }
  await fs.mkdir(destination, { recursive: true, mode: 0o700 });
  const directory = await fs.realpath(destination);
  if (directory === data || directory.startsWith(data + '/'))
    throw new Error('Use a separate backup directory');
  for (let attempt = 0; attempt < 3; attempt++) {
    const stage = await fs.mkdtemp(join(directory, '.molodost-'));
    try {
      const before = await inventory(media);
      const expected = await snapshot(data, stage, before);
      const archive = join(stage, 'pending.tar.gz');
      const packed = await pack(data, stage, archive, before);
      // Images are immutable. Retry the entire snapshot if the set of published
      // files or any inode changed between the first scan and the end of tar.
      if (!isDeepStrictEqual(before, await inventory(media))) continue;
      if (!packed) throw new Error('Could not create tar archive');
      for (const { key, size } of expected) {
        const file = before.get(encodeURIComponent(key));
        if (!file?.size || (size !== undefined && size !== file.size)) {
          throw new Error('Missing or incomplete media referenced by the backup');
        }
      }
      await requireSpace(directory, 0);
      const stamp = new Date().toISOString().replace(/[-:.]/g, '');
      const final = join(
        directory,
        'molodost-' + stamp + '-' + randomUUID().replaceAll('-', '') + '.tar.gz',
      );
      await fs.rename(archive, final);
      await rotate(directory);
      return final;
    } finally {
      await fs.rm(stage, { recursive: true, force: true });
    }
  }
  throw new Error('Media changed repeatedly, backup not published');
}

if (import.meta.main) {
  process.umask(0o077);
  try {
    if (process.argv.length !== 4)
      throw new Error('Usage: node ops/vps/backup.mjs DATA BACKUP_DIR');
    console.log(await createBackup(process.argv[2], process.argv[3]));
  } catch (error) {
    console.error(error instanceof SyntaxError ? 'Invalid document in database' : error.message);
    process.exitCode = 1;
  }
}
