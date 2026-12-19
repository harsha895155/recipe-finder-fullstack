#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname -- "${BASH_SOURCE[0]}")/.."
if [[ "$(node -p 'process.versions.node.split(".")[0]')" != 24 ]]; then
  printf 'Use Node.js 24 to match GitHub Actions.\n' >&2
  exit 1
fi

# npm ci recreates node_modules. Never operate on a checkout sharing dependencies.
for project in backend frontend; do
  if [[ -L "$project/node_modules" ]]; then
    printf 'Use a clean checkout, not linked dependencies: %s/node_modules\n' "$project" >&2
    exit 1
  fi
done

# The integration tests use their own PostgreSQL fixture and test-only secrets.
unset DATABASE_URL JWT_SECRET AVATAR_STORAGE_DRIVER SUPABASE_URL SUPABASE_SERVICE_ROLE_KEY
unset CORS_ORIGIN PUBLIC_READ_ONLY TRUST_PROXY NODE_ENV

printf 'Node.js: %s | npm: %s\n' "$(node --version)" "$(npm --version)"
printf '\n== Backend: clean install + serial integration tests ==\n'
(
  cd backend
  npm ci --include=dev --no-audit --no-fund
  npm test -- --test-concurrency=1
)
printf '\n== Frontend: clean install + unit tests + Vite build ==\n'
(
  cd frontend
  npm ci --include=dev --no-audit --no-fund
  npm test
  VITE_API_BASE=/api VITE_PUBLIC_PREVIEW=0 npm run build
)
printf '\nRecipe Finder CI-equivalent checks passed. Nothing deployed.\n'
