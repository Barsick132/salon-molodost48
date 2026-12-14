import { blocksRoute, defaultBlocks, defaultSettings, settingsRoute } from './content';
import { HttpError, json, readJson } from './http';
import { type Bucket, serveMedia, upload } from './media';
import { defaultCategories, servicesRoute } from './services';
import { type Database, readSection, withSection } from './storage';

export interface Env {
  DB: Database;
  BUCKET: Bucket;
  ADMIN_EMAIL?: string;
}

function requireOwner(request: Request, env: Env) {
  // Sites supplies both headers after sign-in. Never trust a client profile or a query string.
  const id = request.headers.get('oai-authenticated-user-id');
  const email = request.headers.get('oai-authenticated-user-email')?.toLowerCase();
  if (!id || !email) throw new HttpError(401, 'unauthorized', 'Войдите через ChatGPT');
  if (email !== env.ADMIN_EMAIL?.trim().toLowerCase()) {
    throw new HttpError(403, 'forbidden', 'Доступ только для владельца сайта');
  }
  return { id, email, displayName: 'Администратор', role: 'admin', isActive: true };
}

const notFound = () => new HttpError(404, 'not_found', 'Страница не найдена');

async function route(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method;
  const read = method === 'GET' || method === 'HEAD';

  if (read && path === '/healthz') return json({ ok: true });
  if (read && path === '/readyz') {
    await env.DB.prepare('SELECT revision FROM content LIMIT 1').first();
    return json({ ok: true });
  }
  if (read && path.startsWith('/media/')) {
    return serveMedia(request, env.BUCKET, path.slice('/media/'.length));
  }

  const admin = path.startsWith('/api/admin/');
  if (admin) {
    const owner = requireOwner(request, env);
    if (!read && request.headers.get('origin') !== url.origin) {
      throw new HttpError(403, 'origin', 'Запрос с другого сайта запрещён');
    }
    if (method === 'GET' && path === '/api/admin/auth/me') return json(owner);
    if (method === 'POST' && path === '/api/admin/media') return upload(request, env.BUCKET);
    if (method === 'DELETE' && path.startsWith('/api/admin/media/')) {
      return serveMedia(request, env.BUCKET, path.slice('/api/admin/media/'.length));
    }
  } else if (method !== 'GET') {
    throw new HttpError(405, 'method_not_allowed', 'Метод не поддерживается');
  }

  const body = read ? undefined : await readJson(request);
  if (path === '/api/settings' || /^\/api\/admin\/site(?:\/|$)/.test(path)) {
    return json(await withSection(env.DB, 'settings', defaultSettings, !read,
      (settings) => settingsRoute(settings, url, method, body)));
  }
  if (path === '/api/blocks' || /^\/api\/admin\/blocks(?:\/|$)/.test(path)) {
    return json(await withSection(env.DB, 'blocks', defaultBlocks, !read,
      (blocks) => blocksRoute(blocks, url, method, body)));
  }
  if (/^\/api\/(?:admin\/)?services(?:\/|$)/.test(path)) {
    const enabled = admin || (await readSection(env.DB, 'settings', defaultSettings)).data.pages.servicesEnabled;
    return json(await withSection(env.DB, 'services', defaultCategories, !read,
      (categories) => servicesRoute(categories, url, method, body, enabled)));
  }
  throw notFound();
}

export async function handleApi(request: Request, env: Env) {
  try {
    return await route(request, env);
  } catch (err) {
    if (err instanceof HttpError) {
      return json({ error: { code: err.code, message: err.message } }, err.status);
    }
    if (err instanceof Error && err.name === 'ZodError') {
      return json({ error: { code: 'invalid', message: 'Проверьте заполнение полей' } }, 400);
    }
    return json({ error: { code: 'internal', message: 'Не удалось выполнить запрос' } }, 500);
  }
}
