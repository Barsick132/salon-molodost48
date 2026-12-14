import { type Env, handleApi } from './app';

// The build embeds Vite's small text assets so the Worker needs no additional asset binding.
declare const __SITE_FILES__: Record<string, { body: string; type: string }>;
const files = new Map(Object.entries(__SITE_FILES__));

export default {
  async fetch(request: Request, env: Env) {
    const { pathname } = new URL(request.url);
    if (/^\/(api|media|healthz|readyz)(\/|$)/.test(pathname)) return handleApi(request, env);
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response(null, { status: 405 });
    const asset = files.get(pathname);
    const file = asset ?? (!pathname.startsWith('/assets/') && !pathname.includes('.')
      ? files.get('/index.html') : undefined);
    if (!file) return new Response(null, { status: 404 });
    return new Response(request.method === 'HEAD' ? null : file.body, {
      headers: {
        'Content-Type': file.type + '; charset=utf-8',
        'Cache-Control': pathname.startsWith('/assets/') ? 'private, max-age=31536000, immutable' : 'no-cache',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'strict-origin-when-cross-origin',
      },
    });
  },
};
