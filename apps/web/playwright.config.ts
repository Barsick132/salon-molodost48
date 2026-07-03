import { defineConfig } from '@playwright/test';

/**
 * Playwright config — boots two helpers on demand:
 *   1. `pnpm preview`   — Vite static dist on http://127.0.0.1:4173
 *                          built by tests-e2e/build.sh (calls vite build).
 *   2. node tests-e2e/fixtures/static-response.js
 *                        — mock REST on http://127.0.0.1:4174
 *
 * The web app uses VITE_API_BASE which is set to the mock server when
 * running E2E so /api/* requests resolve to the fixture data.
 *
 * We don't ship Playwright as a hard dependency of the prod build;
 * `pnpm test:e2e` only runs on demand.
 */
export default defineConfig({
  testDir: './tests-e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: process.env.CI ? [['github'], ['html']] : 'list',
  use: {
    baseURL: 'http://127.0.0.1:4173',
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  webServer: [
    {
      command: 'node ./tests-e2e/fixtures/static-response.js',
      port: 4174,
      reuseExistingServer: !process.env.CI,
      timeout: 15_000,
      env: { MOCK_PORT: '4174' },
      stdout: 'pipe',
      stderr: 'pipe',
    },
    {
      command: 'pnpm preview --port 4173 --host 127.0.0.1',
      port: 4173,
      reuseExistingServer: !process.env.CI,
      timeout: 30_000,
      env: {
        // The web app reads VITE_API_BASE at build time; we set it in
        // build.sh via --mode e2e so the dist/ output points to the mock.
      },
      stdout: 'pipe',
      stderr: 'pipe',
    },
  ],
  outputDir: 'tests-e2e/output',
  timeout: 30_000,
});
