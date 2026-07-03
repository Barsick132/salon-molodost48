import { describe, expect, it } from 'vitest';
import { htmlToText, readSmtpEnv } from '../plugins/email.js';

describe('api/plugins/email — readSmtpEnv', () => {
  it('returns null when SMTP_HOST is missing', () => {
    expect(readSmtpEnv({ SMTP_USER: 'u', SMTP_PASS: 'p' })).toBeNull();
  });

  it('returns null when SMTP_USER is missing', () => {
    expect(readSmtpEnv({ SMTP_HOST: 'h', SMTP_PASS: 'p' })).toBeNull();
  });

  it('returns null when SMTP_PASS is missing', () => {
    expect(readSmtpEnv({ SMTP_HOST: 'h', SMTP_USER: 'u' })).toBeNull();
  });

  it('returns config when all three are present', () => {
    const cfg = readSmtpEnv({ SMTP_HOST: 'smtp.example.com', SMTP_USER: 'u', SMTP_PASS: 'p' });
    expect(cfg).not.toBeNull();
    expect(cfg!.host).toBe('smtp.example.com');
    expect(cfg!.user).toBe('u');
    expect(cfg!.pass).toBe('p');
  });

  it('defaults port to 587 when SMTP_PORT is unset', () => {
    const cfg = readSmtpEnv({ SMTP_HOST: 'h', SMTP_USER: 'u', SMTP_PASS: 'p' });
    expect(cfg!.port).toBe(587);
  });

  it('coerces SMTP_PORT from string to number', () => {
    const cfg = readSmtpEnv({
      SMTP_HOST: 'h',
      SMTP_USER: 'u',
      SMTP_PASS: 'p',
      SMTP_PORT: '465',
    });
    expect(cfg!.port).toBe(465);
  });

  it('parses SMTP_PORT via Number() (non-numeric → NaN, but we pass through)', () => {
    // We don't reject NaN at the boundary; transport.sendMail() later
    // fails with a clearer message. Just confirm the behaviour.
    const cfg = readSmtpEnv({
      SMTP_HOST: 'h',
      SMTP_USER: 'u',
      SMTP_PASS: 'p',
      SMTP_PORT: 'abc',
    });
    expect(Number.isNaN(cfg!.port)).toBe(true);
  });

  it('forces secure=true when port is 465 even without SMTP_SECURE=true', () => {
    const cfg = readSmtpEnv({
      SMTP_HOST: 'h',
      SMTP_USER: 'u',
      SMTP_PASS: 'p',
      SMTP_PORT: '465',
    });
    expect(cfg!.secure).toBe(true);
  });

  it('forces secure=false when port is not 465 and SMTP_SECURE is unset', () => {
    const cfg = readSmtpEnv({
      SMTP_HOST: 'h',
      SMTP_USER: 'u',
      SMTP_PASS: 'p',
      SMTP_PORT: '587',
    });
    expect(cfg!.secure).toBe(false);
  });

  it('honours SMTP_SECURE=true even on a non-465 port (user override)', () => {
    const cfg = readSmtpEnv({
      SMTP_HOST: 'h',
      SMTP_USER: 'u',
      SMTP_PASS: 'p',
      SMTP_PORT: '2525',
      SMTP_SECURE: 'true',
    });
    expect(cfg!.secure).toBe(true);
  });

  it('always enforces family=4 (force IPv4 for IPv6-less VPS)', () => {
    const cfg = readSmtpEnv({ SMTP_HOST: 'h', SMTP_USER: 'u', SMTP_PASS: 'p' });
    expect(cfg!.family).toBe(4);
  });

  it('falls back to SMTP_USER as the from address when SMTP_FROM is unset', () => {
    const cfg = readSmtpEnv({
      SMTP_HOST: 'h',
      SMTP_USER: 'u@example.com',
      SMTP_PASS: 'p',
    });
    expect(cfg!.from).toBe('u@example.com');
  });

  it('honours SMTP_FROM when set', () => {
    const cfg = readSmtpEnv({
      SMTP_HOST: 'h',
      SMTP_USER: 'u@example.com',
      SMTP_PASS: 'p',
      SMTP_FROM: 'no-reply@example.com',
    });
    expect(cfg!.from).toBe('no-reply@example.com');
  });
});

describe('api/plugins/email — htmlToText', () => {
  it('strips simple HTML tags', () => {
    expect(htmlToText('<p>Hello</p>')).toBe('Hello');
  });

  it('replaces self-closing tags with empty string', () => {
    expect(htmlToText('hi<br/>there')).toBe('hithere');
  });

  it('removes anchor tags but keeps inner text', () => {
    expect(htmlToText('click <a href="x">here</a> now')).toBe('click here now');
  });

  it('returns the original string when there are no tags', () => {
    expect(htmlToText('plain text only')).toBe('plain text only');
  });

  it('returns empty string for empty input', () => {
    expect(htmlToText('')).toBe('');
  });

  it('does not interpret HTML entities (newlines, &amp; stay as-is)', () => {
    // Intentional: this is a fallback for clients that only need basic
    // text. We do not unescape entities here — nodemailer does that.
    expect(htmlToText('foo &amp; bar')).toBe('foo &amp; bar');
  });
});
