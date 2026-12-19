import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../../../sites/app';
import { authorize } from '../../../sites/team-access';
import {
  googleClient,
  googleChallenge,
  googleLogin,
  googleLogout,
  googleMember,
} from '../../../sites/team-google';
import { fixture, identity, origin, owner, tokenOf } from './team-fixture';

const seconds = () => Math.floor(Date.now() / 1000);
const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
const kid = 'unit-test';
let pair: CryptoKeyPair;
let key: JsonWebKey;
beforeAll(async () => {
  pair = await crypto.subtle.generateKey(
    {
      name: 'RSASSA-PKCS1-v1_5',
      hash: 'SHA-256',
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
    },
    true,
    ['sign', 'verify'],
  );
  key = await crypto.subtle.exportKey('jwk', pair.publicKey);
});

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      expect(url).toBe('https://www.googleapis.com/oauth2/v3/certs');
      return Response.json(
        { keys: [{ ...key, kid, use: 'sig' }] },
        { headers: { 'cache-control': 'public, max-age=300' } },
      );
    }),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function challenge(env: Env) {
  const response = await googleChallenge(env);
  const { nonce, clientId } = await response.json();
  const setCookie = response.headers.getSetCookie()[0]!;
  const cookie = setCookie.split(';')[0]!;
  const sign = async (extra: Record<string, unknown> = {}, algorithm = 'RS256') => {
    const payload = {
      iss: 'https://accounts.google.com',
      aud: clientId,
      iat: seconds(),
      exp: seconds() + 900,
      nonce,
      sub: 'abc123',
      email: identity.email,
      email_verified: true,
      name: 'Мария',
      ...extra,
    };
    const unsigned = encode({ kid, alg: algorithm }) + '.' + encode(payload);
    const bytes = await crypto.subtle.sign(
      'RSASSA-PKCS1-v1_5',
      pair.privateKey,
      new TextEncoder().encode(unsigned),
    );
    return unsigned + '.' + Buffer.from(bytes).toString('base64url');
  };
  function post(credential: string, token?: string, header = cookie) {
    // Happy DOM strips Cookie from browser-created requests. At the Worker
    // boundary the platform has already attached the host cookie.
    const request = new Request(origin + '/api/team/google', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ credential, token }),
    });
    request.headers.set('cookie', header);
    return googleLogin(request, env);
  }
  return { setCookie, cookie, nonce, sign, post };
}

function session(response: Response) {
  const cookie = response.headers
    .getSetCookie()
    .find((c) => c.startsWith('__Host-molodost-google='))!;
  expect(cookie).toMatch(/Path=\/; Secure; HttpOnly; SameSite=Lax; Max-Age=[1-9]/);
  expect(cookie).not.toContain('Domain=');
  const request = new Request(origin + '/api/admin/auth/me');
  request.headers.set('cookie', cookie.split(';')[0]!);
  return request;
}

const gmail = 'salon.owner@gmail.com';
function vps() {
  const data = fixture();
  data.env.VPS_GOOGLE_ONLY = true;
  data.env.ADMIN_EMAIL = ' Salon.Owner@Gmail.com ';
  data.db.exec(
    'CREATE TABLE vps_google_owner (slot INTEGER PRIMARY KEY CHECK(slot=1), email TEXT NOT NULL, subject TEXT NOT NULL UNIQUE)',
  );
  return data;
}

describe('Google owner sign-in on the VPS', () => {
  it('never offers this mode on Sites or grants ownership to a non-Gmail identity', async () => {
    const { env } = fixture();
    env.ADMIN_EMAIL = gmail;
    expect(await (await googleChallenge(env)).json()).not.toHaveProperty('googleOnly');
    const sites = await challenge(env);
    await expect(sites.post(await sites.sign({ email: gmail }))).rejects.toMatchObject({
      status: 403,
    });
    env.VPS_GOOGLE_ONLY = true;
    env.ADMIN_EMAIL = 'salon@gmail.com.example.org';
    const external = await challenge(env);
    await expect(
      external.post(await external.sign({ email: env.ADMIN_EMAIL })),
    ).rejects.toMatchObject({
      status: 403,
    });
    env.GOOGLE_CLIENT_ID = undefined;
    await expect(googleChallenge(env)).rejects.toMatchObject({ status: 503 });
  });

  it('binds only a verified owner without an invitation and never promotes the invited employee', async () => {
    const { env, create, db } = vps();
    const token = tokenOf(await create());
    expect(await (await googleChallenge(env)).json()).toMatchObject({ googleOnly: true });
    const invalid = await challenge(env);
    await expect(
      invalid.post(await invalid.sign({ email: gmail, email_verified: false })),
    ).rejects.toMatchObject({ status: 401 });
    const invited = await challenge(env);
    await expect(invited.post(await invited.sign({ email: gmail }), token)).rejects.toMatchObject({
      status: 403,
    });
    const other = await challenge(env);
    await expect(other.post(await other.sign({ email: 'other@gmail.com' }))).rejects.toMatchObject({
      status: 403,
    });
    expect(db.prepare('SELECT * FROM vps_google_owner').get()).toBeUndefined();

    const start = await challenge(env);
    const credential = await start.sign({ email: gmail.toUpperCase(), sub: 'owner-1' });
    const result = await start.post(credential);
    expect(await result.json()).toEqual({ role: 'owner' });
    const request = session(result);
    expect(await authorize(request, env, '/api/admin/team')).toMatchObject({
      provider: 'google',
      user: { email: gmail, role: 'owner', isActive: true },
    });
    expect(db.prepare('SELECT * FROM vps_google_owner').get()).toMatchObject({
      email: gmail,
      subject: 'google:owner-1',
    });
    await expect(start.post(credential)).rejects.toMatchObject({ status: 401 });
    const employee = await challenge(env);
    const staff = session(await employee.post(await employee.sign(), token));
    expect(await googleMember(staff, env)).toMatchObject({ role: 'editor' });
    await expect(authorize(staff, env, '/api/admin/team')).rejects.toMatchObject({ status: 403 });
    await googleLogout(request, env);
    expect(await googleMember(request, env)).toBeNull();
    const retry = await challenge(env);
    const next = session(await retry.post(await retry.sign({ email: gmail, sub: 'owner-1' })));
    expect((await googleMember(next, env))?.role).toBe('owner');
  });

  it('pins a single subject at first login and rechecks the binding and configuration on every request', async () => {
    const { env, db } = vps();
    const attempt = async (sub: string) => {
      const login = await challenge(env);
      return login.post(await login.sign({ email: gmail, sub, exp: seconds() + 120 }));
    };
    const results = await Promise.allSettled([attempt('owner-1'), attempt('owner-2')]);
    const success = results.filter((item) => item.status === 'fulfilled');
    expect(success).toHaveLength(1);
    expect(results.find((item) => item.status === 'rejected')).toMatchObject({
      reason: { status: 403 },
    });
    const request = session(success[0]!.value);
    expect(await googleMember(request, env)).toMatchObject({ role: 'owner' });
    await expect(attempt('different')).rejects.toMatchObject({ status: 403 });
    for (const changes of [
      { VPS_GOOGLE_ONLY: false },
      { ADMIN_EMAIL: 'other@gmail.com' },
      { GOOGLE_CLIENT_ID: 'other.apps.googleusercontent.com' },
    ])
      expect(await googleMember(request, { ...env, ...changes })).toBeNull();
    db.exec("UPDATE vps_google_owner SET subject='google:changed'");
    expect(await googleMember(request, env)).toBeNull();
    const expiring = session(await attempt('changed'));
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 121000);
    expect(await googleMember(expiring, env)).toBeNull();
  });
});

describe('Google sign-in for invited team members', () => {
  it('only issues a nonce for a configured Google web client', async () => {
    const { env } = fixture();
    expect(googleClient(env)).toBe(env.GOOGLE_CLIENT_ID);
    for (const id of [undefined, 'invalid', '123.apps.googleusercontent.com.example.org']) {
      env.GOOGLE_CLIENT_ID = id;
      expect(googleClient(env)).toBeUndefined();
      const response = await googleChallenge(env);
      expect(response.headers.has('set-cookie')).toBe(false);
      expect(await response.json()).toEqual({});
      expect(await googleMember(new Request(origin), env)).toBeNull();
    }
    expect(await (await googleChallenge(env, identity.email)).json()).toEqual({
      email: identity.email,
    });
  });

  it('requires a signed, verified credential for the current origin challenge', async () => {
    const { env, create, overview } = fixture();
    const token = tokenOf(await create());
    const { sign, post, nonce, setCookie, cookie } = await challenge(env);
    expect(setCookie).toMatch(/^__Host-.*; Path=\/; Secure; HttpOnly; SameSite=Lax; Max-Age=600$/);
    expect(setCookie).not.toContain(nonce);
    for (const invalid of [
      { aud: 'wrong' },
      { azp: 'wrong' },
      { iss: 'wrong' },
      { email_verified: false },
      { email_verified: 'true' },
      { sub: '' },
      { nonce: 'wrong' },
      { exp: seconds() - 1 },
      { iat: seconds() + 300 },
      { nbf: seconds() + 300 },
    ])
      await expect(post(await sign(invalid), token)).rejects.toMatchObject({ status: 401 });
    await expect(post(await sign({}, 'none'), token)).rejects.toMatchObject({ status: 401 });
    const valid = await sign();
    const parts = valid.split('.');
    const other = await sign({ name: 'Changed' });
    parts[2] = other.split('.')[2]!;
    await expect(post(parts.join('.'), token)).rejects.toMatchObject({ status: 401 });
    await expect(post(valid, token, '')).rejects.toMatchObject({ status: 401 });
    await expect(post(valid, token, (await challenge(env)).cookie)).rejects.toMatchObject({
      status: 401,
    });
    await expect(post(valid, token, cookie + '; ' + cookie)).rejects.toMatchObject({ status: 401 });
    expect((await overview()).invitations[0]?.status).toBe('pending');
  });

  it('rejects the owner, other recipients and uninvited accounts without burning the invitation', async () => {
    const { env, create, overview } = fixture();
    const token = tokenOf(await create());
    for (const email of ['other@example.org', owner.email]) {
      const { post, sign } = await challenge(env);
      await expect(post(await sign({ email }), token)).rejects.toMatchObject({ status: 403 });
    }
    const { post, sign } = await challenge(env);
    await expect(post(await sign())).rejects.toMatchObject({ status: 403 });
    expect((await overview()).invitations[0]?.status).toBe('pending');
  });

  it('keeps no raw token, denies replay after logout and signs in again by stable subject', async () => {
    const { env, db, create } = fixture();
    const { post, sign, nonce } = await challenge(env);
    const token = tokenOf(await create());
    const credential = await sign();
    const response = await post(credential, token);
    expect(await response.json()).toEqual({ role: 'editor' });
    const request = session(response);
    expect(await googleMember(request, env, true)).toMatchObject({
      displayName: 'Мария',
      role: 'editor',
    });
    const saved = JSON.stringify(db.prepare('SELECT * FROM team_google_logins').all());
    expect(saved).not.toContain(credential);
    expect(saved).not.toContain(nonce);
    expect(saved).not.toContain(request.headers.get('cookie')!.split('=')[1]);
    expect(
      (await googleLogout(request, env)).headers
        .getSetCookie()
        .every((c) => c.includes('Max-Age=0')),
    ).toBe(true);
    expect(await googleMember(request, env)).toBeNull();
    await expect(post(credential)).rejects.toMatchObject({ status: 401 });
    const wrong = await challenge(env);
    await expect(wrong.post(await wrong.sign({ sub: 'other' }))).rejects.toMatchObject({
      status: 403,
    });
    const returning = await challenge(env);
    const response2 = await returning.post(await returning.sign({ iss: 'accounts.google.com' }));
    expect((await googleMember(session(response2), env))?.email).toBe(identity.email);
  });

  it('rejects revoked and expired sessions even after unblocking, and reflects role changes', async () => {
    const { env, create, action } = fixture();
    const { post, sign } = await challenge(env);
    const request = session(await post(await sign(), tokenOf(await create())));
    const path = '/members/' + (await googleMember(request, env))!.id;
    await action(path, 'PATCH', { role: 'analyst' });
    expect((await googleMember(request, env))?.role).toBe('analyst');
    await action(path, 'PATCH', { isActive: false });
    expect(await googleMember(request, env)).toBeNull();
    const blocked = await challenge(env);
    await expect(blocked.post(await blocked.sign())).rejects.toMatchObject({ status: 403 });
    await action(path, 'PATCH', { isActive: true });
    expect(await googleMember(request, env)).toBeNull();
    const next = await challenge(env);
    const fresh = session(await next.post(await next.sign({ exp: seconds() + 30 })));
    expect((await googleMember(fresh, env))?.role).toBe('analyst');
    expect(
      await googleMember(fresh, { ...env, GOOGLE_CLIENT_ID: 'other.apps.googleusercontent.com' }),
    ).toBeNull();
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 31000);
    expect(await googleMember(fresh, env)).toBeNull();
  });

  it('reserves a challenge once during parallel logins and rotates cached keys on expiry', async () => {
    const { env, create } = fixture();
    const base = Date.now() + 172800000;
    const now = vi.spyOn(Date, 'now').mockReturnValue(base);
    const start = await challenge(env);
    await start.post(await start.sign(), tokenOf(await create()));
    const next = await challenge(env);
    const credential = await next.sign();
    const results = await Promise.allSettled([next.post(credential), next.post(credential)]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.find((r) => r.status === 'rejected')).toMatchObject({ reason: { status: 401 } });
    expect(fetch).toHaveBeenCalledTimes(1);
    now.mockReturnValue(base + 301000);
    const rotated = await challenge(env);
    await rotated.post(await rotated.sign());
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('fails closed on expired challenges and on a Google key service outage', async () => {
    const { env, create, overview } = fixture();
    const original = await challenge(env);
    const token = tokenOf(await create());
    const credential = await original.sign();
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 86401000);
    await expect(original.post(credential, token)).rejects.toMatchObject({ status: 401 });
    const fresh = await challenge(env);
    vi.mocked(fetch).mockRejectedValueOnce(new Error('offline'));
    await expect(fresh.post(await fresh.sign(), token)).rejects.toMatchObject({ status: 503 });
    expect((await overview()).invitations[0]?.status).toBe('pending');
  });
});
