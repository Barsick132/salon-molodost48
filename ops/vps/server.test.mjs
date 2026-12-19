import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from './server.mjs';

test('Private VPS preview uses the published Worker, isolates requests and checks owner login', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'molodost-http-'));
  const server = await createApp({ dir, ownerCode: 'example'.repeat(8) });
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await rm(dir, { recursive: true, force: true });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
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
