/**
 * Vitest config for the API.
 *
 * Node environment — no DOM. Tests are split into:
 *   - unit/      : pure logic (Zod validators, helpers, plugin factories)
 *   - integration/: routes that touch Prisma — require a running test DB
 *   - e2e/       : full Fastify app boot + HTTP requests via `app.inject`
 *
 * Prisma tests gate on DATABASE_URL containing a "test" segment so
 * the unit-only runs (CI matrix, fast feedback loop) never touch prod.
 */
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.{test,spec}.{ts,tsx}'],
    testTimeout: 15_000,
    hookTimeout: 30_000,
    pool: 'forks',
    poolOptions: {
      forks: {
        singleFork: true, // integration tests share a Prisma client; serialise them
      },
    },
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json-summary', 'html', 'lcov'],
      include: ['src/**/*.ts'],
      exclude: [
        'src/**/*.{test,spec}.{ts,tsx}',
        'src/test/**',
        'src/types/**',
        'src/**/*.d.ts',
      ],
      thresholds: {
        lines: 95,
        functions: 95,
        branches: 85,
        statements: 95,
      },
    },
  },
});