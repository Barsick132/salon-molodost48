import { describe, expect, it, vi } from 'vitest';
import { acceptInvite, findMember } from '../../../sites/team';
import { delivery, sendInvite } from '../../../sites/team-mail';
import { fixture, identity, invite, origin, owner, tokenOf } from './team-fixture';

vi.mock('../../../sites/team-mail', () => ({
  delivery: vi.fn(() => 'manual'),
  sendInvite: vi.fn(),
}));

describe('team invitations', () => {
  it('delivers a one-time secret in the fragment, stores only its hash and never lists credentials', async () => {
    const { db, env, overview, create } = fixture();
    const result = await create({ ...invite, email: ' EDITOR@EXAMPLE.ORG ' });
    const token = tokenOf(result);
    expect(result.url).toBe(origin + '/admin/invite#' + token);
    expect(token).toMatch(/^[a-f0-9]{64}$/);
    expect(result.email).toBe(identity.email);
    expect(result.sent).toBe(false);
    expect(sendInvite).not.toHaveBeenCalled();
    const { token_hash } = db.prepare('SELECT token_hash FROM team_memberships').get();
    expect(token_hash).not.toBe(token);
    const pending = await overview();
    expect(pending.invitations[0]).toMatchObject({
      status: 'pending',
      role: result.role,
      expiresAt: result.expiresAt,
    });
    expect(pending.members).toEqual([owner]);
    expect(JSON.stringify(pending)).not.toContain(token);
    expect(JSON.stringify(pending)).not.toContain(token_hash);
    await expect(
      acceptInvite(env, { ...identity, email: 'other@example.org' }, token),
    ).rejects.toMatchObject({ status: 403 });
    const accepted = await acceptInvite(env, { ...identity, email: 'EDITOR@example.org' }, token);
    expect(accepted).toMatchObject({
      role: 'editor',
      isActive: true,
      authEpoch: 1,
      displayName: 'Editor',
    });
    expect(accepted.id).not.toBe(identity.id);
    expect(db.prepare('SELECT token_hash FROM team_memberships').get().token_hash).toBeNull();
    await expect(acceptInvite(env, identity, token)).rejects.toMatchObject({ status: 403 });
    expect(await findMember(env, { ...identity, id: 'google:unrelated' })).toBeNull();
    expect((await findMember(env, { ...identity, email: 'changed@example.org' }, true))?.id).toBe(
      accepted.id,
    );
    const active = await overview();
    expect(active.invitations[0]?.status).toBe('accepted');
    expect(active.audit).toHaveLength(2);
    expect(JSON.stringify(active)).not.toContain(identity.id);
    expect(JSON.stringify(active)).not.toContain('authEpoch');
    expect(JSON.stringify(active)).not.toContain(token);
  });

  it('pins the provider until the owner explicitly reissues a link', async () => {
    const { create, env, action, overview } = fixture();
    const token = tokenOf(await create());
    delete env.GOOGLE_CLIENT_ID;
    const viaSites = { ...identity, id: 'sites:other' };
    await expect(acceptInvite(env, viaSites, token)).rejects.toMatchObject({ status: 403 });
    const inviteId = (await overview()).invitations[0]!.id;
    const next = tokenOf(await (await action('/invites/' + inviteId + '/resend', 'POST')).json());
    expect((await acceptInvite(env, viaSites, next)).role).toBe('editor');
  });

  it('admits exactly one concurrent claimant and records only one acceptance', async () => {
    const { create, env, overview } = fixture();
    const token = tokenOf(await create());
    const attempts = await Promise.allSettled([
      acceptInvite(env, identity, token),
      acceptInvite(env, { ...identity, id: 'google:other' }, token),
    ]);
    expect(attempts.filter((a) => a.status === 'fulfilled')).toHaveLength(1);
    expect((await overview()).members).toHaveLength(2);
    expect((await overview()).audit).toHaveLength(2);
  });

  it('expires, rotates and revokes links without reviving the previous secret', async () => {
    const { db, create, env, action, overview } = fixture();
    const first = tokenOf(await create());
    await expect(create()).rejects.toMatchObject({ status: 409 });
    db.exec("UPDATE team_memberships SET expires_at = '2020-01-01T00:00:00.000Z'");
    const expired = (await overview()).invitations[0]!;
    expect(expired.status).toBe('expired');
    await expect(acceptInvite(env, identity, first)).rejects.toMatchObject({ status: 403 });
    const path = '/invites/' + expired.id;
    const second = tokenOf(await (await action(path + '/resend', 'POST')).json());
    expect(second).not.toBe(first);
    await expect(acceptInvite(env, identity, first)).rejects.toMatchObject({ status: 403 });
    expect((await overview()).invitations[0]?.status).toBe('pending');
    await action(path, 'DELETE');
    await expect(acceptInvite(env, identity, second)).rejects.toMatchObject({ status: 403 });
    await expect(action(path + '/resend', 'POST')).rejects.toMatchObject({ status: 409 });
    expect((await overview()).invitations[0]?.status).toBe('revoked');
    const replacement = tokenOf(await create());
    await acceptInvite(env, identity, replacement);
    await expect(create()).rejects.toMatchObject({ status: 409 });
  });

  it('allows fresh invitations over expired ones and rejects a second membership for the same identity', async () => {
    const { db, env, create } = fixture();
    const old = tokenOf(await create());
    db.exec("UPDATE team_memberships SET expires_at = '2020-01-01T00:00:00.000Z'");
    const current = tokenOf(await create({ ...invite, role: 'analyst' }));
    await expect(acceptInvite(env, identity, old)).rejects.toMatchObject({ status: 403 });
    expect((await acceptInvite(env, identity, current)).role).toBe('analyst');
    const email = 'new@example.org';
    const another = tokenOf(await create({ ...invite, email }));
    await expect(acceptInvite(env, { ...identity, email }, another)).rejects.toMatchObject({
      status: 403,
    });
  });

  it('protects the owner, restricts roles, blocks active accounts and increments the session epoch', async () => {
    const { create, action, env, overview } = fixture();
    await expect(create({ ...invite, email: owner.email.toUpperCase() })).rejects.toMatchObject({
      status: 400,
    });
    await expect(create({ ...invite, role: 'owner' })).rejects.toMatchObject({ status: 400 });
    await expect(create({ ...invite, hours: -10 })).rejects.toMatchObject({ status: 400 });
    await expect(create({ ...invite, email: 'not email' })).rejects.toMatchObject({ status: 400 });
    await expect(
      action('/members/' + owner.id, 'PATCH', { isActive: false }),
    ).rejects.toMatchObject({ status: 400 });
    const user = await acceptInvite(env, identity, tokenOf(await create()));
    await expect(action('', 'GET', undefined, user)).rejects.toMatchObject({ status: 403 });
    const path = '/members/' + user.id;
    await expect(action(path, 'PATCH', { role: 'owner' })).rejects.toMatchObject({ status: 400 });
    await action(path, 'PATCH', { role: 'admin' });
    expect((await findMember(env, identity))?.role).toBe('admin');
    await action(path, 'PATCH', { isActive: false });
    expect(await findMember(env, identity)).toBeNull();
    await expect(create()).rejects.toMatchObject({ status: 409 });
    await action(path, 'PATCH', { isActive: true });
    expect((await findMember(env, identity))?.authEpoch).toBe(3);
    const after = await overview();
    expect(after.audit).toHaveLength(5);
    expect(after.invitations[0]?.role).toBe('editor');
  });

  it('uses the normalized invitee email and exact expiry when mail delivery is enabled', async () => {
    const { create, env } = fixture();
    vi.mocked(delivery).mockReturnValueOnce('resend');
    vi.mocked(sendInvite).mockResolvedValueOnce(true);
    const result = await create({ ...invite, email: ' EDITOR@example.org ', hours: 24 });
    expect(result.sent).toBe(true);
    expect(sendInvite).toHaveBeenCalledWith(
      env,
      identity.email,
      result.url,
      invite.role,
      result.expiresAt,
    );
    expect(Date.parse(result.expiresAt!) - Date.now()).toBeGreaterThan(23 * 3600000);
    expect(Date.parse(result.expiresAt!) - Date.now()).toBeLessThanOrEqual(24 * 3600000);
    await expect(create()).rejects.toMatchObject({ status: 409 });
    expect(sendInvite).toHaveBeenCalledOnce();
  });

  it('keeps a valid manual link if sending mail fails and rolls back when auditing fails', async () => {
    const { create, db, env } = fixture();
    vi.mocked(delivery).mockReturnValueOnce('resend');
    vi.mocked(sendInvite).mockRejectedValueOnce(new Error('unavailable'));
    const result = await create();
    expect(result.sent).toBe(false);
    expect(result.warning).toBeTruthy();
    expect(sendInvite).toHaveBeenCalledOnce();
    db.exec(
      "CREATE TRIGGER fail_log BEFORE INSERT ON team_audit BEGIN SELECT RAISE(ABORT, 'audit failed'); END",
    );
    // Audit fails after executing the update. The original invitation survives.
    await expect(acceptInvite(env, identity, tokenOf(result))).rejects.toThrow('audit failed');
    expect(db.prepare('SELECT token_hash FROM team_memberships').get().token_hash).toBeTruthy();
  });
});
