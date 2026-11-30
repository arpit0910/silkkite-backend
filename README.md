# Postpecker Backend

Standalone NestJS modular monolith API server for Postpecker (`/api/v1`).

## Deploy on a Separate Server
1. Copy `.env.example` to `.env` and set `CORS_ALLOWED_ORIGINS` to your frontend server URL (e.g., `https://app.yourdomain.com`).
2. Set `JWT_SIGNING_SECRET`, `MASTER_KEY_ENCRYPTION_KEY`, and `AUTH_MODE=oidc` with your OIDC issuer details.
3. Run `docker compose up -d` for PostgreSQL/Redis/MinIO or run with local SQLite (`STORAGE_DRIVER=sqlite`).
4. Build and run: `corepack pnpm install && corepack pnpm build && node dist/main.js` (or `Dockerfile`).
