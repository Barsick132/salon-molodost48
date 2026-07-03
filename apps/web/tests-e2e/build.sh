#!/usr/bin/env bash
# Rebuilds the Vite static dist using .env.e2e so the app points to
# the mock API on :4174. Used by CI before `playwright test`.
#
# Run with: bash tests-e2e/build.sh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

# vite reads .env files based on --mode; here we pass e2e so it
# picks up .env.e2e (VITE_API_BASE=http://127.0.0.1:4174/api).
echo "[e2e] vite build --mode e2e"
pnpm exec vite build --mode e2e --logLevel warn

echo "[e2e] dist/ ready: $(du -sh dist | cut -f1)"
