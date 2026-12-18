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

async function limitedText(stream: ReadableStream<Uint8Array>, limit: number) {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let result = '';
  let bytes = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) return result + decoder.decode();
    bytes += value.byteLength;
    if (bytes > limit) {
      void reader.cancel().catch(() => {});
      throw new HttpError(413, 'too_large', 'Запрос слишком большой');
    }
    result += decoder.decode(value, { stream: true });
  }
}

export async function readJson(request: Request, maxBytes?: number): Promise<unknown> {
  if (!request.body) return undefined;
  if (request.headers.get('content-type')?.split(';')[0]?.trim() !== 'application/json') {
    throw new HttpError(415, 'invalid_content_type', 'Ожидается JSON');
  }
  const text = maxBytes ? await limitedText(request.body, maxBytes) : await request.text();
  if (text.length > 128 * 1024) {
    throw new HttpError(413, 'too_large', 'Запрос слишком большой');
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(400, 'invalid_json', 'Некорректный JSON');
  }
}
