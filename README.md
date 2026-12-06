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
