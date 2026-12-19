import type { TeamMember } from '@molodost/shared';
import type { Env } from './app';
import { HttpError, json, readJson } from './http';
import { googleClient } from './google-client';
import { acceptInvite, digest, findMember, randomSecret, type Identity } from './team';

export { googleClient };

const challengeName = '__Host-molodost-google-challenge';
const sessionName = '__Host-molodost-google';
const challengeTtl = 600;
const seconds = () => Math.floor(Date.now() / 1000);
const unauthorized = () =>
  new HttpError(
    401,
    'invalid_google',
    'Не удалось подтвердить вход. Войдите через Google ещё раз.',
  );
const forbidden = () =>
  new HttpError(403, 'not_invited', 'Доступ к команде для этого аккаунта закрыт.');

function getCookie(request: Request, name: string) {
  const values = request.headers
    .get('cookie')
    ?.split(';')
    .map((s) => s.trim())
    .filter((s) => s.startsWith(name + '='));
  return values?.length === 1 ? values[0]!.slice(name.length + 1) : undefined;
}

function cookie(response: Response, name: string, value = '', maxAge = 0) {
  response.headers.append(
    'Set-Cookie',
    name + '=' + value + '; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=' + maxAge,
  );
}

// Keep the challenge secret in a host-only cookie. Only its digest is exposed
// to the sign-in widget, and the signed timestamp limits its server lifetime.
export async function googleChallenge(env: Env, email?: string) {
  const clientId = googleClient(env);
  const googleOnly = env.VPS_GOOGLE_ONLY === true;
  if (googleOnly && !clientId)
    throw new HttpError(503, 'google_unavailable', 'Вход через Google пока не настроен.');
  if (!clientId) return json({ email });
  const secret = seconds() + '.' + randomSecret();
  const response = json({
    ...(googleOnly ? { googleOnly: true } : { email }),
    clientId,
    nonce: await digest(secret),
  });
  cookie(response, challengeName, secret, challengeTtl);
  return response;
}

const certUrl = 'https://www.googleapis.com/oauth2/v3/certs';
type PublicKey = JsonWebKey & { kid: string };
let cached: { keys: PublicKey[]; until: number; refreshed: number } | undefined;

async function keyFor(kid: string) {
  // The fixed Google endpoint is the sole source of verification keys. Refresh
  // on rotation, bounding additional requests for unknown key identifiers.
  const now = seconds();
  if (
    !cached ||
    now < cached.refreshed ||
    now >= cached.until ||
    (now - cached.refreshed >= 60 && !cached.keys.some((k) => k.kid === kid))
  ) {
    try {
      const response = await fetch(certUrl, {
        redirect: 'error',
        signal: AbortSignal.timeout(5000),
      });
      if (!response.ok) throw Error();
      const { keys } = (await response.json()) as { keys: PublicKey[] };
      if (!Array.isArray(keys) || !keys.length) throw Error();
      const ttl = Number(
        response.headers.get('cache-control')?.match(/\bmax-age=(\d+)/i)?.[1] ?? 0,
      );
      const age = Number(response.headers.get('age')) || 0;
      cached = { keys, refreshed: now, until: now + Math.max(0, Math.min(86400, ttl - age)) };
    } catch {
      throw new HttpError(
        503,
        'google_unavailable',
        'Google временно недоступен. Попробуйте позже.',
      );
    }
  }
  const key = cached.keys.find(
    (k) => k.kid === kid && k.kty === 'RSA' && k.alg === 'RS256' && k.use === 'sig',
  );
  if (!key) throw unauthorized();
  return crypto.subtle.importKey(
    'jwk',
    key,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['verify'],
  );
}

function decode(encoded: string) {
  if (!/^[\w-]+$/.test(encoded)) throw unauthorized();
  const base64 = encoded.replace(/-/g, '+').replace(/_/g, '/');
  const text = atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '='));
  return Uint8Array.from(text, (c) => c.charCodeAt(0));
}
function segment(encoded: string): Record<string, unknown> {
  const parsed: unknown = JSON.parse(
    new TextDecoder('utf-8', { fatal: true }).decode(decode(encoded)),
  );
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw unauthorized();
  return parsed as Record<string, unknown>;
}

async function verify(credential: string, clientId: string, nonce: string, issued: number) {
  try {
    const parts = credential.split('.');
    const [header, payload, signature] = parts;
    if (parts.length !== 3 || !header || !payload || !signature) throw unauthorized();
    const { kid, alg } = segment(header);
    const claims = segment(payload);
    const { iss, aud, azp, sub, exp, iat, nbf, email, email_verified, name } = claims;
    const now = seconds();
    if (
      alg !== 'RS256' ||
      typeof kid !== 'string' ||
      !/^[\w-]{1,128}$/.test(kid) ||
      (iss !== 'https://accounts.google.com' && iss !== 'accounts.google.com') ||
      aud !== clientId ||
      (azp !== undefined && azp !== clientId) ||
      claims.nonce !== nonce ||
      typeof sub !== 'string' ||
      !sub.trim() ||
      sub.length > 255 ||
      typeof email !== 'string' ||
      !email.trim() ||
      email_verified !== true ||
      typeof iat !== 'number' ||
      !Number.isSafeInteger(iat) ||
      iat > now + 60 ||
      iat < issued - 60 ||
      (nbf !== undefined && (typeof nbf !== 'number' || nbf > now)) ||
      typeof exp !== 'number' ||
      !Number.isSafeInteger(exp) ||
      exp <= now ||
      exp <= iat
    )
      throw unauthorized();
    const valid = await crypto.subtle.verify(
      'RSASSA-PKCS1-v1_5',
      await keyFor(kid),
      decode(signature),
      new TextEncoder().encode(header + '.' + payload),
    );
    if (!valid) throw unauthorized();
    return {
      exp,
      identity: {
        id: 'google:' + sub,
        email: email.trim().toLowerCase(),
        displayName: typeof name === 'string' ? name : '',
      },
    };
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw unauthorized();
  }
}

// Only Google is authoritative for the initial Gmail binding. Later logins
// also require the exact provider subject pinned on this VPS.
function ownerEmail(env: Env) {
  const email = env.ADMIN_EMAIL?.trim().toLowerCase();
  return env.VPS_GOOGLE_ONLY === true && email && /^[a-z0-9.]+@gmail\.com$/.test(email)
    ? email
    : undefined;
}

async function bindOwnerSession(
  env: Env,
  identity: Identity,
  nonceHash: string,
  sessionHash: string,
) {
  // A single-row primary key serializes first sign-ins. A conflicting
  // identity can neither replace the binding nor activate its session.
  const [, activated] = await env.DB.batch([
    env.DB.prepare(
      'INSERT INTO vps_google_owner (slot,email,subject) VALUES (1,?,?) ON CONFLICT(slot) DO NOTHING',
    ).bind(identity.email, identity.id),
    env.DB.prepare(
      'UPDATE team_google_logins SET session_hash=?, member_id=?, auth_epoch=NULL ' +
        'WHERE nonce_hash=? AND expires_at>? AND EXISTS ' +
        '(SELECT 1 FROM vps_google_owner WHERE slot=1 AND email=? AND subject=?)',
    ).bind(sessionHash, identity.id, nonceHash, seconds(), identity.email, identity.id),
  ]);
  if ((activated as { meta: { changes: number } }).meta.changes !== 1) throw forbidden();
}

export async function googleLogin(request: Request, env: Env) {
  const clientId = googleClient(env);
  if (!clientId) throw forbidden();
  const secret = getCookie(request, challengeName);
  if (!secret || !/^\d{10}\.[\da-f]{64}$/.test(secret)) throw unauthorized();
  const issued = Number(secret.split('.')[0]);
  if (issued > seconds() || issued + challengeTtl <= seconds()) throw unauthorized();
  const body = await readJson(request, 16384);
  if (
    !body ||
    typeof body !== 'object' ||
    !('credential' in body) ||
    typeof body.credential !== 'string'
  )
    throw unauthorized();
  const token = 'token' in body ? body.token : undefined;
  if (token !== undefined && typeof token !== 'string') throw unauthorized();
  const nonce = await digest(secret);
  const { identity, exp } = await verify(body.credential, clientId, nonce, issued);
  const owner = identity.email === env.ADMIN_EMAIL?.trim().toLowerCase();
  if (owner && (token !== undefined || identity.email !== ownerEmail(env))) throw forbidden();

  // Consume just once, even if two sign-in requests arrive together. Failures
  // never grant access. Tombstones survive logout until the challenge expires.
  const now = seconds();
  const expiry = Math.min(exp, now + 3600);
  if (expiry <= now || issued + challengeTtl <= now) throw unauthorized();
  const nonceHash = await digest(nonce);
  const [reserved] = await env.DB.batch([
    env.DB.prepare(
      'INSERT OR IGNORE INTO team_google_logins (nonce_hash,expires_at,client_id) VALUES (?,?,?)',
    ).bind(nonceHash, expiry, clientId),
    env.DB.prepare('DELETE FROM team_google_logins WHERE expires_at <= ?').bind(now - challengeTtl),
  ]);
  if ((reserved as { meta: { changes: number } }).meta.changes !== 1) throw unauthorized();

  const session = randomSecret();
  const sessionHash = await digest(session);
  let role: TeamMember['role'];
  if (owner) {
    await bindOwnerSession(env, identity, nonceHash, sessionHash);
    role = 'owner';
  } else {
    role = await bindMemberSession(env, identity, token, nonceHash, sessionHash);
  }
  const remaining = expiry - seconds();
  if (remaining <= 0) throw unauthorized();
  const response = json({ role });
  cookie(response, challengeName);
  cookie(response, sessionName, session, remaining);
  return response;
}

async function bindMemberSession(
  env: Env,
  identity: Identity,
  token: string | undefined,
  nonceHash: string,
  sessionHash: string,
) {
  const account =
    token === undefined
      ? await findMember(env, identity, true)
      : await acceptInvite(env, identity, token);
  if (
    !account?.authEpoch ||
    account.role === 'owner' ||
    account.email === env.ADMIN_EMAIL?.trim().toLowerCase()
  )
    throw forbidden();
  const result = await env.DB.prepare(
    'UPDATE team_google_logins SET session_hash=?, member_id=?, auth_epoch=? WHERE nonce_hash=? AND expires_at>? ' +
      'AND EXISTS (SELECT 1 FROM team_memberships WHERE id=? AND active=1 AND auth_epoch=?)',
  )
    .bind(
      sessionHash,
      account.id,
      account.authEpoch,
      nonceHash,
      seconds(),
      account.id,
      account.authEpoch,
    )
    .run();
  if (result.meta.changes !== 1) throw unauthorized();
  return account.role;
}

async function sessionKey(request: Request) {
  const value = getCookie(request, sessionName);
  return value && /^[a-f0-9]{64}$/.test(value) ? digest(value) : null;
}

// Session rows only identify the member. Current permissions and blocking
// status are taken from membership data on every authorized request.
export async function googleMember(
  request: Request,
  env: Env,
  touch = false,
): Promise<TeamMember | null> {
  const clientId = googleClient(env);
  if (!clientId) return null;
  const key = await sessionKey(request);
  if (!key) return null;
  const email = ownerEmail(env);
  if (email) {
    // Member epochs are NOT NULL, so owner and member sessions cannot overlap.
    const owner = await env.DB.prepare(
      'SELECT o.subject AS id FROM team_google_logins AS s ' +
        'JOIN vps_google_owner AS o ON o.slot=1 AND o.subject=s.member_id ' +
        'WHERE s.auth_epoch IS NULL AND s.session_hash=? AND s.client_id=? AND s.expires_at>? AND o.email=?',
    )
      .bind(key, clientId, seconds(), email)
      .first<{ id: string }>();
    if (owner)
      return {
        id: owner.id,
        email,
        displayName: email.split('@')[0]!,
        role: 'owner',
        isActive: true,
        createdAt: '',
        lastLoginAt: null,
      };
  }
  const account = await env.DB.prepare(
    'SELECT m.id,m.email,m.display_name AS displayName,m.role,m.last_login AS lastLoginAt,m.accepted_at AS createdAt ' +
      'FROM team_google_logins AS s JOIN team_memberships AS m ON m.id=s.member_id AND m.auth_epoch=s.auth_epoch ' +
      "WHERE s.session_hash=? AND s.client_id=? AND s.expires_at>? AND m.active=1 AND m.provider='google' AND m.email<>?",
  )
    .bind(key, clientId, seconds(), env.ADMIN_EMAIL?.trim().toLowerCase() ?? '')
    .first<Omit<TeamMember, 'isActive'>>();
  if (!account) return null;
  if (touch) {
    account.lastLoginAt = new Date().toISOString();
    await env.DB.prepare('UPDATE team_memberships SET last_login = ? WHERE id=? AND active=1')
      .bind(account.lastLoginAt, account.id)
      .run();
  }
  return { ...account, isActive: true };
}

export async function googleLogout(request: Request, env: Env) {
  const key = await sessionKey(request);
  if (key)
    await env.DB.prepare(
      'UPDATE team_google_logins SET session_hash=NULL,member_id=NULL,auth_epoch=NULL WHERE session_hash=?',
    )
      .bind(key)
      .run();
  const response = json(undefined);
  cookie(response, sessionName);
  cookie(response, challengeName);
  return response;
}
