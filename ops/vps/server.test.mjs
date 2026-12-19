import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { text } from 'node:stream/consumers';
import { createApp } from './server.mjs';

async function startApp(t, options) {
  const dir = await mkdtemp(join(tmpdir(), 'molodost-http-'));
  const server = await createApp({ dir, ...options });
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await rm(dir, { recursive: true, force: true });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return { dir, port: server.address().port };
}

const live = {
  SEARCH_INDEXING: 'true',
  MEASUREMENT_ENABLED: 'true',
  GOOGLE_ANALYTICS_ID: 'G-TEST123456',
  GOOGLE_SITE_VERIFICATION: 'example-site-verification',
};

test('Private VPS preview uses the published Worker, isolates requests and checks owner login', async (t) => {
  const { port } = await startApp(t, { ownerCode: 'example'.repeat(8), environment: live });
  const base = 'http://127.0.0.1:' + port;
  const get = (p, init = {}) => fetch(base + p, { redirect: 'manual', ...init });
  const page = await get('/');
  assert.match(await page.text(), /Молодость/i);
  assert.match(page.headers.get('x-robots-tag'), /noindex/);
  assert.equal((await get('/sitemap.xml')).status, 404);
  const settings = await (await get('/api/settings')).json();
  assert.equal(settings.analyticsExcluded, true);
  assert.equal(settings.googleAnalyticsId, undefined);
  assert.equal((await get('/readyz')).status, 200);
  const me = '/api/admin/auth/me';
  const request = await get(me, {
    headers: {
      'oai-authenticated-user-id': '1',
      'oai-authenticated-user-email': 'owner@localhost.invalid',
      'x-forwarded-host': 'bad.invalid',
    },
  });
  assert.equal(request.status, 401);
  const login = (origin, code) =>
    get('/_owner', { method: 'POST', headers: { origin }, body: new URLSearchParams({ code }) });
  assert.equal((await login('https://bad.invalid', 'example'.repeat(8))).status, 403);
  const origin = base;
  assert.equal((await login(origin, 'bad')).status, 403);
  const response = await login(origin, 'example'.repeat(8));
  assert.equal(response.status, 303);
  const cookie = response.headers.get('set-cookie').split(';')[0];
  assert.match(response.headers.get('set-cookie'), /HttpOnly/i);
  assert.equal((await get(me, { headers: { cookie } })).status, 200);
  assert.equal((await get('/api/admin/site/backup', { headers: { cookie } })).status, 200);
  const team = await (await get('/api/admin/team', { headers: { cookie } })).json();
  assert.equal(team.canInvite, false);
  const invitation = await get('/api/admin/team/invites', {
    method: 'POST',
    headers: { cookie, origin, 'content-type': 'application/json' },
    body: JSON.stringify({ role: 'admin', hours: 48, email: 'employee@gmail.com' }),
  });
  assert.equal(invitation.status, 403);
  assert.equal(
    (
      await get('/api/admin/media', {
        method: 'POST',
        headers: { cookie, origin: 'https://bad.invalid' },
      })
    ).status,
    403,
  );
  assert.equal((await get('/signout-with-chatgpt', { headers: { cookie } })).status, 303);
  assert.equal((await get(me, { headers: { cookie } })).status, 401);
  assert.match(await (await get('/robots.txt')).text(), /Disallow: \//);
});

const host = 'admin.example.test';
const origin = 'https://' + host;
const google = { clientId: '123-team.apps.googleusercontent.com', email: 'owner@gmail.com' };
const me = '/api/admin/auth/me';
const team = '/api/admin/team';

test('Google admin listener requires a trusted HTTPS domain, client ID and owner', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'molodost-config-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  for (const invalid of [
    { ownerCode: 'example'.repeat(8) },
    { origin: 'http://' + host },
    { origin: 'https://192.0.2.1' },
    { origin: origin + '/admin' },
    { google: { ...google, clientId: 'invalid' } },
    { google: { ...google, email: '' } },
  ]) {
    await assert.rejects(createApp({ dir, origin, google, ...invalid }));
  }
});

// Emulate a TLS-terminating reverse proxy on loopback, retaining the external Host.
async function googleApp(t, environment) {
  const { port, dir } = await startApp(t, { origin, google, environment });
  async function send(path, { method = 'GET', headers, body, cookie } = {}) {
    const req = request({
      hostname: '127.0.0.1',
      port,
      path,
      method,
      headers: {
        host,
        ...(cookie && { cookie }),
        ...(method !== 'GET' && { origin, 'content-type': 'application/json' }),
        ...headers,
      },
    });
    req.end(JSON.stringify(body));
    const [res] = await once(req, 'response');
    const raw = await text(res);
    return {
      status: res.statusCode,
      headers: res.headers,
      cookies: res.headers['set-cookie'] ?? [],
      body: res.headers['content-type']?.startsWith('application/json') ? JSON.parse(raw) : raw,
    };
  }
  return { send, dir };
}

function eventCount(dir) {
  const db = new DatabaseSync(join(dir, 'site.sqlite'), { readOnly: true });
  try {
    return db.prepare('SELECT COUNT(*) AS total FROM analytics_events').get().total;
  } finally {
    db.close();
  }
}

function view() {
  return {
    consent: true,
    id: crypto.randomUUID(),
    visitor: crypto.randomUUID(),
    session: crypto.randomUUID(),
    action: 'view',
    area: 'content',
    page: 'home',
    source: 'direct',
    device: 'mobile',
  };
}

test('Nginx lets the Worker serve the sitemap and set per-response indexing rules', async () => {
  const nginx = await readFile(
    new URL('system/nginx-google.conf.template', import.meta.url),
    'utf8',
  );
  assert.doesNotMatch(nginx, /(?:add_header|proxy_hide_header)\s+X-Robots-Tag|sitemap\\?\.xml/i);
  assert.match(
    nginx,
    /_owner\|signin-with-chatgpt\|signout-with-chatgpt\|callback\|readyz\|healthz/,
  );
});

test('VPS search and measurement default off and require explicit true flags', async (t) => {
  for (const environment of [
    undefined,
    { ...live, SEARCH_INDEXING: '1', MEASUREMENT_ENABLED: 'false' },
  ]) {
    const { send, dir } = await googleApp(t, environment);
    const page = await send('/');
    assert.match(page.headers['x-robots-tag'], /noindex/);
    assert.doesNotMatch(page.body, /google-site-verification|G-TEST123456/);
    assert.equal((await send('/sitemap.xml')).status, 404);
    assert.doesNotMatch((await send('/robots.txt')).body, /Sitemap:/);
    assert.equal((await send('/api/settings')).body.analyticsExcluded, true);
    await send('/api/measure', { method: 'POST', body: view() });
    assert.equal(eventCount(dir), 0);
  }
});

test('Indexing is limited to public pages on the trusted HTTPS domain', async (t) => {
  const { send } = await googleApp(t, { ...live, MEASUREMENT_ENABLED: 'false' });
  const page = await send('/');
  assert.equal(page.headers['x-robots-tag'], undefined);
  assert.ok(page.body.includes('content="' + live.GOOGLE_SITE_VERIFICATION + '"'));
  assert.ok(page.body.includes('rel="canonical" href="' + origin + '/"'));
  assert.ok((await send('/robots.txt')).body.includes('Sitemap: ' + origin + '/sitemap.xml'));
  const sitemap = await send('/sitemap.xml');
  assert.equal(sitemap.status, 200);
  assert.ok(sitemap.body.includes('<loc>' + origin + '/contacts</loc>'));
  assert.ok(!sitemap.body.includes('<loc>' + origin + '/admin'));
  for (const path of ['/admin', '/admin/invite', '/unknown', '/api/settings']) {
    assert.match((await send(path)).headers['x-robots-tag'], /noindex/);
  }
  assert.equal((await send('/api/settings')).body.analyticsExcluded, true);
});

test('A temporary search hold keeps listings visible while removing them from search', async (t) => {
  for (const hold of [true, false]) {
    const { send, dir } = await googleApp(t, { ...live, SEARCH_HOLD_LISTINGS: String(hold) });
    const id = crypto.randomUUID();
    const document = {
      options: { enabled: true, title: 'Акции', description: '' },
      items: [
        {
          id,
          title: 'Укладка',
          description: 'Скидка',
          archived: false,
          startDate: '',
          endDate: '',
          badge: '',
        },
      ],
    };
    const db = new DatabaseSync(join(dir, 'site.sqlite'));
    try {
      db.prepare(
        "INSERT INTO promotions(section, document, revision) VALUES ('promotions', ?, 1)",
      ).run(JSON.stringify(document));
    } finally {
      db.close();
    }
    const map = (await send('/sitemap.xml')).body;
    for (const path of ['/promotions', '/promotions/' + id]) {
      const page = await send(path);
      assert.equal(page.status, 200);
      assert.equal(/noindex/.test(page.headers['x-robots-tag']), hold);
      assert.equal(map.includes('<loc>' + origin + path + '</loc>'), !hold);
    }
    assert.ok(map.includes('<loc>' + origin + '/services</loc>'));
  }
});

test('Consented visits reach SQLite while privacy signals and cross-site requests are respected', async (t) => {
  const { send, dir } = await googleApp(t, { ...live, SEARCH_INDEXING: 'false' });
  const settings = (await send('/api/settings')).body;
  assert.equal(settings.analyticsExcluded, false);
  assert.equal(settings.googleAnalyticsId, live.GOOGLE_ANALYTICS_ID);
  const post = (headers, body = view()) => send('/api/measure', { method: 'POST', headers, body });
  assert.equal((await post({ 'sec-fetch-site': 'cross-site' })).status, 403);
  assert.equal((await post({ origin: 'https://other.example.test' })).status, 403);
  assert.equal((await post({}, { ...view(), consent: false })).status, 400);
  for (const headers of [
    { dnt: '1' },
    { 'sec-gpc': '1' },
    { 'user-agent': 'Googlebot/2.1' },
    { 'sec-purpose': 'prefetch' },
    { purpose: 'prerender' },
  ]) {
    const excluded = (await send('/api/settings', { headers })).body;
    assert.equal(excluded.analyticsExcluded, true);
    assert.equal(excluded.googleAnalyticsId, undefined);
    assert.doesNotMatch((await send('/', { headers })).body, /G-TEST123456/);
    assert.equal((await post(headers)).status, 204);
  }
  assert.equal(eventCount(dir), 0);
  const event = view();
  for (let i = 0; i < 2; i++) {
    assert.equal((await post({ 'sec-fetch-site': 'same-origin' }, event)).status, 204);
  }
  assert.equal(eventCount(dir), 1);
  assert.equal((await send('/sitemap.xml')).status, 404);
});

test('Malformed external IDs are ignored without disabling local measurement', async (t) => {
  const { send } = await googleApp(t, {
    ...live,
    GOOGLE_ANALYTICS_ID: 'G-INVALID"><script>',
    GOOGLE_SITE_VERIFICATION: 'example-site-verification"><script>',
  });
  assert.doesNotMatch((await send('/')).body, /google-site-verification|G-INVALID/);
  const settings = (await send('/api/settings')).body;
  assert.equal(settings.analyticsExcluded, false);
  assert.equal(settings.googleAnalyticsId, undefined);
});

test('Google admin listener serves the app without the preview login or Sites identity', async (t) => {
  const { send } = await googleApp(t);
  const page = await send('/admin');
  assert.equal(page.status, 200);
  assert.equal(page.headers['cross-origin-opener-policy'], 'same-origin-allow-popups');
  assert.match(page.body, /id="app"/);
  assert.doesNotMatch(page.body, /Код владельца/);
  for (const path of ['/_owner', '/signin-with-chatgpt', '/signout-with-chatgpt', '/callback']) {
    assert.equal((await send(path)).status, 404);
  }
  assert.equal((await send(me, { headers: { host: 'other.example.test' } })).status, 400);
  const anonymous = await send(me, {
    headers: {
      'oai-authenticated-user-id': '1',
      'oai-authenticated-user-email': google.email,
    },
  });
  assert.equal(anonymous.status, 401);
  const foreign = await send('/api/team/google', {
    method: 'POST',
    headers: { origin: 'https://other.example.test' },
    body: {},
  });
  assert.equal(foreign.status, 403);
});

test('Google owner can invite an administrator, revoke access and sign out through the VPS', async (t) => {
  const { send, dir } = await googleApp(t, live);
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const kid = 'vps-test';
  t.mock.method(globalThis, 'fetch', async (url) => {
    assert.equal(url, 'https://www.googleapis.com/oauth2/v3/certs');
    return Response.json({
      keys: [{ ...publicKey.export({ format: 'jwk' }), kid, alg: 'RS256', use: 'sig' }],
    });
  });
  const encode = (data) => Buffer.from(JSON.stringify(data)).toString('base64url');
  async function login(email, sub, token) {
    const { body, cookies } = await send('/api/team/login');
    assert.equal(body.googleOnly, true);
    assert.equal(body.clientId, google.clientId);
    assert.match(body.nonce, /^[a-f0-9]{64}$/);
    assert.match(cookies[0], /^__Host-molodost-google-challenge=.*; Secure; HttpOnly/);
    const iat = Math.floor(Date.now() / 1000);
    const payload = {
      iss: 'https://accounts.google.com',
      aud: body.clientId,
      nonce: body.nonce,
      iat,
      exp: iat + 900,
      sub,
      email,
      email_verified: true,
    };
    const unsigned = encode({ kid, alg: 'RS256' }) + '.' + encode(payload);
    const credential =
      unsigned + '.' + sign('sha256', Buffer.from(unsigned), privateKey).toString('base64url');
    return send('/api/team/google', {
      method: 'POST',
      cookie: cookies[0].split(';')[0],
      body: { credential, token },
    });
  }
  function session(result, role) {
    assert.equal(result.status, 200);
    assert.equal(result.body.role, role);
    const cookie = result.cookies.find((c) => c.startsWith('__Host-molodost-google='));
    assert.match(cookie, /; Secure; HttpOnly; SameSite=Lax; Max-Age=[1-9]/);
    return cookie.split(';')[0];
  }
  const employee = 'employee@gmail.com';
  assert.equal((await login(employee, 'staff')).status, 403);
  const owner = session(await login(google.email, 'owner'), 'owner');
  assert.equal((await send(me, { cookie: owner })).body.provider, 'google');
  assert.equal((await login(google.email, 'different-owner')).status, 403);
  const invite = await send(team + '/invites', {
    method: 'POST',
    cookie: owner,
    body: { role: 'admin', hours: 48, email: employee },
  });
  assert.equal(invite.status, 200);
  const url = new URL(invite.body.url);
  assert.equal(url.origin + url.pathname, origin + '/admin/invite');
  const token = url.hash.slice(1);
  assert.match(token, /^[a-f0-9]{64}$/);
  const staff = session(await login(employee, 'staff', token), 'admin');
  for (const cookie of [owner, staff]) {
    assert.equal((await send('/api/settings', { cookie })).body.analyticsExcluded, true);
    assert.doesNotMatch((await send('/', { cookie })).body, /G-TEST123456/);
    await send('/api/measure', { method: 'POST', cookie, body: view() });
  }
  assert.equal(eventCount(dir), 0);
  const profile = (await send(me, { cookie: staff })).body;
  assert.equal(profile.role, 'admin');
  assert.equal((await send(team, { cookie: staff })).status, 403);
  const block = await send(team + '/members/' + profile.id, {
    method: 'PATCH',
    cookie: owner,
    body: { isActive: false },
  });
  assert.equal(block.status, 204);
  assert.equal((await send(me, { cookie: staff })).status, 401);
  const out = await send('/api/team/logout', { method: 'POST', cookie: owner });
  assert.equal(out.status, 204);
  assert.equal((await send(me, { cookie: owner })).status, 401);
});
