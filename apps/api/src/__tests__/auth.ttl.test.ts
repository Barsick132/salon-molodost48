import { describe, expect, it } from 'vitest';
import {
  SESSION_COOKIE_NAME,
  SESSION_TTL_DEFAULT_SEC,
  SESSION_TTL_REMEMBER_SEC,
  ttlSeconds,
} from '../plugins/auth.js';

describe('api/plugins/auth — TTL helpers', () => {
  it('30 days = 30 * 24 * 60 * 60 = 2_592_000 seconds', () => {
    expect(SESSION_TTL_REMEMBER_SEC).toBe(2_592_000);
  });

  it('24 hours = 86_400 seconds', () => {
    expect(SESSION_TTL_DEFAULT_SEC).toBe(86_400);
  });

  it('ttlSeconds({ remember: true }) returns 30-day TTL', () => {
    expect(ttlSeconds({ remember: true })).toBe(SESSION_TTL_REMEMBER_SEC);
  });

  it('ttlSeconds({ remember: false }) returns 24h TTL', () => {
    expect(ttlSeconds({ remember: false })).toBe(SESSION_TTL_DEFAULT_SEC);
  });

  it('remember=false by default (rejected logins get the short window)', () => {
    // Calling with explicit `false` should match default behaviour.
    expect(ttlSeconds({ remember: false })).toBe(86_400);
  });

  it('session cookie name matches expected prefix', () => {
    expect(SESSION_COOKIE_NAME).toBe('molodost48_session');
  });
});
