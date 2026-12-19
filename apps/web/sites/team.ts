import {
  AdminUser,
  teamRoleLabels,
  type InviteResult,
  type MemberRole,
  type TeamAudit,
  type TeamInvite,
  type TeamMember,
  type TeamOverview,
} from '@molodost/shared';
import type { Env } from './app';
import { HttpError, json, readJson } from './http';
import type { Database } from './storage';
import { googleClient } from './google-client';
import { delivery, sendInvite } from './team-mail';

// The caller supplies a verified, provider-prefixed subject. Email is only used
// for matching invitations. It must never restore a membership on its own.
export interface Identity {
  id: string;
  email: string;
  displayName: string;
}

const provider = (env: Env) => (googleClient(env) ? 'google' : 'sites');
const lower = (email: string) => email.trim().toLowerCase();
const validRole = (role: unknown): role is MemberRole =>
  role === 'admin' || role === 'analyst' || role === 'editor';
const invalid = () => new HttpError(400, 'invalid', 'Проверьте адрес, роль и срок приглашения.');
const conflict = () =>
  new HttpError(
    409,
    'conflict',
    'Данные команды изменились. Обновите список и повторите действие.',
  );
const unavailable = () =>
  new HttpError(
    403,
    'invalid_invite',
    'Приглашение недействительно или предназначено для другой почты.',
  );

function hex(bytes: Uint8Array) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export const randomSecret = () => hex(crypto.getRandomValues(new Uint8Array(32)));

export async function digest(token: string) {
  return hex(
    new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))),
  );
}

export async function audit(env: Env, actor: string, description: string) {
  await env.DB.prepare('INSERT INTO team_audit (id,actor,description,created_at) VALUES (?,?,?,?)')
    .bind(crypto.randomUUID(), actor, description, new Date().toISOString())
    .run();
}

// Both statements commit together. A conditional update that matched no rows
// will not write a misleading audit entry, even for simultaneous accept/revoke.
async function change(
  env: Env,
  actor: string,
  action: string,
  mutation: (event: string) => ReturnType<Database['prepare']>,
  failure = conflict(),
) {
  const event = crypto.randomUUID();
  const [result] = await env.DB.batch([
    mutation(event),
    env.DB.prepare(
      'INSERT INTO team_audit (id,actor,description,created_at) ' +
        'SELECT event_id, ?, ? || email, ? FROM team_memberships WHERE event_id = ?',
    ).bind(actor, action + ' · ', new Date().toISOString(), event),
  ]);
  if ((result as { meta: { changes: number } }).meta.changes !== 1) throw failure;
}

type MemberRow = Omit<TeamMember, 'isActive'> & { isActive: number };
const memberFields =
  'id,email,role,active AS isActive,display_name AS displayName,' +
  'last_login AS lastLoginAt,accepted_at AS createdAt';
const member = (row: MemberRow): TeamMember => ({ ...row, isActive: Boolean(row.isActive) });

export async function findMember(
  env: Env,
  identity: Identity,
  touch = false,
): Promise<TeamMember | null> {
  if (!identity.id) return null;
  if (touch) {
    await env.DB.prepare(
      'UPDATE team_memberships SET last_login = ? WHERE subject = ? AND active = 1',
    )
      .bind(new Date().toISOString(), identity.id)
      .run();
  }
  const row = await env.DB.prepare(
    'SELECT ' +
      memberFields +
      ',auth_epoch AS authEpoch FROM team_memberships WHERE subject = ? AND active = 1',
  )
    .bind(identity.id)
    .first<MemberRow>();
  return row ? member(row) : null;
}

export async function acceptInvite(
  env: Env,
  identity: Identity,
  token: string,
): Promise<TeamMember> {
  const email = lower(identity.email);
  if (
    !identity.id ||
    !email ||
    email === lower(env.ADMIN_EMAIL ?? '') ||
    typeof token !== 'string' ||
    !/^[0-9a-f]{64}$/.test(token)
  )
    throw unavailable();
  const hash = await digest(token);
  const now = new Date().toISOString();
  await change(
    env,
    email,
    'Принято приглашение',
    (event) =>
      env.DB.prepare(
        'UPDATE OR IGNORE team_memberships SET token_hash = NULL, subject = ?, display_name = ?, ' +
          'invited_role = role, active = 1, accepted_at = ?, last_login = ?, event_id = ? ' +
          'WHERE token_hash = ? AND email = ? AND provider = ? AND subject IS NULL AND revoked_at IS NULL AND expires_at > ?',
      ).bind(
        identity.id,
        identity.displayName.trim().slice(0, 80) || email,
        now,
        now,
        event,
        hash,
        email,
        identity.id.split(':', 1)[0] ?? '',
        now,
      ),
    unavailable(),
  );
  const saved = await findMember(env, identity);
  if (!saved) throw unavailable();
  return saved;
}

async function overview(env: Env, owner: TeamMember): Promise<TeamOverview> {
  const [members, invites, log] = await Promise.all([
    env.DB.prepare(
      'SELECT ' +
        memberFields +
        ' FROM team_memberships WHERE subject IS NOT NULL ORDER BY accepted_at DESC',
    ).all<MemberRow>(),
    env.DB.prepare(
      'SELECT id,email,coalesce(invited_role,role) AS role,expires_at AS expiresAt,invited_at AS createdAt, ' +
        "CASE WHEN revoked_at IS NOT NULL THEN 'revoked' WHEN subject IS NOT NULL THEN 'accepted' " +
        "WHEN expires_at <= ? THEN 'expired' ELSE 'pending' END AS status " +
        'FROM team_memberships ORDER BY invited_at DESC',
    )
      .bind(new Date().toISOString())
      .all<TeamInvite>(),
    env.DB.prepare(
      'SELECT id,actor,description,created_at AS createdAt FROM team_audit ORDER BY created_at DESC, rowid DESC LIMIT 100',
    ).all<TeamAudit>(),
  ]);
  return {
    ...(env.VPS_PRIVATE_PREVIEW === true ? { canInvite: false } : {}),
    members: [owner, ...members.results.map(member)],
    invitations: invites.results,
    audit: log.results,
    login: provider(env),
    delivery: delivery(env),
  };
}

type Details = { email: string; role: MemberRole; hours: number };
type Pending = Details & { event_id: string };

async function details(request: Request): Promise<Details> {
  const body = await readJson(request, 2048);
  if (
    !body ||
    typeof body !== 'object' ||
    !('email' in body) ||
    typeof body.email !== 'string' ||
    !('role' in body) ||
    !validRole(body.role) ||
    !('hours' in body) ||
    (body.hours !== 24 && body.hours !== 48 && body.hours !== 168)
  )
    throw invalid();
  const email = lower(body.email);
  if (!AdminUser.shape.email.max(254).safeParse(email).success) throw invalid();
  return { email, role: body.role, hours: body.hours };
}

async function invite(
  request: Request,
  env: Env,
  owner: TeamMember,
  id?: string,
): Promise<InviteResult> {
  const previous = id
    ? await env.DB.prepare(
        'SELECT email,role,hours,event_id FROM team_memberships WHERE id = ? AND subject IS NULL AND revoked_at IS NULL',
      )
        .bind(id)
        .first<Pending>()
    : null;
  if (id && !previous) throw conflict();
  const { email, role, hours } = previous ?? (await details(request));
  if (email === lower(owner.email) || email === lower(env.ADMIN_EMAIL ?? ''))
    throw new HttpError(400, 'owner', 'Владелец уже имеет доступ к сайту.');

  const token = randomSecret();
  const hash = await digest(token);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + hours * 3600000).toISOString();
  if (id && previous) {
    await change(env, owner.email, 'Приглашение обновлено', (event) =>
      env.DB.prepare(
        'UPDATE team_memberships SET token_hash = ?, invited_at = ?, expires_at = ?, provider = ?, event_id = ? ' +
          'WHERE id = ? AND event_id = ? AND subject IS NULL AND revoked_at IS NULL',
      ).bind(hash, now.toISOString(), expiresAt, provider(env), event, id, previous.event_id),
    );
  } else {
    // Replacing an expired invitation is allowed. A pending invitation or even
    // a blocked account must be managed explicitly, never implicitly overwritten.
    await change(
      env,
      owner.email,
      'Создано приглашение (' + teamRoleLabels[role] + ')',
      (event) =>
        env.DB.prepare(
          'INSERT INTO team_memberships (id,email,role,hours,token_hash,invited_at,expires_at,provider,event_id) ' +
            'VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT(email) WHERE revoked_at IS NULL DO UPDATE SET ' +
            'id=excluded.id, role=excluded.role, provider=excluded.provider, hours=excluded.hours, token_hash=excluded.token_hash, ' +
            'invited_at=excluded.invited_at, expires_at=excluded.expires_at, event_id=excluded.event_id ' +
            'WHERE subject IS NULL AND expires_at <= excluded.invited_at',
        ).bind(
          crypto.randomUUID(),
          email,
          role,
          hours,
          hash,
          now.toISOString(),
          expiresAt,
          provider(env),
          event,
        ),
      new HttpError(
        409,
        'already_invited',
        'Этот адрес уже есть в команде или в действующих приглашениях.',
      ),
    );
  }

  const url = new URL('/admin/invite#' + token, request.url).href;
  const result: InviteResult = { url, email, role, expiresAt, sent: false };
  if (delivery(env) === 'resend') {
    try {
      result.sent = await sendInvite(env, email, url, role, expiresAt);
    } catch {
      // The link remains usable even if the email service is temporarily down.
    }
    if (!result.sent)
      result.warning = 'Не удалось подтвердить отправку письма. Отправьте ссылку вручную.';
  }
  return result;
}

async function editMember(request: Request, env: Env, owner: TeamMember, id: string) {
  const body = await readJson(request, 1024);
  if (id === owner.id || !body || typeof body !== 'object' || Object.keys(body).length !== 1)
    throw invalid();
  const guard = ' WHERE id = ? AND subject IS NOT NULL AND email <> ?';
  if ('role' in body && validRole(body.role)) {
    const role = body.role;
    await change(env, owner.email, 'Установлена роль «' + teamRoleLabels[role] + '»', (event) =>
      env.DB.prepare(
        'UPDATE team_memberships SET role = ?, event_id = ?' + guard + ' AND role <> ?',
      ).bind(role, event, id, lower(owner.email), role),
    );
  } else if ('isActive' in body && typeof body.isActive === 'boolean') {
    const active = Number(body.isActive);
    await change(
      env,
      owner.email,
      active ? 'Доступ восстановлен' : 'Доступ заблокирован',
      (event) =>
        env.DB.prepare(
          'UPDATE team_memberships SET active = ?, auth_epoch = auth_epoch + 1, event_id = ?' +
            guard +
            ' AND active <> ?',
        ).bind(active, event, id, lower(owner.email), active),
    );
  } else throw invalid();
}

// Called only after the owner's identity and write origin have been verified.
export async function teamRoute(request: Request, env: Env, owner: TeamMember): Promise<Response> {
  if (owner.role !== 'owner' || !owner.isActive)
    throw new HttpError(403, 'forbidden', 'Доступ только для владельца сайта.');
  const path = new URL(request.url).pathname;
  const method = request.method;
  if (
    env.VPS_PRIVATE_PREVIEW === true &&
    method === 'POST' &&
    path.startsWith('/api/admin/team/invites')
  )
    throw new HttpError(
      403,
      'private_preview',
      'Для приглашения сотрудника войдите в админку через Google по HTTPS.',
    );
  if (path === '/api/admin/team' && method === 'GET') return json(await overview(env, owner));
  if (path === '/api/admin/team/invites' && method === 'POST')
    return json(await invite(request, env, owner));
  const match = /^\/api\/admin\/team\/(invites|members)\/([a-f0-9-]{36})(\/resend)?$/.exec(path);
  if (match?.[2]) {
    const [, kind, id, resend] = match;
    if (kind === 'invites' && resend && method === 'POST')
      return json(await invite(request, env, owner, id));
    if (kind === 'invites' && !resend && method === 'DELETE') {
      await change(env, owner.email, 'Приглашение отозвано', (event) =>
        env.DB.prepare(
          'UPDATE team_memberships SET revoked_at = ?, token_hash = NULL, event_id = ? ' +
            'WHERE id = ? AND revoked_at IS NULL AND subject IS NULL',
        ).bind(new Date().toISOString(), event, id),
      );
      return json(undefined);
    }
    if (kind === 'members' && !resend && method === 'PATCH') {
      await editMember(request, env, owner, id);
      return json(undefined);
    }
  }
  throw new HttpError(404, 'not_found', 'Команда не найдена.');
}
