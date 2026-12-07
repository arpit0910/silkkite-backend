# Developer workflow and operations

## Local APIs from hosted SilkKite

The hosted runner cannot reach a developer's loopback address. Leave production private-network egress blocked. Run the paired agent **on the machine running the API**:

```sh
npm install
npm run build
npm run agent
```

Select **Local agent** in the request editor. Enter `http://127.0.0.1:4318` and the pairing token printed by the agent. Allow the browser's local-network permission when prompted. The agent binds to loopback; its token lasts only until restart and stays in browser memory. Restart or disconnect to revoke pairing. Use `npm run agent:dev` during development.

`LOCAL_AGENT_ALLOWED_ORIGINS` is a comma-separated list of exact frontend origins. `LOCAL_AGENT_ALLOWED_TARGETS` lists exact destination hostnames (all ports); defaults permit only localhost. Add other trusted hosts explicitly. Redirect destinations are checked too. Pair only with a frontend and APIs you trust: requests can contain API credentials. The platform login token is never sent to the agent. Do not expose the agent port through a tunnel. Browser direct execution remains available for APIs that permit browser CORS.

Preflight checks URL shape, unresolved variables and execution mode without calling the target. Scripts can supply variables later; warnings do not block those requests.

## Drafts, history and OAuth

Dirty drafts are saved locally with a visible persistence state. Closed drafts appear in recovery for the same signed-in account and workspace. Revision history can restore an older saved request as a draft; Save uses normal version conflict checks. Local drafts may contain API secrets; use a trusted device and delete recovered copies when finished. Recovery is limited to 20 drafts / 2 MB per account, and browser storage can be cleared or denied.

Get New Access Token enables in-memory OAuth expiry checks. Expiring tokens refresh before execution, with a shared refresh for concurrent requests and support for rotated refresh tokens. Client credentials can be reacquired when a client secret is available. Reload/sign-out clears managed credentials; get a token again. Token endpoints must be reachable by the backend and satisfy its egress policy, including when target execution uses a local agent. The application does not retry a target write after an authentication failure.

## CI

Collection menus provide collection export, a runner script and a downloadable GitHub Actions workflow. Publish this repository's backend Docker image and set repository variable `SILKKITE_RUNNER_IMAGE` to its trusted image reference. Set secret `SILKKITE_ENVIRONMENT_JSON` to the runner environment JSON. Use the generator's expected collection path or edit it. The workflow mounts inputs read-only, writes reports separately and uploads results even on failure. Inspect exported collections for credentials before committing them. Pin your deployed runner image to an immutable digest.

## Durable monitors

Schedules, webhook destinations, run status and next due time live in SQLite. The scheduler checks every five seconds; an atomic lease prevents simultaneous claims across processes sharing the database. Interrupted runs become eligible after the 150-second lease expires. Runs have a 120-second timeout. Delivery records distinguish successful webhook responses from failed delivery. Webhooks obey backend egress policy and do not follow redirects.

These are at-least-once checks: a crash after a target side effect can cause another execution. Use monitors for idempotent checks. There is no historical replay of every interval missed while offline. Keep the backend process running. `MONITOR_SCHEDULER_ENABLED=false` disables automatic execution; manual triggering remains available.

## Backups and restore

The server creates a verified SQLite backup at startup and every `BACKUP_INTERVAL_MINUTES` (default 1440). `BACKUP_KEEP` defaults to seven. Configure a persistent `BACKUP_DIR` outside ephemeral container storage; copies are local, so arrange off-host storage separately. Admin Health shows failures and allows a manual backup. `npm run db:backup` also creates one. These files include password hashes, API credentials and encrypted MFA secrets; restrict access.

Stop **all** backend processes before restore:

```sh
BACKUP_RESTORE_FILE=/absolute/path/backup.sqlite CONFIRM_OFFLINE_RESTORE=true npm run db:restore
```

The command verifies integrity and creates a safety copy of the existing database before restoring. Restart, check `/api/v1/health/ready`, sign in and check workspaces. Keep `JWT_SIGNING_SECRET` and `MASTER_KEY_ENCRYPTION_KEY` stable and securely backed up separately. Losing the master key prevents decryption of existing MFA secrets. Never restore production data into an untrusted environment.

## Platform administration

Provision administrators through `db:seed:admin` as described in README, never public signup. The first admin login only permits authenticator enrollment; no platform data is accessible until confirmed. Save the eight single-use recovery codes when shown. Later logins require a fresh authenticator code or unused recovery code. Replayed time codes are rejected. Sessions issued before MFA confirmation cannot access platform data.

If every recovery method is lost, an operator with server access can set `PLATFORM_ADMIN_SEED_EMAIL` and run `CONFIRM_ADMIN_MFA_RESET=true npm run db:admin:reset-mfa`. This resets enrollment, revokes current sessions and records an audit event. It does not reset the password.

Health includes a database write/read readiness check, disk capacity, email delivery failures, monitor state, backup status and process-scoped request/error/latency/memory metrics. Recent request records contain generated request IDs, route templates, status and timings; they omit query strings and payloads. They reset on process restart and are not a distributed tracing exporter. Incidents group sanitized reports by error, route, frames and release, support resolution and reopen on recurrence. Set backend `RELEASE_ID` and frontend build variable `VITE_RELEASE_ID` to identify deployments. Audit history records admin login, MFA changes, incident resolution and manual backups (bounded to 10,000 events); it is operational history, not an immutable external audit archive.

Production startup rejects unsafe authentication, signing/encryption and CORS configuration. Readiness checks storage; SMTP failures are reflected in admin health after delivery attempts. Verify SMTP and send a real account email when deploying. Database migrations run on startup; back up before rollout. Roll back code together with a verified compatible database copy if a schema rollback is required.
