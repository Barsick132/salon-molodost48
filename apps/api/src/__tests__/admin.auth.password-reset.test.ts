import { describe, expect, it } from 'vitest';
import {
  ConfirmEmailBody,
  ForgotBody,
  PASSWORD_RESET_TOKEN_TTL_HOURS,
  PUBLIC_RESET_BASE_URL,
  RequestEmailChangeBody,
  ResetBody,
  escapeHtml,
  generateToken,
  sha256,
} from '../routes/admin.auth.password-reset.js';

describe('api/routes/admin.auth.password-reset — token helpers', () => {
  it('sha256 produces a deterministic 64-char hex digest', () => {
    expect(sha256('hello')).toBe(
      '2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824',
    );
    expect(sha256('hello')).toMatch(/^[0-9a-f]{64}$/);
  });

  it('sha256 with empty input returns the well-known empty digest', () => {
    expect(sha256('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  });

  it('generateToken returns matching raw → hash pair', () => {
    const { raw, hash } = generateToken();
    expect(sha256(raw)).toBe(hash);
  });

  it('generateToken produces different tokens each call', () => {
    const a = generateToken();
    const b = generateToken();
    expect(a.raw).not.toBe(b.raw);
    expect(a.hash).not.toBe(b.hash);
  });

  it('raw tokens are base64url (no +, /, = characters)', () => {
    const { raw } = generateToken();
    expect(raw).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it('raw tokens are at least 43 chars (32 bytes b64url)', () => {
    const { raw } = generateToken();
    expect(raw.length).toBeGreaterThanOrEqual(43);
  });
});

describe('api/routes/admin.auth.password-reset — escapeHtml', () => {
  it('escapes the five dangerous characters', () => {
    expect(escapeHtml(`<script>alert("xss")</script>'`).valueOf()).toBe(
      '&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;&#39;',
    );
  });

  it('escapes & before other entities (& → &amp;)', () => {
    expect(escapeHtml('tom & jerry')).toBe('tom &amp; jerry');
    expect(escapeHtml('tom &amp; jerry')).toBe('tom &amp;amp; jerry');
  });

  it('handles empty string', () => {
    expect(escapeHtml('')).toBe('');
  });

  it('passes plain ASCII through unchanged', () => {
    expect(escapeHtml('hello world')).toBe('hello world');
  });

  it('passes Cyrillic through unchanged (no entity encoding needed)', () => {
    expect(escapeHtml('Здравствуйте, Админ!')).toBe('Здравствуйте, Админ!');
  });
});

describe('api/routes/admin.auth.password-reset — request schemas', () => {
  it('ForgotBody requires a valid email', () => {
    expect(() => ForgotBody.parse({ email: 'no' })).toThrow();
    expect(ForgotBody.parse({ email: 'a@b.co' }).email).toBe('a@b.co');
  });

  it('ForgotBody caps email at 254 chars', () => {
    expect(() => ForgotBody.parse({ email: 'a'.repeat(250) + '@b.co' })).toThrow();
  });

  it('ResetBody requires token ≥ 20 chars and newPassword ≥ 8 chars', () => {
    expect(() => ResetBody.parse({ token: 'short', newPassword: 'longenough' })).toThrow();
    expect(() => ResetBody.parse({ token: 'a'.repeat(20), newPassword: 'short' })).toThrow();
    expect(
      ResetBody.parse({ token: 'a'.repeat(20), newPassword: 'longenough' }).token,
    ).toHaveLength(20);
  });

  it('ResetBody caps token at 200 chars and newPassword at 256', () => {
    expect(() => ResetBody.parse({ token: 'a'.repeat(201), newPassword: 'longenough' })).toThrow();
    expect(() =>
      ResetBody.parse({ token: 'a'.repeat(20), newPassword: 'a'.repeat(257) }),
    ).toThrow();
  });

  it('ConfirmEmailBody requires token ≥ 20 chars', () => {
    expect(() => ConfirmEmailBody.parse({ token: 'short' })).toThrow();
  });

  it('RequestEmailChangeBody requires valid new email', () => {
    expect(() => RequestEmailChangeBody.parse({ newEmail: 'no' })).toThrow();
    expect(RequestEmailChangeBody.parse({ newEmail: 'new@b.co' }).newEmail).toBe('new@b.co');
  });
});

describe('api/routes/admin.auth.password-reset — constants', () => {
  it('reset token TTL is 1 hour', () => {
    expect(PASSWORD_RESET_TOKEN_TTL_HOURS).toBe(1);
  });

  it('public base URL defaults to molodost48.ru', () => {
    expect(PUBLIC_RESET_BASE_URL).toBe('https://molodost48.ru');
  });
});
