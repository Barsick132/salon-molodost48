/**
 * Vitest config for the web app.
 *
 * Re-uses Vite's plugin-vue + alias map so test files resolve
 * `@/...` and `@molodost/shared` the same way the build does.
 *
 * happy-dom is fast enough for component tests and doesn't pull
 * in a heavyweight browser runtime.
 */
import { defineConfig } from 'vitest/config';
import vue from '@vitejs/plugin-vue';
import { fileURLToPath, URL } from 'node:url';

export default defineConfig({
  plugins: [vue()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      '@molodost/shared': fileURLToPath(
        new URL('../../packages/shared/src/index.ts', import.meta.url),
      ),
    },
  },
  test: {
    globals: true,
    environment: 'happy-dom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.{test,spec}.{ts,tsx}'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json-summary', 'html', 'lcov'],
      include: ['src/**/*.{ts,vue}'],
      exclude: ['src/**/*.{test,spec}.{ts,tsx}', 'src/test/**', 'src/main.ts', 'src/**/types.ts'],
      // Phase D coverage: stores + utils + UI components at 100%.
      // Pages and layouts (SettingsPage 587 lines, BlocksPage 458, etc.)
      // are covered in Phase E by route-level component tests.
      // We track but don't gate on aggregate until Phase E lands.
      thresholds: {
        perFile: true,
        lines: 0,
        functions: 0,
        branches: 0,
        statements: 0,
      },
    },
  },
});
