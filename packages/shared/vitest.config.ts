/**
 * Vitest config for @molodost/shared.
 *
 * The shared package is pure Zod schemas + types — no DOM, no Node
 * APIs. Tests should cover every Zod validator's happy path,
 * default values, edge cases, and .transform/.refine chains.
 */
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['src/**/*.{test,spec}.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json-summary', 'html', 'lcov'],
      include: ['src/**/*.ts'],
      exclude: ['src/**/*.{test,spec}.ts'],
      thresholds: {
        lines: 100,
        functions: 100,
        branches: 100,
        statements: 100,
      },
    },
  },
});