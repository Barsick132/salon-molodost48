// Two isolated loopback listeners: private preview, or Google behind the HTTPS virtual host.
import { createServer } from 'node:http';
import { isIP } from 'node:net';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { access, readFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import worker from '../../dist/server/index.js';
import { openDatabase, openBucket } from './storage.mjs';

const release = basename(fileURLToPath(new URL('../../', import.meta.url)));

const loginPage = `<!doctype html><html lang="ru"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Молодость · Приватный просмотр</title>
<style>body{color-scheme:dark;font:17px/1.5 system-ui;background:#141414;color:#faf8f3;margin:12vh auto;max-width:25rem;padding:1.5rem}h1{letter-spacing:-.04em;font-size:2.3rem}input,button{display:block;box-sizing:border-box;width:100%;font:inherit;padding:.8rem;margin:1rem 0;border-radius:8px;border:1px solid #666}button{color:#141414;background:#ff90aa;border:none;font-weight:600;cursor:pointer}a{color:inherit}</style>
<h1>Молодость</h1><p>Проверочная версия на сервере. Изменения здесь видны только в этой копии.</p>
<form method="post" action="/_owner"><label>Код владельца<input type="password" name="code" autocomplete="off" required></label><button>Войти в админку</button></form><a href="/">Открыть сайт</a></html>`;

function secretMatches(value, expected) {
  const bytes = Buffer.from(value);
  return bytes.length === expected.length && timingSafeEqual(bytes, expected);
}

function ownerAccess(code) {
  const expected = Buffer.from(code);
  if (expected.length < 32) throw Error('Owner key required');
  let token = '',
    expires = 0;
  const cookie = 'm48_preview';
  const redirect = (where, age) =>
    new Response(null, {
      status: 303,
      headers: {
        location: where,
        'Set-Cookie':
          cookie + '=' + token + '; Max-Age=' + age + '; HttpOnly; Path=/; SameSite=Strict',
      },
    });
  return async function handle(req, url, headers) {
    const path = url.pathname;
    const owner =
      expires > Date.now() &&
      req.headers.cookie?.split(';').some((s) => s.trim() === cookie + '=' + token);
    if (path === '/signout-with-chatgpt') {
      if (owner) {
        expires = 0;
        token = '';
      }
      return redirect('/', 0);
    }
    if (
      path === '/signin-with-chatgpt' ||
      path === '/_owner' ||
      (!owner && /^\/admin(?:\/|$)/.test(path))
    ) {
      if (req.method === 'GET')
        return new Response(loginPage, {
          headers: {
            'Content-Type': 'text/html; charset=utf-8',
            'Content-Security-Policy':
              "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'",
          },
        });
      if (
        path !== '/_owner' ||
        req.method !== 'POST' ||
        req.headers.origin !== url.origin ||
        !req.headers['content-type']?.startsWith('application/x-www-form-urlencoded')
      )
        return new Response(null, { status: 403 });
      let body = '';
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 1024) return new Response(null, { status: 413 });
      }
      if (!secretMatches(new URLSearchParams(body).get('code') ?? '', expected))
        return new Response('Неверный код. Вернитесь назад и попробуйте снова.', {
          status: 403,
          headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        });
      token = randomBytes(32).toString('base64url');
      expires = Date.now() + 3600000;
      return redirect('/admin', 3600);
    }
    if (owner) {
      headers.set('oai-authenticated-user-id', 'private-vps-owner');
      headers.set('oai-authenticated-user-email', 'owner@localhost.invalid');
    }
    return null;
  };
}

function googleConfig(origin, google, environment) {
  const url = new URL(origin);
  const email = google.email?.trim().toLowerCase();
  const client = google.clientId?.trim();
  if (
    url.origin !== origin ||
    url.protocol !== 'https:' ||
    isIP(url.hostname) ||
    !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(url.hostname) ||
    !email ||
    !/^[a-z0-9.]+@gmail\.com$/.test(email) ||
    !client ||
    !/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}\.apps\.googleusercontent\.com$/.test(client)
  )
    throw Error('Invalid Google admin configuration');
  // Only the HTTPS listener may opt in. Never expose the process environment to the Worker.
  const indexing = environment.SEARCH_INDEXING === 'true';
  const measurement = environment.MEASUREMENT_ENABLED === 'true';
  const analyticsId = environment.GOOGLE_ANALYTICS_ID?.trim() ?? '';
  const verification = environment.GOOGLE_SITE_VERIFICATION?.trim() ?? '';
  return {
    ADMIN_EMAIL: email,
    GOOGLE_CLIENT_ID: client,
    VPS_GOOGLE_ONLY: true,
    SEARCH_INDEXING: indexing,
    SEARCH_HOLD_LISTINGS: environment.SEARCH_HOLD_LISTINGS === 'true',
    MEASUREMENT_ENABLED: measurement,
    GOOGLE_ANALYTICS_ID:
      measurement && /^G-[A-Z0-9]{6,20}$/.test(analyticsId) ? analyticsId : undefined,
    GOOGLE_SITE_VERIFICATION:
      indexing && /^[a-zA-Z0-9_-]{10,200}$/.test(verification) ? verification : undefined,
  };
}

export async function createApp({ dir, ownerCode, origin, google, environment = {} }) {
  if (google && ownerCode !== undefined) throw Error('Choose one login method per listener');
  const config = google
    ? googleConfig(origin, google, environment)
    : { ADMIN_EMAIL: 'owner@localhost.invalid', VPS_PRIVATE_PREVIEW: true };
  const authenticate = google ? null : ownerAccess(ownerCode);
  const BUCKET = await openBucket(join(dir, 'media'));
  const { DB, sqlite, close } = openDatabase(
    join(dir, 'site.sqlite'),
    new URL('../../drizzle/', import.meta.url),
  );
  // Local identity binding is outside Sites and outside content imports.
  if (google) {
    try {
      sqlite.exec(
        'CREATE TABLE IF NOT EXISTS vps_google_owner (slot INTEGER PRIMARY KEY CHECK(slot=1), email TEXT NOT NULL, subject TEXT NOT NULL UNIQUE)',
      );
    } catch (error) {
      close();
      throw error;
    }
  }
  const env = { DB, BUCKET, ...config };
  async function dispatch(req) {
    const trustedOrigin = origin ?? 'http://127.0.0.1:' + server.address().port;
    const url = new URL(trustedOrigin);
    if (req.headers.host !== url.host || !req.url.startsWith('/') || /^\/[\/\\]/.test(req.url))
      return new Response(null, { status: 400 });
    const target = new URL(req.url, url);
    if (target.origin !== trustedOrigin) return new Response(null, { status: 400 });
    if (!google && target.pathname === '/robots.txt')
      return new Response('User-agent: *\nDisallow: /\n');
    if (
      google &&
      /^\/(?:_owner|signin-with-chatgpt|signout-with-chatgpt|callback)(?:\/|$)/i.test(
        target.pathname,
      )
    )
      return new Response(null, { status: 404 });
    // Never inherit identity, authorization or proxy headers from the network.
    const headers = new Headers();
    for (const key of [
      'accept',
      'content-type',
      'content-length',
      'origin',
      'dnt',
      'sec-gpc',
      'user-agent',
      'sec-purpose',
      'purpose',
      'sec-fetch-site',
      'range',
      'if-none-match',
      'if-modified-since',
      'if-match',
      'if-map-match',
    ]) {
      if (req.headers[key]) headers.set(key, req.headers[key]);
    }
    if (authenticate) {
      const response = await authenticate(req, target, headers);
      if (response) return response;
    } else if (req.headers.cookie) {
      // Never pass the preview cookie or other applications' cookies to the Worker.
      const cookies = req.headers.cookie
        .split(';')
        .map((c) => c.trim())
        .filter((c) => /^__Host-molodost-google(?:-challenge)?=/.test(c));
      if (cookies.length) headers.set('cookie', cookies.join('; '));
    }
    const init = { method: req.method, headers };
    if (!['GET', 'HEAD'].includes(req.method)) {
      init.duplex = 'half';
      init.body = Readable.toWeb(req);
    }
    return worker.fetch(new Request(target, init), env);
  }
  const server = createServer(
    { requestTimeout: 120000, headersTimeout: 15000 },
    async (req, res) => {
      try {
        const result = await dispatch(req);
        res.statusCode = result.status;
        for (const [key, value] of result.headers)
          if (key !== 'set-cookie') res.setHeader(key, value);
        const cookies = result.headers.getSetCookie();
        if (cookies.length) res.setHeader('Set-Cookie', cookies);
        if (google && result.headers.get('content-type')?.startsWith('text/html')) {
          res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
          res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
        }
        // The preview also serves its own login page outside the Worker.
        if (!google) res.setHeader('X-Robots-Tag', 'noindex, nofollow');
        if (/^[a-f0-9]{40}$/.test(release)) res.setHeader('X-Molodost-Release', release);
        res.setHeader('X-Content-Type-Options', 'nosniff');
        if (!result.headers.has('cache-control')) res.setHeader('Cache-Control', 'no-store');
        if (result.body && req.method !== 'HEAD')
          await pipeline(Readable.fromWeb(result.body), res);
        else {
          await result.body?.cancel();
          res.end();
        }
      } catch (error) {
        if (!res.destroyed && !res.headersSent) res.writeHead(500).end();
        else if (!res.destroyed) res.destroy();
        if (error.code !== 'ERR_STREAM_PREMATURE_CLOSE')
          console.error('HTTP error', error.name, error.code);
      }
    },
  );
  server.once('close', close);
  return server;
}

if (import.meta.main) {
  const dir = process.env.SITE_DATA;
  // Do not silently publish starter content if a mount or import is missing.
  await access(join(dir, 'site.sqlite'));
  const mode = process.env.VPS_MODE ?? 'preview';
  if (!['preview', 'google'].includes(mode)) throw Error('Unknown VPS mode');
  const server =
    mode === 'google'
      ? await createApp({
          dir,
          origin: process.env.GOOGLE_ADMIN_ORIGIN,
          google: { clientId: process.env.GOOGLE_CLIENT_ID, email: process.env.ADMIN_EMAIL },
          environment: process.env,
        })
      : await createApp({
          dir,
          ownerCode: (await readFile(process.env.OWNER_CODE_FILE, 'utf8')).trim(),
          origin: 'http://127.0.0.1:18080',
        });
  server.listen(mode === 'google' ? 3101 : 3100, '127.0.0.1');
  process.once('SIGTERM', () => server.close());
}
