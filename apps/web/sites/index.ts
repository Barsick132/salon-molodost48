import { type Env, handleApi } from './app';
import { canonicalPath } from '../src/utils/publicRoutes';
import { paletteStyles } from '../src/utils/accent';
import { excludeMeasurement } from './measure';
import { escapeHtml } from './seo-content';
import { headTags, pageInfo, sitemap } from './seo';

type Asset = { body: string; type: string; binary: boolean };
declare const __SITE_FILES__: Record<string, Asset>;
const files = new Map(Object.entries(__SITE_FILES__));

// Google Sites paths still appear in search results and saved links.
// Use only known equivalents. Removed content must not redirect to the home page.
const legacyPaths = new Map([
  ['/главная', '/'],
  ['/прайс-лист', '/services'],
  ['/акции', '/promotions'],
  ['/вакансии', '/vacancies'],
]);

function legacyTarget(path: string) {
  if (!path.includes('%')) return;
  try {
    return legacyPaths.get(decodeURI(path).replace(/\/$/, '').toLowerCase());
  } catch {
    return;
  }
}

const initialStyles =
  '<style>.initial-page{padding-block:2rem;overflow-wrap:anywhere}.initial-page nav{display:flex;gap:1rem;flex-wrap:wrap}.initial-page a{text-decoration:underline;text-underline-offset:.2em}.initial-page h1,.initial-page h2{font:500 clamp(2rem,5vw,4rem)/1.1 var(--display);margin:1em 0 .5em}.initial-page h2{font-size:1.8rem}.initial-page img{margin-block:1rem;max-height:55vh;object-fit:cover}.initial-page p{margin:.65em 0;white-space:pre-line}.initial-page footer{margin-top:2rem}</style>';

function renderDocument(html: string, info: Awaited<ReturnType<typeof pageInfo>>) {
  const { site, seo } = info;
  const favicon = site.faviconUrl
    ? '<link rel="icon" href="' + escapeHtml(site.faviconUrl) + '">'
    : '';
  const extra =
    headTags(info) +
    '<style id="site-palettes">' +
    paletteStyles(site) +
    '</style>' +
    (seo.canonical ? initialStyles : '');
  // Only filtered public payloads are embedded. Never serialize request headers or credentials.
  const bootstrap = info.initial
    ? '<script type="application/json" id="initial-page">' +
      JSON.stringify(info.initial).replaceAll('<', '\\u003c') +
      '</script>'
    : '';
  return html
    .replace('</body>', () => bootstrap + '</body>')
    .replace('</head>', () => extra + '</head>')
    .replace(/<title>.*?<\/title>/, () => '<title>' + escapeHtml(seo.title) + '</title>')
    .replace(
      /<meta name="description"[^>]*>/,
      () => '<meta name="description" content="' + escapeHtml(seo.description) + '">',
    )
    .replace(/<link rel="icon"[^>]*>/, () => favicon)
    .replace('<div id="app"></div>', () => '<div id="app">' + info.body() + '</div>');
}

export default {
  async fetch(request: Request, env: Env) {
    const url = new URL(request.url);
    const { pathname, origin } = url;
    const read = request.method === 'GET' || request.method === 'HEAD';
    const indexing = env.SEARCH_INDEXING === true;
    if (pathname !== '/api/seo' && /^\/(api|media|healthz|readyz)(\/|$)/.test(pathname)) {
      const response = await handleApi(request, env);
      // JSON APIs should not appear as results. Keep public images and video crawlable.
      if (
        !indexing ||
        !response.ok ||
        !/^(image|video)\//.test(response.headers.get('content-type') ?? '')
      )
        response.headers.set('X-Robots-Tag', 'noindex');
      return response;
    }
    if (!read) return new Response(null, { status: 405 });
    const get = request.method === 'GET';
    const headers = new Headers({
      'Cache-Control': 'private, no-cache',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
    });
    if (!indexing) headers.set('X-Robots-Tag', 'noindex, nofollow');
    const reply = (data: BodyInit | null, type: string, status = 200) => {
      headers.set('Content-Type', type);
      return new Response(get ? data : null, { status, headers });
    };
    // Crawlers need to see noindex on URLs previously published from Sites.
    if (pathname === '/robots.txt')
      return reply(
        'User-agent: *\nAllow: /\n' + (indexing ? 'Sitemap: ' + origin + '/sitemap.xml\n' : ''),
        'text/plain; charset=utf-8',
      );
    const canonical = canonicalPath(pathname);
    if (canonical !== pathname) return Response.redirect(origin + canonical + url.search, 301);
    if (pathname === '/index.html') return Response.redirect(origin + '/' + url.search, 301);
    try {
      const legacy = legacyTarget(pathname);
      if (legacy && (legacy === '/' || (await pageInfo(env, origin, legacy)).status === 200))
        return Response.redirect(origin + legacy + url.search, 301);
      if (pathname === '/sitemap.xml') {
        if (!indexing) return reply(null, 'text/plain; charset=utf-8', 404);
        return reply(get ? await sitemap(env, origin) : null, 'application/xml; charset=utf-8');
      }
      if (pathname === '/api/seo') {
        const path = url.searchParams.get('path') ?? '/';
        const { seo } = await pageInfo(env, origin, path);
        headers.set('X-Robots-Tag', 'noindex');
        return reply(JSON.stringify(seo), 'application/json; charset=utf-8');
      }
      const file =
        files.get(pathname) ??
        (!pathname.startsWith('/assets/') && !pathname.includes('.')
          ? files.get('/index.html')
          : undefined);
      if (!file) return new Response(null, { status: 404, headers: { 'X-Robots-Tag': 'noindex' } });
      if (file.type === 'text/html') {
        const info = await pageInfo(env, origin, pathname, get);
        if (info.initial) {
          // The SEO reader is always anonymous. The actual browser may be the owner or opt out.
          headers.set('Cache-Control', 'private, no-store');
          if (await excludeMeasurement(request, env)) {
            info.initial.settings.analyticsExcluded = true;
            delete info.initial.settings.googleAnalyticsId;
          }
        }
        if (/^\/admin(?:\/|$)/i.test(pathname)) {
          headers.set('Cache-Control', 'private, no-store');
          headers.set('Referrer-Policy', 'no-referrer');
          headers.set('X-Frame-Options', 'DENY');
          headers.set('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
        }
        if (info.seo.robots.startsWith('noindex')) headers.set('X-Robots-Tag', info.seo.robots);
        return reply(
          get ? renderDocument(file.body, info) : null,
          'text/html; charset=utf-8',
          info.status,
        );
      }
      if (pathname.startsWith('/assets/'))
        headers.set('Cache-Control', 'private, max-age=31536000, immutable');
      if (file.binary)
        return reply(
          get ? Uint8Array.from(atob(file.body), (c) => c.charCodeAt(0)) : null,
          file.type,
        );
      return reply(file.body, file.type + '; charset=utf-8');
    } catch {
      // A temporary data failure must never remove published URLs from the index.
      return new Response(null, { status: 503, headers: { 'Retry-After': '60' } });
    }
  },
};
