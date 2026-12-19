import { createRequire } from 'node:module';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GalleryOptions, WorkDetails } from '@molodost/shared';
import { handleApi, type Env } from '../../../sites/app';
import contentSql from '../../../../../drizzle/0000_content.sql?raw';
import teamSql from '../../../../../drizzle/0006_team.sql?raw';
import gallerySql from '../../../../../drizzle/0001_gallery.sql?raw';
import vacanciesSql from '../../../../../drizzle/0002_vacancies.sql?raw';
import promotionsSql from '../../../../../drizzle/0003_promotions.sql?raw';
import productsSql from '../../../../../drizzle/0007_products.sql?raw';

const origin = 'https://salon.example';
const owner = {
  'oai-authenticated-user-id': 'owner',
  'oai-authenticated-user-email': 'owner@example.org',
};
const jpeg = new Uint8Array([255, 216, 255, 42]);
// Vite 5 predates the built-in sqlite module available on the CI Node 24 runtime.
const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite');
const databases: { close(): void }[] = [];
afterEach(() => {
  for (const db of databases.splice(0)) db.close();
});

function fixture(loseAcknowledgement = false) {
  const db = new DatabaseSync(':memory:');
  databases.push(db);
  db.exec(contentSql + gallerySql + vacanciesSql + promotionsSql + productsSql + teamSql);
  const files = new Map<string, ArrayBuffer>();
  const queries: string[] = [];
  const env: Env = {
    ADMIN_EMAIL: owner['oai-authenticated-user-email'],
    DB: {
      batch: vi.fn(),
      prepare(sql) {
        queries.push(sql);
        const stmt = db.prepare(sql);
        let args: (string | number)[] = [];
        return {
          bind(...values) {
            args = values;
            return this;
          },
          async first<T>() {
            return (stmt.get(...args) as T | undefined) ?? null;
          },
          async all<T>() {
            return { results: stmt.all(...args) as T[] };
          },
          async run() {
            const changes = Number(stmt.run(...args).changes);
            if (loseAcknowledgement) throw new Error('Connection lost after commit');
            return { meta: { changes } };
          },
        };
      },
    },
    BUCKET: {
      async put(key, body) {
        files.set(key, await new Response(body).arrayBuffer());
      },
      async get(key, { range } = {}) {
        const file = files.get(key);
        if (!file) return null;
        const part = range ? file.slice(range.offset, range.offset + range.length) : file;
        return { body: new Response(part).body!, size: file.byteLength, httpEtag: '"photo"' };
      },
      async delete(key) {
        files.delete(key);
      },
    },
  };
  const request = (path: string, init?: RequestInit) => {
    const req = new Request(origin + '/api/' + path, init);
    req.headers.set('origin', origin);
    return handleApi(req, env);
  };
  const id = crypto.randomUUID();
  function seed(archived?: boolean, thumbnail = false) {
    const item = {
      ...WorkDetails.parse({}),
      id,
      thumbnail,
      archived,
      mime: 'image/jpeg',
      size: jpeg.length,
      createdAt: '2026-01-01',
      publishedAt: null,
    };
    const document = { options: GalleryOptions.parse({ enabled: true }), items: [item] };
    db.prepare(
      "INSERT OR REPLACE INTO gallery (section, document, revision) VALUES ('gallery', ?, 1)",
    ).run(JSON.stringify(document));
    files.set('gallery/' + id + '.jpg', jpeg.buffer);
  }
  return { files, queries, request, seed, id, env };
}

describe('gallery files', () => {
  it('keeps a retryable deletion after partial storage failure and rejects restoration', async () => {
    const { files, request, seed, id, env } = fixture();
    seed(true, true);
    const original = 'gallery/' + id + '.jpg';
    files.set('gallery/' + id + '-preview.jpg', jpeg.buffer);
    const path = 'admin/gallery/items/' + id;
    const remove = (revision: number) =>
      request(path + '/permanent', {
        method: 'DELETE',
        headers: { ...owner, 'If-Match': String(revision) },
      });
    const del = env.BUCKET.delete;
    env.BUCKET.delete = async (key) => {
      if (key === original) throw new Error('Storage unavailable');
      return del(key);
    };
    expect((await remove(1)).status).toBe(503);
    expect([...files.keys()]).toEqual([original]);
    const pending = await (await request('admin/gallery', { headers: owner })).json();
    expect(pending.items[0]).toMatchObject({ id, archived: true, deletionPending: true });
    expect((await request('admin/gallery/files/' + id, { headers: owner })).status).toBe(404);
    const restore = await request(path, {
      method: 'PATCH',
      headers: {
        ...owner,
        'Content-Type': 'application/json',
        'If-Match': String(pending.revision),
      },
      body: JSON.stringify({ archived: false }),
    });
    expect(restore.status).toBe(409);
    env.BUCKET.delete = del;
    expect((await remove(1)).status).toBe(409);
    const result = await remove(pending.revision);
    expect(result.status).toBe(200);
    expect((await result.json()).items).toEqual([]);
    expect(files.size).toBe(0);
  });

  it('does not unlink a restored photo or let a late preview survive deletion', async () => {
    const { files, request, seed, id, env } = fixture();
    seed(true);
    const path = 'admin/gallery/items/' + id;
    const headers = { ...owner, 'If-Match': '1', 'Content-Type': 'application/json' };
    const remove = () => request(path + '/permanent', { method: 'DELETE', headers });
    const restore = await request(path, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ archived: false }),
    });
    expect(restore.status).toBe(200);
    expect((await remove()).status).toBe(409);
    expect(files.size).toBe(1);

    seed(true);
    const put = env.BUCKET.put;
    let deleted: Response | undefined;
    env.BUCKET.put = async (...args) => {
      await put(...args);
      deleted = await remove();
    };
    const late = await request('admin/gallery/files/' + id + '/preview', {
      method: 'POST',
      headers: { ...owner, 'Content-Type': 'image/jpeg' },
      body: jpeg,
    });
    expect(deleted?.status).toBe(200);
    expect(late.status).toBe(404);
    expect(files.size).toBe(0);
  });

  it('projects one item for legacy files and checks visibility on every request', async () => {
    const { files, request, seed, id, queries } = fixture();
    const path = 'gallery/files/' + id;
    seed(undefined, true);
    files.set('gallery/' + id + '-preview.jpg', jpeg.buffer);
    expect((await request(path + '/preview')).status).toBe(200);
    expect((await request(path, { method: 'HEAD' })).status).toBe(200);
    expect((await request(path, { headers: { Range: 'bytes=0-1' } })).status).toBe(206);
    expect((await request(path, { headers: { 'If-None-Match': '"photo"' } })).status).toBe(304);
    seed(true, true);
    expect((await request(path + '/preview')).status).toBe(404);
    expect((await request(path)).status).toBe(404);
    expect((await request('admin/' + path + '/preview', { headers: owner })).status).toBe(200);
    expect(queries).toHaveLength(7);
    for (const query of queries) expect(query).toContain('json_each');
  });

  it('a competing preview cannot remove or overwrite the winning image', async () => {
    const { files, request, seed, id, env } = fixture();
    seed(false);
    const path = 'gallery/files/' + id + '/preview';
    const put = env.BUCKET.put;
    let release!: () => void;
    let writes = 0;
    const bothStored = new Promise<void>((resolve) => {
      release = resolve;
    });
    env.BUCKET.put = async (...args) => {
      await put(...args);
      if (++writes === 2) release();
      await bothStored;
    };
    const save = (body: Uint8Array) =>
      request('admin/' + path, {
        method: 'POST',
        headers: { ...owner, 'Content-Type': 'image/jpeg' },
        body,
      });
    const attempts = [jpeg, new Uint8Array([255, 216, 255, 12])];
    const responses = await Promise.all(attempts.map(save));
    expect(responses.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(files.size).toBe(2);
    const response = await request(path);
    expect(response.status).toBe(200);
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(
      attempts[responses.findIndex((r) => r.ok)],
    );
    expect((await save(jpeg)).status).toBe(409);
    expect((await request(path)).status).toBe(200);
  });

  it('preserves the published preview when the database acknowledgement is lost', async () => {
    const { request, seed, id } = fixture(true);
    seed(false);
    const path = 'gallery/files/' + id + '/preview';
    const response = await request('admin/' + path, {
      method: 'POST',
      headers: { ...owner, 'Content-Type': 'image/jpeg' },
      body: jpeg,
    });
    expect(response.status).toBe(500);
    expect((await request(path)).status).toBe(200);
    expect((await (await request('gallery')).json()).items[0]).not.toHaveProperty('previewId');
  });
});

describe.each(['vacancies', 'promotions', 'products'])('%s photo save', (section) => {
  it('keeps committed files and removes only the failed attempt on a stale save', async () => {
    const { files, request } = fixture();
    const save = (revision: number, id = '', title = 'Молодость') => {
      const body = new FormData();
      const price = section === 'products' ? 1500 : undefined;
      body.append('details', JSON.stringify({ title, description: 'Описание', price }));
      body.append('file', new Blob([jpeg], { type: 'image/jpeg' }), 'photo.jpg');
      return request('admin/' + section + (id ? '/' + id : ''), {
        method: id ? 'PUT' : 'POST',
        headers: { ...owner, 'If-Match': String(revision) },
        body,
      });
    };
    expect((await save(0, '', '')).status).toBe(400);
    expect(files.size).toBe(0);
    const result = await save(0);
    expect(result.status).toBe(200);
    const {
      items: [item],
    } = await result.json();
    expect(item.imageUrl).toMatch(new RegExp('^/api/' + section + '/images/'));
    const key = [...files.keys()][0];
    expect((await save(0, item.id)).status).toBe(409);
    expect([...files.keys()]).toEqual([key]);
    const path = item.imageUrl.slice('/api/'.length);
    expect((await request(path)).status).toBe(404);
    expect((await request('admin/' + path, { headers: owner })).status).toBe(200);
    const next = await save(1, item.id);
    expect(next.status).toBe(200);
    expect((await next.json()).items[0].imageUrl).not.toBe(item.imageUrl);
  });
});
