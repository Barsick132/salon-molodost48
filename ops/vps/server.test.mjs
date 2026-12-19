import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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
  return server.address().port;
}

test('Private VPS preview uses the published Worker, isolates requests and checks owner login', async (t) => {
  const port = await startApp(t, { ownerCode: 'example'.repeat(8) });
  const base = 'http://127.0.0.1:' + port;
  const get = (p, init = {}) => fetch(base + p, { redirect: 'manual', ...init });
  const page = await get('/');
  assert.match(await page.text(), /Молодость/i);
  assert.match(page.headers.get('x-robots-tag'), /noindex/);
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
async function googleApp(t) {
  const port = await startApp(t, { origin, google });
  return async (path, { method = 'GET', headers, body, cookie } = {}) => {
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
  };
}

test('Google admin listener serves the app without the preview login or Sites identity', async (t) => {
  const send = await googleApp(t);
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
  const send = await googleApp(t);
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
