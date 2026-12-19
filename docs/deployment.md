# Day 32: Release the existing Recipe Finder safely

Recipe Finder was already live on Day 31. This is an incremental release on the same service pair, repository and Supabase PostgreSQL database, not a first-time launch. The Day 32 release adds process liveness and clearer readiness/release checks, not new product behavior or a new database. Existing user accounts, recipes, private planning and profile photos stay in place.

## 1. Branch, pull request and CI

1. Start from the current published commit on `main`; create a small branch. Review `git diff --check` and `git diff --stat`. Add specific files rather than accidentally committing local configuration.
2. The `.env.example` contains placeholders and safe defaults only. Check `git check-ignore backend/.env frontend/.env.local`. Neither a database URL containing credentials nor a JWT signing secret belongs in a Git commit, PR, screenshot, log, frontend bundle, or CI variable. `VITE_` values are public build-time settings, not secret storage.
3. Run `bash scripts/check-ci.sh` in a disposable checkout. The Actions workflow uses standard Linux, pinned first-party actions, locked installs, backend tests with isolated PGlite, frontend tests and build. It receives no production credentials and cannot deploy. Review the actual result; a successful local result is not a hosted Actions run.
4. Open the PR against `main`, compare its exact source tree and review the test status before merging. This repository's Render deploys are staged manually; merging or passing CI is not the act of deploying.

## 2. Keep the environment boundaries

| Layer | Contract in this existing app |
| --- | --- |
| Local development | Separate test database and synthetic data. Vite can proxy `/api` to Express, or you can set an exact local browser origin for cross-origin rehearsal. Do not point local failure tests at production. |
| Public frontend build | `VITE_API_BASE=https://recipe-finder-code-with-harsha-api.onrender.com/api`; keep `VITE_PUBLIC_PREVIEW=0`. The value is public; setting it after build does not rewrite previously compiled assets. |
| Existing backend | `DATABASE_URL` and `JWT_SECRET` are server-only. Keep the existing secret and DB target; no key rotation was requested. Use `HOST=0.0.0.0` and the runtime's injected `PORT`. Keep `CORS_ORIGIN` at the exact frontend origin. Keep `AVATAR_STORAGE_DRIVER=postgres` for private photo persistence. |
| Database | Same dedicated Supabase PostgreSQL project and least-privileged app role. Only the schema owner can apply vetted migrations. Do not run DDL from a production server startup or CI job. No production schema migration is needed for Day 32. |

## 3. Build and verify in this order

**Backend web service** (existing configured release branch `day29-supabase`):
- Build: `npm ci --prefix backend --omit=dev`
- Start: `node backend/server.js`
- Keep Render HTTP readiness path `/health`. It checks required PostgreSQL tables/columns and private photo schema when configured. `/live` only answers whether the HTTP process can respond; a good liveness result does not prove database readiness. Both responses intentionally omit internals.
- Check the exact active build commit, `/live`, `/health`, frontend-origin CORS and PostgreSQL-backed original search before updating the existing frontend. Neither endpoint replaces a real user-path check. Don't trigger an extra deploy on auto-deploy services; this service was already configured for manual deployment.

**Static frontend** (existing `main`):
- Build: `cd frontend && npm ci && npm run build`
- Publish: `frontend/dist`
- Open the original URL, search for Potato Fry, open details, directly refresh the hash route, and open `/#/profile` as a guest. The section after `#` never reaches the static server. With a path router, a host rewrite from paths such as `/profile` to `/index.html` would usually be needed; do not add a rewrite just to teach it.

## 4. Compatible migration and rollback

The local rehearsal uses disposable PostgreSQL-compatible storage to observe the older schema, apply already-shipped migrations and show readiness recovery. The actual production Day 32 release changes no schema. For a later additive change, apply the reviewed schema change first as owner, then roll out a compatible backend, then frontend. Avoid putting new mandatory reads ahead of the compatible schema. Preserve old readers and do not destroy user data to fix a failed build.

If an incident happens, verify the failing layer first: compare `/live`, `/health` and the actual browser flow; compare the frontend's exact origin with the preflight's allowed origin; inspect secret-free logs and deployment commit. Use the last verified Render deploy as rollback candidate, confirm the exact previous frontend/backend revisions, and recheck the live browser entry point. Day 31 code is compatible with the unchanged schema. We do not purposely fail or roll back the public app to record this lesson.

## 5. Managed HTTPS and first-request latency

Keep the provided `onrender.com` HTTPS URLs. We do not need a custom domain, a new DNS record, or a paid plan for this lesson. A future custom hostname needs provider-approved DNS and a validated certificate before public use. On a free web service, an idle API can take longer on its first request. A warm check does not establish always-on uptime; allow for startup in this development/hobby deployment before diagnosing an outage.

Official references: [Render health checks](https://render.com/docs/health-checks), [Render deploys](https://render.com/docs/deploys), [Render rollbacks](https://render.com/docs/rollbacks), [Render free services](https://render.com/docs/free), [Render redirects and rewrites](https://render.com/docs/redirects-rewrites), [GitHub Actions workflow syntax](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax).
