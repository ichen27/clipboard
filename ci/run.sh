#!/usr/bin/env bash
# The project's checks, the same locally and in CI: bash ci/run.sh
set -euo pipefail
shopt -s nullglob
cd "$(dirname "$0")/.."

echo "== Tools installed"
npm ci --no-fund --no-audit

echo "== Slice OS's code, at the pinned commit"
npm run --silent slice-os

echo "== Scripts parse"
for file in app/parts/*.js scripts/*.mjs tests/*.mjs tests/helpers/*.mjs; do node --check "$file"; done

echo "== Tests"
npm test --silent

echo "== Slice OS builds the app"
npm run --silent check

echo "== The publish bundle builds"
npm run --silent bundle

echo "== The app works in a browser"
# On a CI machine the browser's system libraries are installed with it.
if [ -n "${CI:-}" ]; then npx playwright install --with-deps chromium; else npx playwright install chromium; fi
npm run --silent test:e2e
