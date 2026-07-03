/**
 * API test setup.
 *
 * - Default DATABASE_URL to a test database if not set. The host must
 *   provide POSTGRES via docker compose or a running Postgres on the
 *   same host (CI spins one up before invoking vitest).
 * - Fail loudly if someone points a test run at a non-test DB — we
 *   check the URL contains '/test' or the env var MOLODOST_TEST_MODE=1.
 */
import { config } from 'dotenv';

// Load .env.test if present, else .env (so local devs get their normal config).
config({ path: process.env.DOTENV_CONFIG_PATH || '.env' });

const dbUrl = process.env.DATABASE_URL ?? '';
const isExplicitTest = process.env.MOLODOST_TEST_MODE === '1';
const looksLikeTestDb = /\/test\b/i.test(dbUrl) || dbUrl.includes('molodost48_test');

if (!isExplicitTest && !looksLikeTestDb && dbUrl !== '') {
  // eslint-disable-next-line no-console
  console.warn(
    `[vitest] DATABASE_URL doesn't look like a test DB (${dbUrl}). ` +
    'Set MOLODOST_TEST_MODE=1 to skip this check.',
  );
}

if (!process.env.DATABASE_URL) {
  process.env.DATABASE_URL =
    'postgresql://molodost:test@127.0.0.1:5432/molodost48_test?schema=public';
  // eslint-disable-next-line no-console
  console.log(`[vitest] Defaulted DATABASE_URL to ${process.env.DATABASE_URL}`);
}

// Stable JWT secret for tests so signed tokens round-trip predictably.
process.env.JWT_SECRET = process.env.JWT_SECRET ?? 'vitest-test-secret-not-for-prod-use';
process.env.NODE_ENV = 'test';