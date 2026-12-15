# Recipe Finder · Days 21 to 28

A single full-stack **Code with Harsha** teaching project: carry the Day 21 Recipe Finder experience (search, recipe details, favorites and clear loading/empty/error states) into a Day 28 Express + MongoDB API. The React/Tailwind layout is carried forward from the Day 21 walkthrough, and its client contract is retained. The new backend uses original local seed fixtures rather than depending on an external meal service.

## Run the full app locally

Requires Node.js 20.19+ (or a supported newer release) and a running local MongoDB server.

**Terminal 1 — API**

```bash
cd backend
npm ci
cp .env.example .env
npm run seed
npm run dev
```

On Windows PowerShell, replace `cp .env.example .env` with `Copy-Item .env.example .env`. Open `http://127.0.0.1:3000/health` and expect `{"status":"ok"}`. Keep real connection strings in your local `.env`, never in Git.

**Terminal 2 — React frontend**

```bash
cd frontend
npm ci
npm run dev
```

Open `http://127.0.0.1:5173`. A Vite proxy sends `/api` requests to Express. Search “Lemon” or “Arrabiata”, open the result, save a favorite, and reload. To inspect the backend, open DevTools → Network and check `GET /api/recipes?q=lemon`, `GET /api/recipes/lemon-rice`, then `PUT /api/favorites/lemon-rice`.

## What stays the same

- Search returns `{ items: [{ id, title, minutes, category }] }` (with additional pagination metadata in HTTP mode).
- Details use the stable recipe slug and return `{ item }` with ingredients and steps. The backend also returns the populated contributor.
- Favorites use `{ ids: [...] }`. `PUT` and `DELETE` are idempotent: repeating the same valid request does not duplicate entries.

## API endpoints

| Method | Path | Success | Purpose |
|---|---|---|---|
| GET | `/health` | 200 | Process health |
| GET | `/api/recipes` | 200 | Search, optional category, sort and pagination |
| POST | `/api/recipes` | 201 | Create; requires id, title, minutes, category, ingredients, steps, contributor |
| GET | `/api/recipes/:id` | 200 | Recipe detail with contributor |
| PATCH | `/api/recipes/:id` | 200 | Change permitted fields; ID remains stable |
| DELETE | `/api/recipes/:id` | 204 | Remove a recipe and its local favorites |
| GET | `/api/contributors` | 200 | List contributors |
| POST | `/api/contributors` | 201 | Create contributor with name and optional bio |
| GET | `/api/contributors/:id` | 200 | Read one contributor |
| PATCH | `/api/contributors/:id` | 200 | Update name or bio |
| DELETE | `/api/contributors/:id` | 204 | Delete if no recipes still reference the contributor |
| GET | `/api/favorites` | 200 | List favorite recipe IDs |
| PUT | `/api/favorites/:id` | 200 | Save recipe as a favorite; repeat safely |
| DELETE | `/api/favorites/:id` | 200 | Remove recipe from favorites; repeat safely |

Try `/api/recipes?q=lemon&category=Rice&sort=minutes&page=1&limit=2`. Sort values: `title`, `minutes` and `createdAt`, with an optional leading minus for descending. Results return `pagination: { page, limit, total, totalPages }`; counts apply to the complete filtered result set before the current page is sliced. Invalid input returns 400, a missing record returns 404, and an in-use contributor returns 409. Errors use `{ "error": { "code": "...", "message": "..." } }`.

## Verification

- Run `npm test` in `frontend/` for the original client contract tests and `npm run build` for the production bundle.
- In `backend/`, set `TEST_MONGODB_URI=mongodb://127.0.0.1:27017/day28_recipe_finder_test` before running `npm test`. On PowerShell use `$env:TEST_MONGODB_URI = 'mongodb://127.0.0.1:27017/day28_recipe_finder_test'`. Tests may clear documents in that dedicated, loopback test database.
- Import `backend/postman/Recipe_Finder_API.postman_collection.json` in Postman. With the demo seed and local server running, run the collection in order. It creates and removes synthetic fixtures.

## Deployment and safety

**No authentication yet.** The API listens only on loopback. Its favorites are shared within one local demo database, not user accounts. Never expose the unauthenticated API to the internet. Authentication and authorization are Day 29. CORS does not authorize writes.

For a public **frontend-only preview**, build with `VITE_PUBLIC_PREVIEW=1 npm run build` and serve `frontend/dist/` using static hosting. The preview is clearly labeled; it uses preloaded fixture data and browser-local favorites, and it does not call a writable public API. Use the local full-stack commands above to see MongoDB persistence.

The seed records are original teaching examples. Earlier lessons used TheMealDB for practice; this repository does not redistribute their photos or recipe text.
