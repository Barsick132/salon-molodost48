import {
  MAX_VACANCIES,
  VACANCY_IMAGE_PREFIX,
  VacancyDetails,
  VacancyImageUrl,
  VacancyOptions,
  VacancyOrder,
  type Vacancies,
} from '@molodost/shared';
import type { Env } from './app';
import { HttpError, json, readJson } from './http';
import { serveMedia, upload } from './media';
import { type Database, readSection, withSection } from './storage';

const missing = () => new HttpError(404, 'not_found', 'Вакансия не найдена');
const emptyVacancies = (): Vacancies => ({ options: VacancyOptions.parse({}), items: [] });
const imageName = (url: string) => url.slice(VACANCY_IMAGE_PREFIX.length);

async function readVacancies(db: Database) {
  return readSection(db, 'vacancies', emptyVacancies);
}

function visible(data: Vacancies) {
  return data.options.enabled ? data.items.filter((item) => !item.archived) : [];
}

// Link previews must follow the same visibility rules as the public page.
export async function vacancyForShare(db: Database, id: string) {
  const { data } = await readVacancies(db);
  return visible(data).find((item) => item.id === id);
}

// Avoid loading full job descriptions into the Worker for navigation and image requests.
export async function vacancyMenu(db: Database, imageUrl = '') {
  const row = await db
    .prepare(
      `SELECT json_extract(document, '$.options.title') AS title FROM vacancies
       WHERE section = 'vacancies' AND json_extract(document, '$.options.enabled') = 1
         AND EXISTS (
           SELECT 1 FROM json_each(document, '$.items') AS item
           WHERE json_extract(item.value, '$.archived') = 0
             AND (? = '' OR json_extract(item.value, '$.imageUrl') = ?)
         )`,
    )
    .bind(imageUrl, imageUrl)
    .first<{ title: string }>();
  return row ?? null;
}

function reorder(data: Vacancies, body: unknown) {
  const { ids } = VacancyOrder.parse(body);
  const items = new Map(data.items.map((item) => [item.id, item]));
  if (
    ids.length !== items.size ||
    new Set(ids).size !== ids.length ||
    ids.some((id) => !items.has(id))
  )
    throw new HttpError(400, 'invalid_order', 'Проверьте порядок вакансий');
  data.items = ids.map((id) => items.get(id)!);
}

export async function vacanciesRoute(request: Request, env: Env, admin: boolean) {
  const base = admin ? '/api/admin/vacancies' : '/api/vacancies';
  const path = new URL(request.url).pathname.slice(base.length);
  const { method } = request;
  if (!path && method === 'GET') {
    const { data, revision } = await readVacancies(env.DB);
    if (admin) return json({ ...data, revision });
    const items = visible(data);
    if (!items.length) throw missing();
    return json({ options: data.options, items });
  }
  if (path.startsWith('/images/') && (method === 'GET' || method === 'HEAD')) {
    const url = '/api/vacancies' + path;
    if (!VacancyImageUrl.safeParse(url).success || (!admin && !(await vacancyMenu(env.DB, url))))
      throw missing();
    return serveMedia(request, env.BUCKET, imageName(url), 'vacancies');
  }
  if (!admin) throw missing();
  if (path === '/images' && method === 'POST') return upload(request, env.BUCKET, 'vacancies');

  const create = !path && method === 'POST';
  const id = method === 'PUT' && path.match(/^\/([\da-f-]{36})$/)?.[1];
  const configure = method === 'PUT' && path === '/options';
  const order = method === 'PUT' && path === '/order';
  if (!create && !id && !configure && !order) throw missing();
  const body = await readJson(request);
  const details = create || id ? VacancyDetails.parse(body) : null;
  // A valid UUID alone must not be enough to save a broken image link.
  if (details?.imageUrl) {
    const file = await env.BUCKET.get('vacancies/' + imageName(details.imageUrl), {
      range: { offset: 0, length: 1 },
    });
    if (!file) throw new HttpError(400, 'invalid_image', 'Загрузите фотографию заново');
    await file.body.cancel();
  }

  const result = await withSection(env.DB, 'vacancies', emptyVacancies, true, (data, revision) => {
    if (request.headers.get('if-match') !== String(revision))
      throw new HttpError(
        409,
        'conflict',
        'Вакансии изменились в другой вкладке. Обновите страницу.',
      );
    if (configure) data.options = VacancyOptions.parse(body);
    else if (order) reorder(data, body);
    else if (details && id) {
      const item = data.items.find((item) => item.id === id);
      if (!item) throw missing();
      Object.assign(item, details);
    } else if (details && create) {
      if (data.items.length >= MAX_VACANCIES)
        throw new HttpError(
          400,
          'full',
          'Достигнут лимит вакансий вместе с архивом. Измените одну из существующих.',
        );
      data.items.unshift({ ...details, id: crypto.randomUUID() });
    }
    // Leave headroom for the row's metadata, even with multi-byte characters and JSON escaping.
    if (new TextEncoder().encode(JSON.stringify(data)).length > 1_800_000)
      throw new HttpError(413, 'too_large', 'Сократите текст вакансий, чтобы сохранить изменения.');
    return { ...data, revision: revision + 1 };
  });
  return json(result);
}
