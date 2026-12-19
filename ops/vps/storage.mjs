import { createHash, randomUUID } from 'node:crypto';
import { constants, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { mkdir, open, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';

const pathOf = (path) => (path instanceof URL ? fileURLToPath(path) : path);

// No awaits while a transaction is open. Other requests share this connection.
function transaction(sqlite, operation) {
  const nested = sqlite.isTransaction;
  sqlite.exec(nested ? 'SAVEPOINT d1_batch' : 'BEGIN IMMEDIATE');
  try {
    const result = operation();
    sqlite.exec(nested ? 'RELEASE d1_batch' : 'COMMIT');
    return result;
  } catch (error) {
    if (sqlite.isTransaction) {
      sqlite.exec(nested ? 'ROLLBACK TO d1_batch; RELEASE d1_batch' : 'ROLLBACK');
    }
    throw error;
  }
}

function migrate(sqlite, directory) {
  const files = readdirSync(directory)
    .filter((name) => name.endsWith('.sql'))
    .sort();
  if (!files.length) throw new Error('No SQL migrations found');
  sqlite.exec(
    'CREATE TABLE IF NOT EXISTS vps_migrations (name TEXT PRIMARY KEY, sha256 TEXT NOT NULL)',
  );
  const applied = sqlite.prepare('SELECT * FROM vps_migrations ORDER BY name').all();
  const record = sqlite.prepare('INSERT INTO vps_migrations VALUES (?, ?)');
  for (const [index, name] of files.entries()) {
    const sql = readFileSync(join(directory, name), 'utf8');
    const digest = createHash('sha256').update(sql).digest('hex');
    const previous = applied[index];
    if (previous) {
      if (name !== previous.name || digest !== previous.sha256) {
        throw new Error('Previously applied migration changed: ' + previous.name);
      }
    } else {
      sqlite.exec(sql);
      record.run(name, digest);
    }
  }
  if (applied.length > files.length) throw new Error('Database is newer than this release');
}

// Implements the D1 subset used in apps/web/sites/storage.ts.
export function openDatabase(path, migrationsDir) {
  const filename = pathOf(path);
  if (filename !== ':memory:') mkdirSync(dirname(filename), { recursive: true, mode: 0o700 });
  const sqlite = new DatabaseSync(filename);
  try {
    sqlite.exec('PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON');
    transaction(sqlite, () => migrate(sqlite, pathOf(migrationsDir)));
  } catch (error) {
    sqlite.close();
    throw error;
  }

  // Only statements from this connection may execute in its synchronous batch.
  const execute = Symbol('execute');
  function statement(query, values = []) {
    const run = () => ({ meta: query.run(...values) });
    const all = () => ({ results: query.all(...values) });
    return {
      bind: (...args) => statement(query, args),
      first: async () => query.get(...values) ?? null,
      all: async () => all(),
      run: async () => run(),
      [execute]: () => (query.columns().length ? all() : run()),
    };
  }
  const DB = {
    prepare: (sql) => statement(sqlite.prepare(sql)),
    batch: async (statements) => transaction(sqlite, () => statements.map((s) => s[execute]())),
  };
  return { DB, sqlite, close: () => sqlite.close() };
}

export async function openBucket(directory) {
  const root = pathOf(directory);
  await mkdir(root, { recursive: true, mode: 0o700 });
  // Keep all keys in one private directory. The Worker authorizes access and
  // derives Content-Type from the validated extension or gallery document.
  function filename(key) {
    if (typeof key !== 'string' || !/^(?:[a-z]+\/)?[a-zA-Z0-9_-][a-zA-Z0-9._-]{0,180}$/.test(key)) {
      throw new Error('Invalid media key');
    }
    return join(root, encodeURIComponent(key));
  }

  return {
    async put(key, body) {
      const target = filename(key);
      const temporary = join(root, '.' + randomUUID());
      try {
        const data = body instanceof ArrayBuffer ? new Uint8Array(body) : body;
        await writeFile(temporary, data, { flag: 'wx', mode: 0o600, flush: true });
        await rename(temporary, target);
      } catch (error) {
        await rm(temporary, { force: true });
        throw error;
      }
    },
    async get(key, { range } = {}) {
      let file;
      try {
        file = await open(filename(key), constants.O_RDONLY | constants.O_NOFOLLOW);
      } catch (error) {
        if (error.code === 'ENOENT') return null;
        throw error;
      }
      try {
        // Always use the same inode for headers and bytes, even during replacement.
        const info = await file.stat({ bigint: true });
        if (!info.isFile()) throw new Error('Invalid media file');
        const options = range ? { start: range.offset, end: range.offset + range.length - 1 } : {};
        const stream = file.createReadStream(options);
        return {
          size: Number(info.size),
          httpEtag: '"' + [info.ino, info.size, info.mtimeNs].join('-') + '"',
          body: Readable.toWeb(stream, { strategy: { highWaterMark: 1 } }),
        };
      } catch (error) {
        await file.close();
        throw error;
      }
    },
    delete: async (key) => rm(filename(key), { force: true }),
  };
}
