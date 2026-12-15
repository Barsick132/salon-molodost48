import { type Env, handleApi } from './app';
import { defaultSettings } from './content';
import { paletteStyles } from '../src/utils/accent';
import { readSection } from './storage';

type Asset = { body: string; type: string; binary: boolean };
declare const __SITE_FILES__: Record<string, Asset>;
const files = new Map(Object.entries(__SITE_FILES__));

function escapeHtml(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

async function renderDocument(html: string, env: Env) {
  const { data } = await readSection(env.DB, 'settings', defaultSettings);
  const title = escapeHtml(data.seo.title || data.brand.name);
  const description = escapeHtml(data.seo.description || data.brand.tagline);
  const favicon = data.faviconUrl ? `<link rel="icon" href="${escapeHtml(data.faviconUrl)}">` : '';
  return html
    .replace('</head>', () => `<style id="site-palettes">${paletteStyles(data)}</style></head>`)
    .replace(/<title>.*?<\/title>/, () => `<title>${title}</title>`)
    .replace(
      /<meta name="description"[^>]*>/,
      () => `<meta name="description" content="${description}">`,
    )
    .replace(/<link rel="icon"[^>]*>/, () => favicon);
}

export default {
  async fetch(request: Request, env: Env) {
    const { pathname } = new URL(request.url);
    if (/^\/(api|media|healthz|readyz)(\/|$)/.test(pathname)) return handleApi(request, env);
    if (request.method !== 'GET' && request.method !== 'HEAD')
      return new Response(null, { status: 405 });
    const asset = files.get(pathname);
    const file =
      asset ??
      (!pathname.startsWith('/assets/') && !pathname.includes('.')
        ? files.get('/index.html')
        : undefined);
    if (!file) return new Response(null, { status: 404 });
    let body: BodyInit | null = null;
    if (request.method === 'GET') {
      if (file.binary) body = Uint8Array.from(atob(file.body), (c) => c.charCodeAt(0));
      else if (file.type === 'text/html') body = await renderDocument(file.body, env);
      else body = file.body;
    }
    return new Response(body, {
      headers: {
        'Content-Type': file.binary ? file.type : file.type + '; charset=utf-8',
        'Cache-Control': pathname.startsWith('/assets/')
          ? 'private, max-age=31536000, immutable'
          : 'private, no-cache',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'strict-origin-when-cross-origin',
      },
    });
  },
};
