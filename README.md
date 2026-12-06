# Postpecker Backend

Standalone NestJS modular monolith API server for Postpecker (`/api/v1`).

## Deploy on a Separate Server
1. Copy `.env.example` to `.env` and set `CORS_ALLOWED_ORIGINS` to your frontend server URL (e.g., `https://app.yourdomain.com`).
2. Set `JWT_SIGNING_SECRET`, `MASTER_KEY_ENCRYPTION_KEY`, and `AUTH_MODE=oidc` with your OIDC issuer details.
3. Run `docker compose up -d` for PostgreSQL/Redis/MinIO or run with local SQLite (`STORAGE_DRIVER=sqlite`).
4. Build and run: `corepack pnpm install && corepack pnpm build && node dist/main.js` (or `Dockerfile`).

## Access-control checks

`POST /api/v1/collections/:id/security/access-control` requires TESTER access and an organisation-owned saved HTTP GET request. Send `requestId`, optional `environmentId`, `authorized: true`, and 2–6 `identities` with unique `name`, raw bearer `token` (empty for guest), and `expected: "allow" | "deny"`. At least one bearer identity must expect access and one identity must expect denial.

Checks run sequentially with no inherited auth, saved headers, scripts, cookies, client certificates, redirects or retries. Existing egress policy applies. Each request has at most a 10-second timeout and a 64-KiB response limit. URL credentials and recognised credential query parameters are rejected. Reports return status codes and outcomes without response bodies or tokens; they are not persisted. A successful allowed baseline is required before denial checks can pass or flag unexpected access. These are status-based checks, not proof of complete application security.

Focused verification: `pnpm test src/access-control.test.ts src/premium-security.e2e.test.ts`.


## Developer productivity workflows

- Guided import: `POST /api/v1/imports/commit` accepts `setupVariables: [{ key, value, isSecret }]`. Only variables referenced or declared by the import are accepted. The response includes the imported `collectionId` and `environmentId`; the frontend selects that environment. Configured imports create a separate environment rather than overwrite a same-named environment.
- Functional runner: optional `setupRequestId` and `cleanupRequestId` must belong to the same collection. Setup runs before each iteration; cleanup runs after tests and failures. Cancellation stops all network traffic, including cleanup. Script variable changes stay inside the iteration and do not persist into saved environments. Setup/cleanup do not run as ordinary test requests a second time.
- Access profiles: identities may supply `tokenVariable` instead of `token`. References resolve from enabled variables in the selected environment, then collection. Missing or invalid values fail before any check is sent. The frontend stores profile names and references in browser storage, never tokens; profiles are local to that browser.
- OpenAPI refresh: changed entries include request IDs, changed fields, post-response script presence and saved-example counts. Applying a refresh preserves authentication and scripts. This is request-field impact guidance, not complete OpenAPI compatibility or dependency analysis.
- CLI watch: `node dist/cli-run.js run collection.json --environment environment.json --watch`. Collection, environment and data file changes trigger serialised reruns; atomic file replacement is supported. Ctrl+C cancels the current run and closes watchers. Keep report output paths separate from input paths.
- CI starter: collection settings provides a collection export and `run-api-tests.sh`. Place them beside the backend directory, build the backend, create environment.json from CI secrets and run `sh run-api-tests.sh`. Review redacted placeholders and embedded credentials before committing the collection. JSON and JUnit files are written under `reports/`. Unapproved scripts fail CLI execution unless explicitly approved by the operator.

The response inspector's Tests tab creates regression assertions from explicitly selected expected behaviour, rather than copying a failing response as the expected result. Save the request draft after review. Export debug summary emits only diagnostic measurements and counts; request/response contents, identifiers and free-text diagnostics are excluded.
