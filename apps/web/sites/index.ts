import { type Env, handleApi } from './app';
import { defaultSettings } from './content';
import { paletteStyles } from '../src/utils/accent';
import { readSection } from './storage';
import { promotionForShare } from './promotions';
import { vacancyForShare } from './vacancies';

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

async function renderDocument(html: string, env: Env, url: URL) {
  const { data } = await readSection(env.DB, 'settings', defaultSettings);
  const id = url.pathname.match(/^\/vacancies\/([a-f0-9-]{36})\/?$/)?.[1];
  const job = id ? await vacancyForShare(env.DB, id) : undefined;
  const offer = url.pathname.match(/^\/promotions(?:\/([a-f0-9-]{36}))?\/?$/);
  const preview = job
    ? {
        title: job.title,
        description: [job.salary, job.schedule, job.description].filter(Boolean).join(' · '),
        imageUrl: job.imageUrl,
      }
    : offer && (await promotionForShare(env.DB, offer[1]));
  const title = escapeHtml(
    preview ? preview.title + ' — ' + data.brand.name : data.seo.title || data.brand.name,
  );
  const description = escapeHtml(
    preview?.description.slice(0, 240) || data.seo.description || data.brand.tagline,
  );
  const share = preview
    ? [
        '<meta property="og:title" content="' + title + '">',
        '<meta property="og:description" content="' + description + '">',
        '<meta property="og:type" content="website">',
        '<meta property="og:url" content="' + escapeHtml(url.origin + url.pathname) + '">',
        preview.imageUrl
          ? '<meta property="og:image" content="' + escapeHtml(url.origin + preview.imageUrl) + '">'
          : '',
      ].join('')
    : '';
  const favicon = data.faviconUrl ? `<link rel="icon" href="${escapeHtml(data.faviconUrl)}">` : '';
  return html
    .replace(
      '</head>',
      () => `${share}<style id="site-palettes">${paletteStyles(data)}</style></head>`,
    )
    .replace(/<title>.*?<\/title>/, () => `<title>${title}</title>`)
    .replace(
      /<meta name="description"[^>]*>/,
      () => `<meta name="description" content="${description}">`,
    )
    .replace(/<link rel="icon"[^>]*>/, () => favicon);
}

export default {
  async fetch(request: Request, env: Env) {
    const url = new URL(request.url);
    const { pathname } = url;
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
      else if (file.type === 'text/html') body = await renderDocument(file.body, env, url);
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
