# Postpecker Backend

Standalone NestJS modular monolith API server for Postpecker (`/api/v1`).

## Deploy on a Separate Server
1. Copy `.env.example` to `.env` and set `CORS_ALLOWED_ORIGINS` to your frontend server URL (e.g., `https://app.yourdomain.com`).
2. Set `JWT_SIGNING_SECRET`, `MASTER_KEY_ENCRYPTION_KEY`, and `AUTH_MODE=oidc` with your OIDC issuer details.
3. Run `docker compose up -d` for PostgreSQL/Redis/MinIO or run with local SQLite (`STORAGE_DRIVER=sqlite`).
4. Build and run: `corepack pnpm install && corepack pnpm build && node dist/main.js` (or `Dockerfile`).

## Local API companion

Run `npm run agent:dev` on the computer hosting your development API (or `npm run build` followed by `npm run agent`). In SilkKite, select **Local Agent** and pair using the address and token printed in the terminal. The agent listens on `127.0.0.1:4318` by default and allows only explicitly configured origins and target hostnames.

`LOCAL_AGENT_ALLOWED_ORIGINS` defaults to `https://silkkite.arogio.com,http://localhost:5173,http://127.0.0.1:5173`. Update an existing `.env` if it still contains only the production origin. `LOCAL_AGENT_ALLOWED_TARGETS` defaults to `localhost,127.0.0.1,::1`. Restart and pair again after configuration changes. For local HTTPS, trust the development certificate and use a matching hostname; the agent also honours the request’s **Verify TLS** setting. Browser Direct cannot override browser TLS checks.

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

## Account email

The backend sends verification mail after password signup and reset mail from **Forgot password**. Configure these **backend-only** environment variables (examples are included in both env templates):

```dotenv
SMTP_HOST=mail.arogio.com
SMTP_PORT=465
SMTP_SECURE=true
SMTP_USER=info@arogio.com
SMTP_PASSWORD=your-mailbox-password
SMTP_FROM=info@arogio.com
FRONTEND_URL=https://silkkite.arogio.com
```

Set the real password in the ignored backend `.env` or your deployment's secret environment, then restart the backend. `npm run dev` loads `.env`; production `node dist/main.js` needs environment variables injected by the host/container, or use `node --env-file=.env dist/main.js`. Never set SMTP credentials in frontend `VITE_` variables.

Verification links expire after 24 hours; reset links expire after 15 minutes. Both are single-use and only token hashes are stored. Requesting a fresh link invalidates the previous link; requests for each account and email type are limited to one per minute. The new routes are `POST /api/v1/auth/verify-email` (`{token}`) and `POST /api/v1/auth/resend-verification` (`{email}`). Reset and resend responses do not reveal whether an account exists. SMTP failures are logged without tokens or transport error contents; existing accounts remain usable and failed deliveries can be retried after one minute. Verification records email ownership; it does not gate existing login or workspace access.

Email links use `/home#reset=…` or `/home#verify=…`; the frontend removes the fragment and shows the relevant account form. Verification requires a button press rather than a GET request, so link preview scanners do not consume it. Resetting a password also ends the active browser session. Production never returns reset tokens in API responses, including when the legacy `POSTPECKER_EXPOSE_RESET_TOKEN` flag is set. Without any SMTP host, non-production builds retain the local token-based reset workflow.

Migration 009 adds a nullable verification timestamp and a verification token table; existing users/password hashes and sessions are preserved. Migrations run automatically once. An application rollback can leave these additive fields in place; do not delete verification data to roll back the app. Back up SQLite before a production release. Tests use isolated databases, mocked failure cases, and a local authenticated TLS SMTP fixture (the fixture uses OpenSSL to generate a temporary certificate); no real mailbox is contacted.

Email coverage includes signup/resend verification, password recovery, a welcome confirmation after successful verification, password-reset security confirmation, and team invitations. Notifications are sent only after the associated action succeeds; a notification delivery failure does not undo that action. Invitation creation returns `emailSent` so administrators can distinguish delivery from creation and copy the token if needed. Invite emails open `/home#invite=…`; sign in or register, then explicitly select Join Team. Invitations are bound to the recipient email address, and accepted membership is persisted. The shared template is in `src/auth/email-template.ts`: table layouts, inline styles, a clear call to action, a fallback URL, escaped team details, and a plain-text alternative. No third-party tracking or remote images are required.

## Platform administration

Open the frontend at `/admin`. This is a deployment-wide, read-only portal, separate from customer team roles. It shows registered/verified users, signups in the last seven days, teams/workspaces/collections/requests, recorded backend runs in the last 24 hours, a searchable paginated user list, and application crash reports.

1. Set `PLATFORM_ADMIN_EMAILS=admin@silkkite.com`, `PLATFORM_ADMIN_SEED_EMAIL=admin@silkkite.com`, and a strong `PLATFORM_ADMIN_SEED_PASSWORD` in the ignored backend `.env` or deployment secret environment. Never use frontend `VITE_` variables for these settings. No password is hardcoded or printed.
2. Build the backend and run `npm run db:seed:admin` against the deployment database. During development, run `npm run db:seed:admin:dev` directly from source. Both commands load `.env` if present; injected environment variables take precedence. The dedicated admin seeder is allowed in production; the synthetic development fixture seeder remains separate.
3. Restart the backend with the allowlist configured. Visit `/admin` and sign in with the seed email and password. No public signup or email verification is required. Configured admin emails are reserved from public registration, and platform routes require a persisted seed-provisioning marker as well as the allowlist.

Seeding is idempotent: rerunning it does not change an already-seeded account's password or sessions, even if the seed password setting changes. On first provisioning, if the email already belongs to an ordinary account, the operator's seed password replaces that account's password, ownership is confirmed, and existing sessions, reset/verification links, and personal access tokens are revoked. The user ID and existing workspace data are preserved. Later password changes use account recovery rather than rerunning the seed. Keep the seed password out of source control and remove it from long-running server environments when provisioning is complete.

Login uses the normal eight-hour, revocable, single-device session. Team roles, public signup, dev identities, external identity claims, and personal access tokens do not grant platform access. Removing an email from the configured allowlist removes access on subsequent API requests after the configuration takes effect.

Migration 011 adds a nullable `platform_admin_seeded_at` field to users. Existing accounts remain unseeded until the operator runs the provisioner. The additive field can remain during rollback; existing password hashes and user data remain readable by earlier versions.

Migration 010 adds only `application_crash_reports` and its time index; existing users and workspace data remain unchanged. Migration is automatic and idempotent. An application rollback may leave the additive table in place; do not drop user data or delete migration history.

New browser render errors, uncaught browser errors/rejections, and backend HTTP 5xx errors are recorded. Diagnostics retain only an error type, route template, code filenames/line locations, source, and server timestamp. Raw error messages, request/response bodies, credentials, and URL queries are excluded. Browser submissions are untrusted diagnostics, limited to 10 reports per minute per source IP and 10 per browser page load; delivery failure never interrupts the app. Up to 1,000 reports are retained for 30 days. Reports before this feature, source-mapped traces, process exits/OOM kills, and infrastructure logs are not collected. Expected API target failures are request history, not app crashes. No external telemetry service is used.

Developer tooling, local-agent pairing, CI setup, monitors, backups/restore and admin authentication are documented in [OPERATIONS.md](./OPERATIONS.md).

## Design review, diagnostics and Catalog persistence

`POST /specs/:id/review` compares submitted `content` with the latest saved design after tenant checks. `PATCH /specs/:id` accepts optional `expectedVersion` and returns 409 on stale writes. `POST /specs/format` converts YAML/JSON syntax. Change review is an outline-level aid, not proof of full OpenAPI compatibility. Collection creation refuses invalid specifications and creates a fresh collection rather than updating an existing one.

`POST /ai/generate` supports `mode: "debug"` with a bounded, allowlisted `diagnostics` object; URLs, error messages, bodies and headers are not part of that schema. Built-in rules diagnose common transport, local-agent, TLS, auth, rate-limit and assertion failures. Existing `AI_API_KEY`, `AI_BASE_URL` and `AI_MODEL` deployment configuration enables the model path. Upstream requests time out after 30 seconds, do not follow redirects, and disclose fallback to built-in rules if the provider fails. The public endpoint does not accept a provider base-URL override. Model output is advice; generated scripts remain subject to approval in the client.

Schema migration 16 adds only `catalog_publications` and its organisation index. It preserves existing data and is applied transactionally by the normal startup migration runner. Older binaries can still read existing tables; rolling back the application does not require dropping this table, but older binaries continue to use their in-memory Catalog. Entries from an older process's in-memory Catalog must be republished. Publication listing joins live collections so deleted collections disappear and request counts stay current. `GET /catalog/:id` returns request structure and variable names/secret flags without values; `DELETE /catalog/:id` requires Editor access and tenant ownership.


## Free professional features

Catalog now includes 14 configurable API workflow starters, search, categories, favorites, team metadata and import provenance. Specs includes configurable governance rules, approved baselines and a downloadable release-review CI workflow. Workspace Settings includes encrypted personal/team runtime secret references; monitors include history, alert policies and private worker execution. Collection reviews and organization audit are durable. AI debugging compares failures with successful-run measurements, and security checks support resource ownership variants and bounded schema-derived negative inputs. Postman import produces a migration report.

See [OPERATIONS.md](OPERATIONS.md#free-professional-workflows-migration-017) for setup, trust boundaries, migration/rollback and external infrastructure requirements. These features have no subscription gate. The downloadable local agent is a portable Node.js package with a checksum; signed native installers are not included.

## Email testing sandbox (Phase 1)

The inbound SMTP listener runs beside the API on `EMAIL_SMTP_PORT` (default `2525`). It accepts only authenticated submissions and stores the original `.eml`, parsed message, and attachments as BLOBs in the application's existing SQLite database. SQLite backups therefore cover email content and attachments together. Inbox data is scoped to its owning workspace and organisation. Messages are retained for 30 days by default (`EMAIL_RETENTION_DAYS`), with a 10 MiB per-message limit and 25 MiB per-inbox storage quota (`EMAIL_MAX_MESSAGE_BYTES`, `EMAIL_MAX_INBOX_BYTES`). It does not deliver mail to external recipients. Production deployments must provide `EMAIL_SMTP_TLS_KEY` and `EMAIL_SMTP_TLS_CERT`; authentication is refused until the client has completed STARTTLS. The SMTP receiver requires a host/firewall that permits the configured TCP port to reach the backend process; HTTP reverse-proxy support alone does not expose SMTP.

Local setup: copy `.env.example` to `.env`, keep the default SQLite settings, then run `corepack pnpm install`, `corepack pnpm build`, and `node --env-file=.env dist/main.js`. No additional database service is required. Start the React app with `corepack pnpm dev` in `../silkkite-frontend` and sign in (the local dev identity works when `AUTH_MODE` is not `oidc`). Open **Email testing** in the left navigation and create an inbox; its SMTP host, port, username, password, and recipient are available in the inbox settings popup. Passwords are encrypted at rest using `MASTER_KEY_ENCRYPTION_KEY`.

Send one test message from a local Node script in the backend directory:

```js
import nodemailer from 'nodemailer';
const tx = nodemailer.createTransport({ host: '127.0.0.1', port: 2525, secure: false, auth: { user: 'INBOX_USERNAME', pass: 'INBOX_PASSWORD' } });
await tx.sendMail({ from: 'developer@example.test', to: 'GENERATED_INBOX_ADDRESS', subject: 'Sandbox check', text: 'This message stays in the SilkKite sandbox.', html: '<h1>Sandbox check</h1>' });
```

The dashboard refreshes the selected inbox automatically. Credentials can be copied later from SMTP settings. Passwords are masked until revealed, authenticated with a scrypt hash, and recoverably encrypted with the stable master encryption key. Replacing credentials changes both username and password immediately. Settings show STARTTLS requirements, copyable setup examples, storage usage and retention. BCC visibility comes from the SMTP envelope recipient list, independently of the message headers.
