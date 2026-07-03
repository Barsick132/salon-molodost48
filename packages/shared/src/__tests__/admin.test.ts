import { describe, expect, it } from 'vitest';
import { AdminLoginRequest, AdminLoginResponse, AdminUser } from '../admin.js';

describe('shared/admin — AdminUser', () => {
  it('parses a minimal valid user (only required fields)', () => {
    const r = AdminUser.parse({
      id: 'cuid123',
      email: 'a@b.co',
      displayName: 'Admin',
      role: 'admin',
      isActive: true,
      createdAt: '2026-07-02T10:00:00.000Z',
      lastLoginAt: null,
    });
    expect(r.displayName).toBe('Admin');
    expect(r.role).toBe('admin');
  });

  it('defaults role to "admin"', () => {
    const r = AdminUser.parse({
      id: '1',
      email: 'a@b.co',
      displayName: 'X',
      isActive: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      lastLoginAt: null,
    });
    expect(r.role).toBe('admin');
  });

  it('accepts the "editor" role', () => {
    const r = AdminUser.parse({
      id: '1',
      email: 'a@b.co',
      displayName: 'X',
      role: 'editor',
      isActive: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      lastLoginAt: null,
    });
    expect(r.role).toBe('editor');
  });

  it('rejects an unknown role', () => {
    expect(() =>
      AdminUser.parse({
        id: '1',
        email: 'a@b.co',
        displayName: 'X',
        role: 'superadmin',
        isActive: true,
        createdAt: '2026-01-01T00:00:00.000Z',
        lastLoginAt: null,
      }),
    ).toThrow();
  });

  it('rejects displayName longer than 80 chars', () => {
    expect(() =>
      AdminUser.parse({
        id: '1',
        email: 'a@b.co',
        displayName: 'x'.repeat(81),
        isActive: true,
        createdAt: '2026-01-01T00:00:00.000Z',
        lastLoginAt: null,
      }),
    ).toThrow();
  });

  it('rejects an invalid email', () => {
    expect(() =>
      AdminUser.parse({
        id: '1',
        email: 'not-an-email',
        displayName: 'X',
        isActive: true,
        createdAt: '2026-01-01T00:00:00.000Z',
        lastLoginAt: null,
      }),
    ).toThrow();
  });

  it('requires all non-nullable fields', () => {
    expect(() =>
      AdminUser.parse({
        email: 'a@b.co',
        displayName: 'X',
        isActive: true,
        createdAt: '2026-01-01T00:00:00.000Z',
      }),
    ).toThrow();
  });
});

describe('shared/admin — AdminLoginRequest', () => {
  it('accepts email + password (8..200 chars)', () => {
    const r = AdminLoginRequest.parse({ email: 'a@b.co', password: '12345678' });
    expect(r.password).toBe('12345678');
  });

  it('rejects password shorter than 8 chars', () => {
    expect(() => AdminLoginRequest.parse({ email: 'a@b.co', password: 'short' })).toThrow();
  });

  it('rejects password longer than 200 chars', () => {
    expect(() => AdminLoginRequest.parse({ email: 'a@b.co', password: 'x'.repeat(201) })).toThrow();
  });

  it('rejects an invalid email', () => {
    expect(() => AdminLoginRequest.parse({ email: 'no', password: '12345678' })).toThrow();
  });

  it('accepts password of exactly 8 chars (boundary)', () => {
    expect(() =>
      AdminLoginRequest.parse({ email: 'a@b.co', password: 'x'.repeat(8) }),
    ).not.toThrow();
  });

  it('accepts password of exactly 200 chars (boundary)', () => {
    expect(() =>
      AdminLoginRequest.parse({ email: 'a@b.co', password: 'x'.repeat(200) }),
    ).not.toThrow();
  });
});

describe('shared/admin — AdminLoginResponse', () => {
  it('parses user + expiresAt', () => {
    const r = AdminLoginResponse.parse({
      user: {
        id: '1',
        email: 'a@b.co',
        displayName: 'X',
        isActive: true,
        createdAt: '2026-01-01T00:00:00.000Z',
        lastLoginAt: null,
      },
      expiresAt: '2026-07-09T10:00:00.000Z',
    });
    expect(r.expiresAt).toBe('2026-07-09T10:00:00.000Z');
    expect(r.user.role).toBe('admin');
  });

  it('rejects malformed expiresAt', () => {
    expect(() =>
      AdminLoginResponse.parse({
        user: {
          id: '1',
          email: 'a@b.co',
          displayName: 'X',
          isActive: true,
          createdAt: '2026-01-01T00:00:00.000Z',
          lastLoginAt: null,
        },
        expiresAt: 12345,
      }),
    ).toThrow();
  });
});
