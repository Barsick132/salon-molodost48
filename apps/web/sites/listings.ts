import type { Env } from './app';
import { HttpError, json, readJson } from './http';
import { serveMedia, upload } from './media';
import { type Database, readSection, withSection } from './storage';

interface Schema<T> {
  parse(value: unknown): T;
}

interface ListingConfig<T> {
  section: 'vacancies' | 'promotions';
  limit: number;
  options: Schema<{ enabled: boolean; title: string; description: string }>;
  details: Schema<T>;
  order: Schema<{ ids: string[] }>;
  image: { safeParse(url: string): { success: boolean } };
  menu: (db: Database, imageUrl: string) => Promise<{ title: string } | null>;
  visible: (items: (T & { id: string })[]) => (T & { id: string })[];
}

function reorder<T extends { id: string }>(data: T[], ids: string[]) {
  const items = new Map(data.map((item) => [item.id, item]));
  if (
    ids.length !== items.size ||
    new Set(ids).size !== ids.length ||
    ids.some((id) => !items.has(id))
  )
    throw new HttpError(400, 'invalid_order', 'Укажите каждую запись ровно один раз');
  return ids.map((id) => items.get(id)!);
}

// Both modules use one ordered list with its own revision and protected image namespace.
export function listingRoutes<T extends { imageUrl: string }>(config: ListingConfig<T>) {
  const { section } = config;
  const missing = () =>
    new HttpError(
      404,
      'not_found',
      section === 'vacancies' ? 'Вакансия не найдена' : 'Акция не найдена',
    );
  const empty = () => ({
    options: config.options.parse({}),
    items: [] as (T & { id: string })[],
  });
  const imageName = (url: string) => url.slice(url.lastIndexOf('/') + 1);

  // The home page, link previews and public API all use the same selection.
  async function publicList(db: Database) {
    const { data } = await readSection(db, section, empty);
    if (!data.options.enabled) return null;
    const items = config.visible(data.items);
    return items.length ? { options: data.options, items } : null;
  }

  async function route(request: Request, env: Env, admin: boolean) {
    const base = (admin ? '/api/admin/' : '/api/') + section;
    const path = new URL(request.url).pathname.slice(base.length);
    const { method } = request;
    if (!path && method === 'GET') {
      if (admin) {
        const { data, revision } = await readSection(env.DB, section, empty);
        return json({ ...data, revision });
      }
      const list = await publicList(env.DB);
      if (!list) throw missing();
      return json(list);
    }
    if (path.startsWith('/images/') && (method === 'GET' || method === 'HEAD')) {
      const url = '/api/' + section + path;
      if (!config.image.safeParse(url).success || (!admin && !(await config.menu(env.DB, url))))
        throw missing();
      return serveMedia(request, env.BUCKET, imageName(url), section);
    }
    if (!admin) throw missing();
    if (path === '/images' && method === 'POST') return upload(request, env.BUCKET, section);

    const create = !path && method === 'POST';
    const id = method === 'PUT' && path.match(/^\/([\da-f-]{36})$/)?.[1];
    const configure = method === 'PUT' && path === '/options';
    const order = method === 'PUT' && path === '/order';
    if (!create && !id && !configure && !order) throw missing();
    const body = await readJson(request);
    const details = create || id ? config.details.parse(body) : null;
    // A valid UUID alone must not be enough to save a broken image link.
    if (details?.imageUrl) {
      const file = await env.BUCKET.get(section + '/' + imageName(details.imageUrl), {
        range: { offset: 0, length: 1 },
      });
      if (!file) throw new HttpError(400, 'invalid_image', 'Загрузите фотографию заново');
      await file.body.cancel();
    }

    const result = await withSection(env.DB, section, empty, true, (data, revision) => {
      if (request.headers.get('if-match') !== String(revision))
        throw new HttpError(
          409,
          'conflict',
          'Раздел изменился в другой вкладке. Обновите страницу.',
        );
      if (configure) data.options = config.options.parse(body);
      else if (order) data.items = reorder(data.items, config.order.parse(body).ids);
      else if (details && id) {
        const item = data.items.find((item) => item.id === id);
        if (!item) throw missing();
        Object.assign(item, details);
      } else if (details && create) {
        if (data.items.length >= config.limit)
          throw new HttpError(
            400,
            'full',
            `В разделе уже ${config.limit} записей вместе с архивом. Измените одну из существующих.`,
          );
        data.items.unshift({ ...details, id: crypto.randomUUID() });
      }
      // Leave headroom for row metadata even with multi-byte characters and JSON escaping.
      if (new TextEncoder().encode(JSON.stringify(data)).length > 1_800_000)
        throw new HttpError(413, 'too_large', 'Сократите текст, чтобы сохранить изменения.');
      return { ...data, revision: revision + 1 };
    });
    return json(result);
  }

  return { route, publicList };
}
