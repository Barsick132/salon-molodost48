import type { TeamMember } from '@molodost/shared';
import type { Env } from './app';
import { HttpError } from './http';
import type { Database } from './storage';

const documents = ['content', 'gallery', 'products', 'promotions', 'vacancies'] as const;
const logs = {
  analytics_events:
    'id,recorded_at,day,hour,visitor,session,page,action,area,target,source,device,target_id',
  team_audit: 'id,actor,description,created_at',
} as const;
type Limits = Record<keyof typeof logs, number>;

// Keep the content revisions and both high-water marks in one D1 transaction.
// Live inserts cannot extend the download. Do not query credentials or invitations.
async function snapshot(db: Database) {
  const results = await db.batch([
    db.prepare(`SELECT
      coalesce((SELECT max(rowid) FROM analytics_events),0) AS analytics_events,
      coalesce((SELECT max(rowid) FROM team_audit),0) AS team_audit`),
    ...documents.map((table) =>
      db.prepare(`SELECT section,document,revision,updated_at FROM ${table} ORDER BY rowid`),
    ),
  ]);
  const limits = (results[0] as { results: Limits[] }).results[0]!;
  const pages = (results.slice(1) as { results: unknown[] }[]).map((page) => page.results);
  return { limits, pages };
}

// Stream a single JSON object without buffering the full analytics history.
async function* chunks(db: Database, { limits, pages }: Awaited<ReturnType<typeof snapshot>>) {
  yield '{"tables":{"team_memberships":[],"team_google_logins":[]';
  for (const [index, name] of documents.entries()) {
    yield `,"${name}":${JSON.stringify(pages[index])}`;
  }
  for (const name of Object.keys(logs) as (keyof typeof logs)[]) {
    yield `,"${name}":[`;
    let cursor = 0;
    while (cursor < limits[name]) {
      const { results } = await db
        .prepare(
          `SELECT rowid AS cursor,${logs[name]} FROM ${name}
          WHERE rowid > ? AND rowid <= ? ORDER BY rowid LIMIT 1000`,
        )
        .bind(cursor, limits[name])
        .all<{ cursor: number }>();
      if (!results.length) throw new Error('History changed during export');
      const rows = results.map(({ cursor: _, ...row }) => row);
      yield (cursor ? ',' : '') + JSON.stringify(rows).slice(1, -1);
      cursor = results[results.length - 1]!.cursor;
    }
    yield ']';
  }
  yield '}}';
}

function attachment(filename: string, type: string) {
  return {
    'Content-Disposition': `attachment; filename="${filename}"`,
    'Content-Type': type,
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; sandbox",
    'Cross-Origin-Resource-Policy': 'same-origin',
  };
}

const id = '[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}';
const allowedKeys = [
  new RegExp('^' + id + '[.](jpg|png|webp|svg)$'),
  new RegExp('^(products|vacancies|promotions)/' + id + '[.](jpg|png|webp)$'),
  new RegExp('^gallery/' + id + '[.](jpg|png|webp|mp4|webm)$'),
  new RegExp('^gallery/' + id + '(-' + id + ')?-preview[.]jpg$'),
];
const types: Record<string, string> = {
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  mp4: 'video/mp4',
  webm: 'video/webm',
};

export async function backup(request: Request, env: Env, user: TeamMember) {
  if (user.role !== 'owner' || !user.isActive)
    throw new HttpError(403, 'forbidden', 'Доступ только для владельца сайта.');
  if (request.method !== 'GET') throw new HttpError(405, 'method_not_allowed', 'Только чтение.');
  const url = new URL(request.url);
  if (url.pathname.endsWith('/media')) {
    const keys = url.searchParams.getAll('key');
    const key = keys[0];
    if (!key || keys.length !== 1 || !allowedKeys.some((pattern) => pattern.test(key)))
      throw new HttpError(400, 'invalid_key', 'Некорректный ключ файла.');
    const file = await env.BUCKET.get(key);
    if (!file) throw new HttpError(404, 'not_found', 'Файл не найден.');
    const name = key.slice(key.lastIndexOf('/') + 1);
    return new Response(file.body, {
      headers: {
        ...attachment(name, types[name.slice(name.lastIndexOf('.') + 1)]!),
        'Content-Length': String(file.size),
      },
    });
  }

  const parts = chunks(env.DB, await snapshot(env.DB));
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      const part = await parts.next();
      if (part.done) controller.close();
      else controller.enqueue(encoder.encode(part.value));
    },
    async cancel() {
      await parts.return();
    },
  });
  return new Response(body, { headers: attachment('molodost-backup.json', 'application/json') });
}
