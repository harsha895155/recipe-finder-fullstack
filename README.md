# Recipe Finder · Day 29
The Day 28 project continues with React, Express and Supabase PostgreSQL. The existing recipe slugs and frontend contract remain. This revision adds signup, sign-in, private favorites and recipe ownership.

## Run locally
Requires Node.js 20.19+ and PostgreSQL. From the project root, run `npm ci --prefix backend` and `npm ci --prefix frontend`. Copy `backend/.env.example` to `backend/.env`. Set `DATABASE_URL` to a dedicated development database and generate `JWT_SECRET` privately, for example with `openssl rand -hex 32`. From `backend/`, run `npm run migrate`, `npm run seed` and `npm start`. Start Vite in `frontend/` with `npm run dev`.

## How the application works
- `backend/sql/001_recipe_finder.sql` defines the schema, unique constraints, foreign keys and indexes.
- `backend/db.js` connects the server to PostgreSQL. Only the server receives database credentials. The Express handlers use bound parameters for inputs.
- Signup hashes passwords with bcrypt. Login issues a 15-minute JWT, signed with a server-only key. Protected requests verify the token and resolve the current account and role from PostgreSQL.
- Favorites belong to the signed-in account. Recipe edits and deletes enforce ownership in the SQL statement itself. The administrator can moderate.
- `npm test --prefix backend` exercises the API against an isolated PGlite PostgreSQL database. `npm test --prefix frontend` tests the browser client contract.

## Supabase and Render
Use a dedicated Supabase project. Apply the SQL migration as the database owner. Restrict the application database role to schema usage and the required table operations; do not give it schema ownership or grant public schema access. Use the session pooler for an IPv4-only connection. The driver verifies the pooler hostname and the included official [Supabase root CA](https://supabase.com/docs/guides/platform/ssl-enforcement). Set secrets only in the Render backend environment. Set `HOST=0.0.0.0` and `CORS_ORIGIN` to the exact public frontend origin. Run the optional idempotent seed for the original teaching recipes. Configure Render's backend health check at `/health`. Verify this and public search before updating the frontend.
For the frontend production build, set `VITE_API_BASE` to the deployed API origin plus `/api` (see `frontend/src/client.mjs`) and remove `VITE_PUBLIC_PREVIEW=1`, which otherwise forces fixtures even when the API is configured. Do not publish secrets or real user data in the lesson.

### Day 30: React client

- Keep the existing Recipe Finder deployments and database. Existing public recipe search and detail links are unchanged. The React HashRouter keeps bookmarked paths like `/#/recipe/potato-fry` compatible without a new static-host fallback rule.
- Public routes: `/#/`, `/#/login`, `/#/signup`. Signed-in routes: `/#/favorites`, `/#/my-recipes` (also linked from `/#/dashboard`).
- The current tab restores an app-issued token with `GET /api/auth/me`. A network interruption offers a retry; a real 401 from a current authenticated request signs out. The token is JavaScript-readable sessionStorage, not an HttpOnly cookie. No refresh token was added.
- My Recipes preserves existing create/edit/delete. `PATCH /api/recipes/:id/cooked` accepts exactly `{"cooked":true}` or `{"cooked":false}` and is owner-only, even for admins. `GET /api/recipes/mine` returns the private cooked field; public search/detail never do.
- Use `VITE_API_BASE` (existing production key) for the API base including `/api`; `VITE_API_URL` is an optional fallback alias. Keep `VITE_PUBLIC_PREVIEW=0` in production. On the API service, keep the exact frontend origin in `CORS_ORIGIN`.
- Apply `backend/sql/002_recipe_cooked.sql` as the schema owner before deploying this API. Do not grant DDL to the runtime role or replace the existing database. The migration is additive and can be rerun. Check API `/health` before frontend verification.

Run `npm test` in backend and `npm test && npm run build` in frontend. Test a signed-out deep link, wrong credentials, new-owner CRUD, a second account, browser refresh, favorites and public search at the same deployed entry point.

### Day 31: Plan, filter, and personalize

- My Recipes adds title search; status, date and priority filters; validated sort controls; and server-side pagination. The server scopes the pool to the signed-in owner and appends a stable ID tie-breaker. The browser keeps the choices in the hash URL, resets the page on filter changes, and ignores stale responses. Public search stays separate.
- Private planning fields are `plannedDate` (ISO calendar date or null) and `priority` (`low`, `normal`, `high`), independent of existing `cooked` status. An owner can set them at creation or in `PATCH /api/recipes/:id/planning`; only the owner list and private mutation response include them. Old no-query clients keep their previous response shape.
- The new protected Profile page saves one private avatar per account. Send it as the `avatar` field to `POST /api/auth/me/avatar` using multipart FormData. Server accepts static PNG/JPEG/WebP up to 512 KiB and 1024 × 1024; owner-only GET returns private no-store bytes, and DELETE clears it. Replacement updates the one existing row, not a new public URL or a local file.
- Day 31 uses `AVATAR_STORAGE_DRIVER=postgres` and a private bounded BYTEA table in the **same Supabase PostgreSQL database**. The optional private object-storage adapter and its policy examples are not enabled; no Supabase bucket, machine password or admin key is needed for this release.
- Production order: as schema owner apply only `backend/sql/003_recipe_planning.sql` and `backend/sql/004_avatar_storage.sql`; then use `avatar-postgres-runtime-role.sql.example` with the already approved runtime role. No public grants, no DDL for the app role. Configure `AVATAR_STORAGE_DRIVER=postgres` in the existing backend server environment, then verify health before refreshing the frontend deployment. The old Day 30 revision safely ignores the additive fields and table.

Run `node --test --test-concurrency=1` in backend (isolated PGlite); run `npm test && npm run build` in frontend. For CORS experiments, use separate local origins; do not change the production CORS origin. Keep your session token and credentials out of test screenshots and browser recordings.

The following screenshots are local tests of the actual application with synthetic recipes, not hosted deployment receipts.

![Local Day 31 dashboard filtered to a planned recipe](docs/screenshots/day31-dashboard-filters-local.png)

![Local mobile Day 31 deletion confirmation feedback](docs/screenshots/day31-mobile-feedback-local.png)

### Day 32: Deployment and CI

The same Recipe Finder stays on its existing Render URLs and Supabase database. See the [Day 32 deployment guide](docs/deployment.md) for the Git/PR/CI workflow, safe environment variable boundaries, backend-first release checks, hash routing, managed HTTPS, and rollback rehearsal. No new production schema change is needed.
