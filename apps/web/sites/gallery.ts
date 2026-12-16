import {
  galleryFormats,
  GalleryOptions,
  WorkDetails,
  MAX_GALLERY_ITEMS,
  PHOTO_MB,
  VIDEO_MB,
  type Gallery,
  type Work,
  type GalleryMime,
} from '@molodost/shared';
import { activeWorks, emptyGallery } from '../src/utils/gallery';
import { matchesFormat } from './media';
import { json, HttpError, readJson } from './http';
import { readSection, withSection } from './storage';
import type { Env } from './app';

const missing = () => new HttpError(404, 'not_found', 'Материал не найден');
const key = (item: Work, preview = false) =>
  'gallery/' + item.id + (preview ? '-preview.jpg' : '.' + galleryFormats[item.mime]);
const conflict = () =>
  new HttpError(409, 'conflict', 'Галерея изменилась в другой вкладке. Обновите страницу.');
const limitError = () =>
  new HttpError(400, 'full', 'В галерее уже ' + MAX_GALLERY_ITEMS + ' материалов.');

// Old documents used a publication checkbox. All existing works, including
// drafts, start active. Reading never writes a new revision or moves a file.
function normalizeGallery(data: Gallery) {
  for (const item of data.items) {
    item.archived ??= false;
    item.publishedAt ??= item.createdAt;
    if ('published' in item) delete item.published;
  }
  return data;
}

async function gallerySection(env: Env) {
  const { data, revision } = await readSection(env.DB, 'gallery', emptyGallery);
  return { data: normalizeGallery(data), revision };
}

export const readGallery = async (env: Env) => (await gallerySection(env)).data;

function updateGallery(env: Env, update: (data: Gallery, revision: number) => unknown) {
  return withSection(env.DB, 'gallery', emptyGallery, true, (data, revision) =>
    update(normalizeGallery(data), revision),
  );
}

export function publicGallery(gallery: Gallery): Gallery | null {
  if (!gallery.options.enabled) return null;
  const items = activeWorks(gallery.items).map((item) => ({
    ...item,
    title: item.showTitle ? item.title : '',
    description: item.showDescription ? item.description : '',
  }));
  return items.length ? { options: gallery.options, items } : null;
}

// Single-range requests cover browser seeking, including suffix and open-ended ranges.
export function mediaRange(header: string | null, size: number) {
  if (!header) return null;
  const match = /^bytes=(\d*)-(\d*)$/i.exec(header.trim());
  if (!match || (!match[1] && !match[2])) return false;
  const offset = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const last = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1;
  return offset > last ? false : { offset, length: last - offset + 1 };
}

async function fileResponse(request: Request, env: Env, item: Work, preview: boolean) {
  if (preview && !item.thumbnail) throw missing();
  const range =
    !preview && request.method === 'GET'
      ? mediaRange(request.headers.get('range'), item.size)
      : null;
  if (range === false)
    return new Response(null, {
      status: 416,
      headers: { 'Content-Range': 'bytes */' + item.size },
    });
  const file = await env.BUCKET.get(key(item, preview), range ? { range } : undefined);
  if (!file) throw missing();
  const headers = new Headers({
    'Content-Type': preview ? 'image/jpeg' : item.mime,
    'Content-Length': String(range ? range.length : file.size),
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; sandbox",
    'Cache-Control': 'private, no-cache',
    ETag: file.httpEtag,
  });
  if (!preview) headers.set('Accept-Ranges', 'bytes');
  if (range)
    headers.set(
      'Content-Range',
      'bytes ' + range.offset + '-' + (range.offset + range.length - 1) + '/' + item.size,
    );
  if (
    request.method === 'HEAD' ||
    (!range && request.headers.get('if-none-match') === file.httpEtag)
  ) {
    await file.body.cancel();
    return new Response(null, { headers, status: request.method === 'HEAD' ? 200 : 304 });
  }
  return new Response(file.body, { headers, status: range ? 206 : 200 });
}

async function uploadFile(request: Request, env: Env, original?: Work) {
  const mime = request.headers.get('content-type') as GalleryMime;
  if (!Object.hasOwn(galleryFormats, mime) || (original && mime !== 'image/jpeg'))
    throw new HttpError(415, 'type', 'Выберите фото JPEG, PNG, WebP или видео MP4, WebM.');
  const mb = original ? 2 : mime.startsWith('video/') ? VIDEO_MB : PHOTO_MB;
  const maximum = mb * 1024 * 1024;
  const tooLarge = () => new HttpError(413, 'size', 'Максимальный размер файла ' + mb + ' МБ.');
  if (!request.body) throw new HttpError(400, 'empty', 'Выберите файл.');
  if (Number(request.headers.get('content-length')) > maximum) throw tooLarge();
  if (original?.thumbnail) throw conflict();
  const now = new Date().toISOString();
  const item: Work = original ?? {
    ...WorkDetails.parse({}),
    id: crypto.randomUUID(),
    mime,
    size: 0,
    thumbnail: false,
    createdAt: now,
    publishedAt: now,
  };
  const path = key(item, !!original);
  // Stream directly to a private R2 key. Verify the stored bytes before indexing the file.
  await env.BUCKET.put(path, request.body, { httpMetadata: { contentType: mime } });
  try {
    const file = await env.BUCKET.get(path, { range: { offset: 0, length: 128 } });
    if (!file) throw missing();
    const header = await new Response(file.body).arrayBuffer();
    if (file.size > maximum) throw tooLarge();
    if (!matchesFormat(header, galleryFormats[mime]))
      throw new HttpError(415, 'format', 'Формат файла не соответствует его содержимому.');
    return json(
      await updateGallery(env, (data, revision) => {
        if (original) {
          const current = data.items.find((i) => i.id === item.id);
          if (!current) throw missing();
          current.thumbnail = true;
          return { item: current, revision: revision + 1 };
        }
        if (data.items.length >= MAX_GALLERY_ITEMS) throw limitError();
        item.size = file.size;
        data.items.unshift(item);
        return { item, revision: revision + 1 };
      }),
    );
  } catch (error) {
    await env.BUCKET.delete(path);
    throw error;
  }
}

export async function galleryRoute(request: Request, env: Env, admin: boolean) {
  const base = admin ? '/api/admin/gallery' : '/api/gallery';
  const path = new URL(request.url).pathname.slice(base.length);
  const { method } = request;
  if (method === 'GET' && !path) {
    const { data, revision } = await gallerySection(env);
    if (admin) return json({ ...data, revision });
    const active = publicGallery(data);
    if (!active) throw missing();
    return json(active);
  }
  const file = path.match(/^\/files\/([\da-f-]{36})(\/preview)?$/);
  if (file && (method === 'GET' || method === 'HEAD' || (admin && method === 'POST' && file[2]))) {
    const { options, items } = await readGallery(env);
    const item = items.find((i) => i.id === file[1]);
    if (!item || (!admin && (!options.enabled || item.archived))) throw missing();
    return method === 'POST'
      ? uploadFile(request, env, item)
      : fileResponse(request, env, item, !!file[2]);
  }
  if (!admin) throw missing();
  if (path === '/upload' && method === 'POST') return uploadFile(request, env);
  const body = await readJson(request);
  const id = path.match(/^\/items\/([\da-f-]{36})$/)?.[1];
  const result = await updateGallery(env, (data, revision) => {
    if (request.headers.get('if-match') !== String(revision)) throw conflict();
    if (method === 'PUT' && path === '/options') {
      data.options = GalleryOptions.parse(body);
    } else if (id && (method === 'PATCH' || method === 'DELETE')) {
      const item = data.items.find((i) => i.id === id);
      if (!item) throw missing();
      // An older admin tab can still send DELETE. It must remain reversible.
      if (method === 'DELETE') item.archived = true;
      else Object.assign(item, WorkDetails.partial().strict().parse(body));
    } else throw missing();
    return { ...data, revision: revision + 1 };
  });
  return json(result);
}
