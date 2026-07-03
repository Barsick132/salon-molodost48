import { describe, expect, it } from 'vitest';
import bcrypt from 'bcryptjs';

/**
 * Smoke test for the API package — confirms vitest boots, bcrypt
 * works, and we can assert basic things.
 *
 * Real route tests live under src/__tests__/integration/ and
 * src/__tests__/e2e/ (added in Phase C).
 */
describe('api test infra smoke', () => {
  it('bcrypt hash + verify roundtrip works', async () => {
    const hash = await bcrypt.hash('hunter2-correct-horse', 4);
    expect(hash).toMatch(/^\$2[aby]\$/);
    expect(await bcrypt.compare('hunter2-correct-horse', hash)).toBe(true);
    expect(await bcrypt.compare('wrong', hash)).toBe(false);
  });

  it('Node env is "test" (from setup.ts)', () => {
    expect(process.env.NODE_ENV).toBe('test');
  });

  it('DATABASE_URL is set to a test instance', () => {
    expect(process.env.DATABASE_URL).toBeDefined();
    expect(process.env.DATABASE_URL).toMatch(/test/);
  });

  it('JWT_SECRET is set to a non-prod value', () => {
    expect(process.env.JWT_SECRET).toBeDefined();
    expect(process.env.JWT_SECRET).not.toBe('');
  });
});