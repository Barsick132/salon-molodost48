import { HttpError, json } from './http';

export interface Bucket {
  put(key: string, file: ArrayBuffer, options: { httpMetadata: { contentType: string } }): Promise<unknown>;
  get(key: string): Promise<{ body: ReadableStream; httpEtag: string } | null>;
  delete(key: string): Promise<void>;
}

const types = new Map([
  ['jpg', 'image/jpeg'],
  ['png', 'image/png'],
  ['webp', 'image/webp'],
  ['svg', 'image/svg+xml'],
]);
const maxBytes = 12 * 1024 * 1024;

export async function upload(request: Request, bucket: Bucket) {
  if (Number(request.headers.get('content-length')) > maxBytes + 65536) {
    throw new HttpError(413, 'too_large', 'Максимальный размер файла 12 МБ');
  }
  const form = await request.formData().catch(() => null);
  const file = form?.get('file');
  if (!file || typeof file === 'string' || !file.size) {
    throw new HttpError(400, 'no_file', 'Выберите изображение');
  }
  if (file.size > maxBytes) throw new HttpError(413, 'too_large', 'Максимальный размер файла 12 МБ');
  const ext = [...types].find(([, mime]) => mime === file.type)?.[0];
  if (!ext) throw new HttpError(415, 'unsupported_type', 'Выберите JPEG, PNG, WebP или SVG');

  const storedAs = crypto.randomUUID() + '.' + ext;
  await bucket.put(storedAs, await file.arrayBuffer(), { httpMetadata: { contentType: file.type } });
  return json({ url: '/media/' + storedAs, storedAs, filename: file.name, size: file.size, mime: file.type });
}

export async function serveMedia(request: Request, bucket: Bucket, name: string) {
  const match = /^[a-f0-9-]{36}\.(jpg|png|webp|svg)$/.exec(name);
  const mime = match && types.get(match[1]!);
  if (!mime) throw new HttpError(404, 'not_found', 'Изображение не найдено');
  if (request.method === 'DELETE') {
    await bucket.delete(name);
    return json({ ok: true });
  }
  const file = await bucket.get(name);
  if (!file) throw new HttpError(404, 'not_found', 'Изображение не найдено');
  return new Response(request.method === 'HEAD' ? null : file.body, {
    headers: {
      'Content-Type': mime,
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
      'Cache-Control': 'private, max-age=86400',
      ETag: file.httpEtag,
    },
  });
}
