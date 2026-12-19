# Day 32: Production probes and startup

This continues Recipe Finder in place. It is a release-readiness change, not a new login system, a new database, or a new deployment. Render keeps the backend health-check path `/health`.

| Probe | Contract | Purpose |
| --- | --- | --- |
| `GET /live` | 200 `{"status":"live"}`, `Cache-Control: no-store` | Confirm the server can respond. No database access. |
| `GET /health` | 200 `{"status":"ok"}` or 503 `{"status":"unavailable"}`, `Cache-Control: no-store` | Confirm required recipe schema and configured PostgreSQL avatar schema are queryable. No error details are returned. |

The API checks the same schema before accepting connections. A bad starting revision does not begin accepting traffic. A service that was already running can return 200 on `/live` and 503 on `/health` during a dependency interruption. Do not point readiness-based routing at `/live`.

## Reproduce locally

1. Use Node 22 and an isolated development PostgreSQL database. Copy the backend environment example to an ignored local environment file; do not paste real production values into your terminal recording.
2. In `backend/`: `npm ci`, then `npm run migrate`, then `npm start`. The migration is a developer or release step, not a side effect of the web process.
3. `curl -i http://127.0.0.1:3000/live` and `curl -i http://127.0.0.1:3000/health`.
4. In `backend/` run `NODE_ENV=test node --test tests/day32-readiness.test.js` for isolated PostgreSQL startup and actual Express HTTP coverage. It does not need production credentials. It tests missing migrations without intentionally breaking the live site.

An additive migration must exist and the existing runtime DB role must have only the required grants before a backend that depends on it starts. Day 32 introduces no new SQL migration. Existing Supabase SQL migrations remain ordered 001–004. Health is narrowly scoped; it is not a substitute for a browser check of login, owner writes, and public search.

## Render configuration names only

- Backend: `DATABASE_URL`, `JWT_SECRET`, `NODE_ENV`, `HOST`, `PORT` (platform-assigned), `CORS_ORIGIN`, `TRUST_PROXY`, `AVATAR_STORAGE_DRIVER`. Keep credentials solely on the backend. The existing avatar configuration is `postgres`, using the same Supabase database. Optional seed remains explicitly configured with `SEED_DEMO`.
- Frontend: `VITE_API_BASE` points to the authorized backend's `/api`. `VITE_PUBLIC_PREVIEW` must not enable fixture-mode for production. Vite variables are public build-time config, never a place for secrets.
- Use the currently approved frontend origin in CORS. A successful backend response or curl request is not proof that a foreign website can access it. Browsers enforce whether the response's allowed-origin header matches the actual requesting origin.

If readiness fails, check the existing service and startup phase first, then verify it's serving the expected revision and that schema, role, and environment settings match. Do not change domain, frontend URL, origin restrictions, production data, or billing as a diagnostic shortcut.
