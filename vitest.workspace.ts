/**
 * Workspace config — `pnpm test` at the root runs vitest in all
 * three packages in sequence.
 *
 * Per-package configs handle their own environment, setup and
 * coverage thresholds. This file is just the entry point.
 */
export default [
  'packages/shared',
  'apps/api',
  'apps/web',
];