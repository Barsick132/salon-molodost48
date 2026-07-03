import { describe, expect, it } from 'vitest';
import {
  ChangePasswordBody,
  LoginBody,
  OkResponse,
  UpdateProfileBody,
  UserResponse,
} from '../routes/admin.auth.js';

describe('api/routes/admin.auth — LoginBody', () => {
  it('accepts a minimal valid login', () => {
    const r = LoginBody.parse({ email: 'admin@x.co', password: 'p' });
    expect(r.remember).toBe(false);
    expect(r.password).toBe('p');
  });

  it('accepts remember=true', () => {
    const r = LoginBody.parse({ email: 'a@b.co', password: 'p', remember: true });
    expect(r.remember).toBe(true);
  });

  it('rejects an invalid email', () => {
    expect(() => LoginBody.parse({ email: 'no', password: 'p' })).toThrow();
    expect(() => LoginBody.parse({ email: 'a@b.c', password: 'p' })).toThrow();
  });

  it('caps email at 254 chars (RFC 5321)', () => {
    const longEmail = 'a'.repeat(250) + '@b.co';
    expect(() => LoginBody.parse({ email: longEmail, password: 'p' })).toThrow();
  });

  it('rejects empty password', () => {
    expect(() => LoginBody.parse({ email: 'a@b.co', password: '' })).toThrow();
  });

  it('caps password at 256 chars', () => {
    expect(() => LoginBody.parse({ email: 'a@b.co', password: 'x'.repeat(257) })).toThrow();
  });
});

describe('api/routes/admin.auth — UserResponse', () => {
  it('accepts a valid user', () => {
    const r = UserResponse.parse({
      id: 'cuid',
      email: 'a@b.co',
      displayName: 'X',
      role: 'admin',
    });
    expect(r.role).toBe('admin');
  });

  it('strips extra fields silently (z.object default behaviour)', () => {
    const r = UserResponse.parse({
      id: '1',
      email: 'a@b.co',
      displayName: 'X',
      role: 'admin',
      extra: 1,
    });
    expect(r).not.toHaveProperty('extra');
  });
});

describe('api/routes/admin.auth — UpdateProfileBody', () => {
  it('accepts an empty body (no fields to update is allowed at the schema level)', () => {
    expect(UpdateProfileBody.parse({})).toEqual({});
  });

  it('accepts displayName update', () => {
    expect(UpdateProfileBody.parse({ displayName: 'New Name' }).displayName).toBe('New Name');
  });

  it('accepts email update', () => {
    expect(UpdateProfileBody.parse({ email: 'new@b.co' }).email).toBe('new@b.co');
  });

  it('rejects empty displayName (handled by min(1))', () => {
    expect(() => UpdateProfileBody.parse({ displayName: '' })).toThrow();
  });

  it('caps displayName at 120 chars', () => {
    expect(() => UpdateProfileBody.parse({ displayName: 'x'.repeat(121) })).toThrow();
  });

  it('caps email at 254 chars', () => {
    expect(() => UpdateProfileBody.parse({ email: 'a'.repeat(250) + '@b.co' })).toThrow();
  });
});

describe('api/routes/admin.auth — ChangePasswordBody', () => {
  it('requires newPassword ≥ 8 chars', () => {
    expect(() =>
      ChangePasswordBody.parse({ currentPassword: 'x', newPassword: 'short' }),
    ).toThrow();
  });

  it('caps newPassword at 256 chars', () => {
    expect(() =>
      ChangePasswordBody.parse({
        currentPassword: 'x',
        newPassword: 'x'.repeat(257),
      }),
    ).toThrow();
  });

  it('rejects empty currentPassword', () => {
    expect(() =>
      ChangePasswordBody.parse({ currentPassword: '', newPassword: 'longenough' }),
    ).toThrow();
  });
});

describe('api/routes/admin.auth — OkResponse', () => {
  it('accepts { ok: true } and { ok: false }', () => {
    expect(OkResponse.parse({ ok: true }).ok).toBe(true);
    expect(OkResponse.parse({ ok: false }).ok).toBe(false);
  });

  it('rejects non-boolean ok', () => {
    expect(() => OkResponse.parse({ ok: 'yes' })).toThrow();
  });
});
