export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export function json(data: unknown, status = 200) {
  const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
  return data === undefined
    ? new Response(null, { status: 204, headers })
    : Response.json(data, { status, headers });
}

export async function readJson(request: Request): Promise<unknown> {
  if (!request.body) return undefined;
  if (request.headers.get('content-type')?.split(';')[0]?.trim() !== 'application/json') {
    throw new HttpError(415, 'invalid_content_type', 'Ожидается JSON');
  }
  const text = await request.text();
  if (text.length > 128 * 1024) {
    throw new HttpError(413, 'too_large', 'Запрос слишком большой');
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(400, 'invalid_json', 'Некорректный JSON');
  }
}
