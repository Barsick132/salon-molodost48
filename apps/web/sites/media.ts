import { VACANCY_IMAGE_PREFIX } from '@molodost/shared';
import { HttpError, json } from './http';

export interface Bucket {
  put(
    key: string,
    file: ArrayBuffer | ReadableStream,
    options: { httpMetadata: { contentType: string } },
  ): Promise<unknown>;
  get(
    key: string,
    options?: { range: { offset: number; length: number } },
  ): Promise<{ body: ReadableStream; httpEtag: string; size: number } | null>;
  delete(key: string): Promise<void>;
}

const types = new Map([
  ['jpg', 'image/jpeg'],
  ['png', 'image/png'],
  ['webp', 'image/webp'],
  ['svg', 'image/svg+xml'],
]);
const maxBytes = 12 * 1024 * 1024;

// File.type comes from the browser; reject obvious mismatches before storing an unusable image.
export function matchesFormat(data: ArrayBuffer, ext: string): boolean {
  const bytes = new Uint8Array(data);
  switch (ext) {
    case 'jpg':
      return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    case 'png':
      return [137, 80, 78, 71, 13, 10, 26, 10].every((b, i) => bytes[i] === b);
    case 'webp':
      return (
        String.fromCharCode(...bytes.subarray(0, 4)) === 'RIFF' &&
        String.fromCharCode(...bytes.subarray(8, 12)) === 'WEBP'
      );
    case 'mp4':
      return (
        bytes.length >= 12 &&
        String.fromCharCode(...bytes.subarray(4, 8)) === 'ftyp' &&
        !/^(avif|heic|mif1|qt  )$/.test(String.fromCharCode(...bytes.subarray(8, 12)))
      );
    case 'webm':
      return (
        [26, 69, 223, 163].every((b, i) => bytes[i] === b) &&
        new TextDecoder().decode(bytes).includes('webm')
      );
    case 'svg': {
      const prefix = new TextDecoder().decode(bytes.subarray(0, 8192));
      return /^\s*<svg[\s/>]/i.test(
        prefix.replace(/<\?xml[^>]*>|<!--[^]*?-->|<!DOCTYPE[^>]*>/gi, ''),
      );
    }
    default:
      return false;
  }
}

// The vacancy namespace is not served by /media. Its route checks publication first.
type ImageScope = 'media' | 'vacancies';

export async function upload(request: Request, bucket: Bucket, scope: ImageScope = 'media') {
  if (Number(request.headers.get('content-length')) > maxBytes + 65536) {
    throw new HttpError(413, 'too_large', 'Максимальный размер файла 12 МБ');
  }
  const form = await request.formData().catch(() => null);
  const file = form?.get('file');
  if (!file || typeof file === 'string' || !file.size) {
    throw new HttpError(400, 'no_file', 'Выберите изображение');
  }
  if (file.size > maxBytes)
    throw new HttpError(413, 'too_large', 'Максимальный размер файла 12 МБ');
  const ext = [...types].find(([, mime]) => mime === file.type)?.[0];
  if (scope === 'vacancies' && (!ext || ext === 'svg'))
    throw new HttpError(415, 'unsupported_type', 'Выберите JPEG, PNG или WebP');
  if (!ext) throw new HttpError(415, 'unsupported_type', 'Выберите JPEG, PNG, WebP или SVG');

  const data = await file.arrayBuffer();
  if (!matchesFormat(data, ext)) {
    throw new HttpError(
      415,
      'invalid_image',
      'Файл не соответствует формату изображения. Выберите другой файл.',
    );
  }
  const storedAs = crypto.randomUUID() + '.' + ext;
  const key = scope === 'vacancies' ? 'vacancies/' + storedAs : storedAs;
  await bucket.put(key, data, { httpMetadata: { contentType: file.type } });
  if (scope === 'vacancies') return json({ url: VACANCY_IMAGE_PREFIX + storedAs });
  return json({
    url: '/media/' + storedAs,
    storedAs,
    filename: file.name,
    size: file.size,
    mime: file.type,
  });
}

export async function serveMedia(
  request: Request,
  bucket: Bucket,
  name: string,
  scope: ImageScope = 'media',
) {
  const match = /^[a-f0-9-]{36}\.(jpg|png|webp|svg)$/.exec(name);
  const mime = match && types.get(match[1]!);
  if (!mime) throw new HttpError(404, 'not_found', 'Изображение не найдено');
  if (scope === 'media' && request.method === 'DELETE') {
    await bucket.delete(name);
    return json({ ok: true });
  }
  const file = await bucket.get(scope === 'vacancies' ? 'vacancies/' + name : name);
  if (!file) throw new HttpError(404, 'not_found', 'Изображение не найдено');
  if (request.method === 'HEAD') await file.body.cancel();
  return new Response(request.method === 'HEAD' ? null : file.body, {
    headers: {
      'Content-Type': mime,
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
      'Cache-Control': scope === 'vacancies' ? 'private, no-store' : 'private, max-age=86400',
      ETag: file.httpEtag,
    },
  });
}
