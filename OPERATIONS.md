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

Provision administrators through `db:seed:admin` as described in README, never public signup. Admin sign-in currently uses email and password only; authenticator enrollment and verification are disabled. Previously stored MFA secrets are preserved but do not gate login or platform data. Setup/confirmation API calls return `ADMIN_MFA_DISABLED` (HTTP 410). Seeded status, email verification, the platform-admin allowlist and active-session checks remain required. Password sign-ins are recorded as `admin.login.password` in the audit log.

Health includes a database write/read readiness check, disk capacity, email delivery failures, monitor state, backup status and process-scoped request/error/latency/memory metrics. Recent request records contain generated request IDs, route templates, status and timings; they omit query strings and payloads. They reset on process restart and are not a distributed tracing exporter. Incidents group sanitized reports by error, route, frames and release, support resolution and reopen on recurrence. Set backend `RELEASE_ID` and frontend build variable `VITE_RELEASE_ID` to identify deployments. Audit history records admin login, MFA changes, incident resolution and manual backups (bounded to 10,000 events); it is operational history, not an immutable external audit archive.

Production startup rejects unsafe authentication, signing/encryption and CORS configuration. Readiness checks storage; SMTP failures are reflected in admin health after delivery attempts. Verify SMTP and send a real account email when deploying. Database migrations run on startup; back up before rollout. Roll back code together with a verified compatible database copy if a schema rollback is required.

## Completed advanced flows

Workspace Settings uses the paired agent for local API access. The old tunnel-registration endpoint returns `LOCAL_AGENT_PAIRING_REQUIRED`; creating a registry token never established a tunnel and is no longer offered.

Git sync supports GitHub, GitLab and Bitbucket Cloud with provider tokens. Push commits to the remote repository; it never reports a local snapshot as a push. **Merge from remote** imports folders and requests, preserves local-only items, retains matching local redacted credentials, and commits all changes atomically. Newly imported redacted credentials need a local value before merging. New or changed imported scripts remain subject to script approval. Removing an endpoint remotely does not delete local work. Review merges before saving or running requests.

Docs domain mappings persist in SQLite, require a share token from the same collection, and cannot overwrite another collection's mapping. Preview them at `/docs/domain/docs.example.com`. Serving a real custom hostname still requires DNS, HTTPS and a reverse proxy configured by the deployment operator to serve this path. The application does not provision DNS records or certificates. Migration 015 adds the mapping table without changing existing collection data; older code can ignore it. Database rollback uses a verified pre-rollout backup as described above.

Distributed load tests allocate the exact requested VUs, execute pools concurrently and aggregate real latency samples. Each worker supports at most 50 VUs; insufficient capacity is rejected before execution. A total request budget (default 5000) is shared across workers. `local://worker` creates another pool on the same backend, not a separate machine. Register deployed HTTP(S) workers through the Load test screen or API. Remote workers must run compatible code, share collection IDs/data and authentication configuration, and be trusted to receive execution credentials. An operator must explicitly configure `REMOTE_RUNNER_ALLOWED_ORIGINS` (comma-separated exact origins); backend egress restrictions still apply, redirects are rejected, and remote calls time out after 180 seconds.

Remote worker supervision must POST `/api/v1/runners/:id/heartbeat?workspaceId=...` to the control plane every 30 seconds using an authorised token. A runner is offline after two minutes without a heartbeat; registration supplies the first heartbeat. Workers running in the same backend do not need network heartbeats. Use `/runners/:id?workspaceId=...` with DELETE to remove a retired worker. Worker responses are validated against the allocated VUs and request budget; missing samples or incompatible versions fail explicitly rather than producing partial statistics.

Managed OAuth now resolves collection and workspace inheritance before refreshing in all execution modes. An explicit collection `none` setting blocks workspace inheritance. Logging out or cancelling during resolution/refresh prevents target execution.


## Free professional workflows (migration 017)

All workflows described here are available without a subscription gate. External AI providers, worker hosts and email infrastructure can have their own operating costs. Built-in request diagnosis does not require an AI provider.

### Catalog and first request

Catalog includes 14 starters: local health, CRUD, bearer, API key, basic authentication, OAuth client credentials, form login, file upload, pagination, webhook events, idempotent orders, conditional requests, GraphQL over HTTP and asynchronous jobs. Search, categories and device-local favorites narrow the list. Configure the base URL, collection name, resource path and selected operations before importing. Review the setup checklist and credential variable names. Imports open the first saved request; they never send it automatically. Team publications support owner, lifecycle, API version and tags. Imported team APIs retain source provenance and show update availability; each import remains an independent copy. Review and import an updated copy explicitly.

### Specs release review

Workspace administrators configure design rules and capture immutable, version-checked approved baselines. Review compares a draft to that approved baseline (or the saved version until one exists), including nested local schema references, security requirements and affected saved requests. Cyclic, external or advanced schemas can require manual review; this is conservative change guidance, not a complete compatibility proof.

Download the current spec, approved baseline, rules and CI workflow. Put the draft at `specs/openapi.yaml`, the baseline at `specs/baseline.yaml` and rules at `design-rules.json`. Configure the trusted `SILKKITE_RUNNER_IMAGE` repository variable. The workflow reads the baseline and rules from the target branch, mounts inputs read-only and uploads a review report. Add `collection.json` for request impact mapping. It runs no API traffic or imported scripts. The CLI equivalent is:

```sh
node dist/cli-run.js check-spec specs/openapi.yaml --baseline specs/baseline.yaml --rules design-rules.json --collection collection.json --out-json reports/review.json
```

Exit codes are 0 for a passing gate, 1 for rejected changes/rules and 2 for invalid invocation/input. `--fail-on-warnings` also rejects warnings. Approving a baseline is an explicit administrator action; configure branch protection to require the CI result before merging.

### Managed runtime secrets

Configure and securely back up a stable `MASTER_KEY_ENCRYPTION_KEY`. Workspace Settings stores personal or team secrets encrypted with AES-256-GCM and exact allowed HTTP(S) origins. Metadata lists never reveal stored values. Rotate by saving the same scope and name again. `vault://personal/name` is account-specific; `vault://team/name` is workspace-shared. Use the reference in a secret variable with an empty saved value. The UI can add a reference to this device's workspace globals.

Execution-authorized users and trusted execution agents can access runtime plaintext; this is encrypted storage and controlled execution, not a promise to hide a team secret from team members allowed to run it. Browser Direct and Local Agent resolve immediately before sending, disable redirects and redact runtime values from console records. Backend execution checks allowed origins on every hop and redacts managed values in persisted history. Keep secrets out of manually authored scripts and example bodies. Schedules have no personal identity and resolve only team references. All active references must permit the target origin.

External Vault Sync optionally stores fetched values as encrypted team references instead of environment plaintext. Supply allowed target origins and enable that option explicitly. The legacy sync mode continues to copy values into environment variables. Vault fetches obey backend egress policy, reject redirects, and have a 10-second/2-MB response bound. No external vault credentials are retained by the sync form after success or close.

### Monitor history and private execution

History & alerts shows the latest 100 checks (up to 500 retained), pass rate, p95 collection duration and failure counts. New monitors default to two consecutive failures, a 60-minute repeat notification cooldown and recovery notifications. Older monitors without a saved policy keep immediate-failure notifications until edited. Maintenance mutes notifications while checks continue. Failed webhook deliveries are retried on subsequent eligible checks. HTTP errors without an explicit passing assertion and empty collections fail health checks.

A private execution location is a registered compatible backend worker with matching collection/request IDs, variables, script approvals and credentials. Send heartbeats every 30 seconds. Configure its exact origin in `REMOTE_RUNNER_ALLOWED_ORIGINS` and allow the host through normal egress policy. Set a team `runnerTokenRef` restricted to the worker origin, or the backend-only `REMOTE_RUNNER_SERVICE_TOKEN`. That token must authorize the worker's collection run endpoint. No worker infrastructure or private network tunnel is provisioned automatically. Dispatch rejects redirects, times out after 110 seconds and accepts bounded, validated body-free summaries.

### Durable reviews and audit

Collection reviews, comments, independent approvals, CI reports and organization audit events survive backend restarts. A review captures source and target fingerprints. An Editor or administrator other than the author must approve; changes to either collection invalidate merging and require a fresh review. A recorded pending or failed CI result blocks merge. CI status is explicitly reported by an authorized team member/API caller; it is not automatically verified against a Git provider. Merge is transactional, preserves target-only requests and quarantines new or changed scripts. Deletions remain an explicit manual decision. Organization audit records omit payload values and retain up to 10,000 events; this is not an immutable external audit archive.

### Diagnostics and security checks

AI diagnosis compares a failure with the last successful run's status, duration, size and execution mode in this browser session. Bodies and credentials are not included in that baseline. Generated assertions remain editable drafts requiring review and save. Signing out clears the baseline. Local access-control checks support per-identity path values and scalar JSON ownership expectations. Schema-driven negative checks require explicit authorization and a saved GET request; they establish an allowed baseline and send at most ten bounded invalid query cases. Reports omit bodies and tokens. Broad mutation fuzzing and complete authorization assurance still require dedicated security testing.

Postman import reports unsupported script APIs, local files and transport options, and lists quarantined scripts. It imports repeated file fields but cannot read local file paths; reselect files in the body editor. Download the migration report and resolve its warnings before running an imported collection.

### Portable local agent

Build the backend, then run `npm run package:agent` before the frontend build. This writes a portable npm archive and SHA-256 checksum under the frontend's `public/downloads`. It excludes `.env`, databases and node_modules. Users need Node.js 22.18+ and npm to install it. It is an unsigned portable package, not a signed Windows/macOS installer; native signing and notarization require release certificates and platform-specific release infrastructure.

The agent supports `silkkite-agent --help`, `--version`, `--check`, `--port`, repeated `--origin` and repeated `--allow-target`. The setup dialog checks protocol/software version and offers an explicit unauthenticated HEAD connectivity probe that strips query strings and returns only diagnostic metadata. Port conflicts print recovery guidance. A checksum detects accidental corruption; it does not replace release signing.

### Migration and rollback

Migration 017 adds tables for rules, baselines, encrypted secrets, monitor policies/samples, durable reviews, catalog import provenance and organization audit, plus catalog metadata columns. Existing accounts, requests, collections, credentials and earlier schemas are preserved. Take a verified backup before rollout and keep signing/encryption keys stable. An older application can ignore the additive tables/columns; the new workflows are unavailable on that older binary. Do not delete migration history or drop tables to roll back code. In-memory reviews from older process versions cannot be recovered retroactively. A database rollback requires the offline verified-backup procedure above.


## Experience and security hardening — 2026-12-08

SAML sign-in is disabled because the previous verifier did not authenticate complete signed identity assertions. Existing IdP settings are retained. On the first startup with a previously enabled SAML configuration, the server disables that setting, revokes affected team personal tokens and signs affected users out. Legacy sessions marked `saml-sso` are revoked as well. Repeated startups retain subsequent password sessions. Collections, requests, users and memberships are preserved. Use email/password or the configured OIDC integration; regenerate affected automation tokens after signing in. Review membership and ownership changes if this SAML endpoint was previously exposed. Deploy every API instance and worker together; an older server still running the unsafe verifier is not a safe rollback. Keep a verified backup, but do not restore insecure authentication configuration into a running old binary.

Membership removals, role changes and SCIM deactivation now persist. Authorization reads the current saved role, so a stale login claim cannot restore a removed member. Administrators cannot grant or modify ownership; the last owner cannot be removed or demoted. SCIM cannot grant, change or remove owners. Session revocation is always enforced for sessions with an ID; the former `SINGLE_DEVICE_SESSION=false` opt-out no longer bypasses revocation. Real-time subscription/presence messages and outgoing hints recheck team membership, workspace ownership and session validity. Retired socket tunnel endpoints reject registration and direct users to the paired Local Agent.

Personal tokens enforce `collections:read` and `runs:execute`. They can read supported workspace/collection/environment/history resources and execute/cancel supported runs, subject to the user's current role. They cannot create other tokens, manage teams, modify collections or directly resolve vault secrets. Unknown scopes are rejected on creation; reissue any old token with unsupported scopes. Use interactive account sign-in for administration.

Production fetch connections and HTTP execution validate the DNS answer actually supplied to the socket. Private/link-local/multicast destinations remain blocked unless the operator explicitly permits private egress; the Local Agent keeps its separate host allowlist. Capture requests now use backend egress policy, reject redirects and browser-origin requests, time out after 10 seconds and cap requests at 64 KB/responses at 10 MB. Capture allows four concurrent forwards, ten active sessions and bounded retained sessions; abandoned recording expires after 30 minutes. Closing its UI stops the active capture on a best-effort basis, with expiry as the fallback. Capture is for a native HTTP client running on the backend machine or using that machine's loopback proxy; it is not a hosted tunnel to a developer's computer.

Rate limiting uses Express's trusted client address rather than trusting caller-supplied `X-Forwarded-For`. Set `TRUST_PROXY_HOPS` to the exact number of trusted reverse proxies (0 by default, maximum 5). Restrict direct backend access when trusting a proxy. An incorrect hop count can identify all clients as one proxy or trust forged addresses.

Metadata requests have a 30-second client deadline; explicitly long-running execution routes have an 11-minute upper bound in addition to server limits and cancellation controls. A timeout does not prove a write failed: refresh before repeating a save/import/run. Reads may retry transient errors once; authorization and validation failures are not automatically retried. Validation messages identify fields. Workspace failures and access denials provide retry/account-switch paths. Shared confirmation dialogs queue, support keyboard focus and cancel on session changes. Profile tokens clear on close/account switch and late responses cannot reveal a token in a different account. These changes were verified with isolated tests and local browser flows; they are not an external penetration-test certification.

The dependency hardening moves both apps to native Zod 4 validation (patched release 4.6.7), retaining parsed request defaults with `prefault` and explicit record key schemas. The frontend constrains its transitive Node `ws` transport to a patched 8.23+ release. Production dependency audits returned zero known advisories on 2026-12-08. References: [Zod advisory](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5), [ws advisory](https://github.com/advisories/GHSA-37g9-w4hg-h9qr), [Zod migration guide](https://zod.dev/v4/changelog). Audit results describe the registry at the time of checking; keep checking on future releases. Install from the updated lockfiles and deploy the rebuilt frontend, backend and agent package together.

Team creation/switching now changes the application session and API credentials together, clears prior team state and reloads the destination workspace. Ownership invitations require a current owner; accepting an invitation binds a legacy placeholder membership to the authenticated account and cannot demote an existing owner. Adding an unregistered email directly returns an invitation action instead of creating an unusable membership. Capture normalizes hop-by-hop/compression headers and preserves binary request bytes when importing.

Team changes preserve or establish an active session ID, so their replacement tokens are revoked by sign-out. Production rejects legacy first-party tokens without a session ID; those users must sign in again. External OIDC tokens remain subject to issuer validation and current local membership. Membership administration reads saved member records on each action, including ownership checks, to prevent another API process's stale cache from bypassing protections.


## Account sidebar preferences — migration 018

Deploy the backend before the frontend. Normal startup or `npm run db:migrate` applies additive migration `018_user_sidebar_preferences`. It stores sidebar position and per-workspace collection, folder and example expansion choices by authenticated user ID. Interactive signed-in users of every workspace role can GET/PATCH `/api/v1/me/sidebar-preferences`; personal tokens cannot call these account endpoints. Workspace edits require current membership. Updates merge individual changed items in a SQLite transaction, preserving unrelated edits from another device. Concurrent edits to the same setting use the last accepted save.

The frontend loads settings after sign-in and refreshes them when the window regains focus or connectivity returns. Clicks update immediately; saves are combined over 400 ms. Account-scoped browser caches retain failed changes for retry on reconnect, the next visit, or **Retry sync**. Pending local edits take precedence over downloaded values until saved. Settings do not broadcast live to another foreground device. Existing session revocation rules still apply.

The old unscoped browser preference cache remains available to signed-out usage only; it is not imported into an account because its owner cannot be established. Accounts with no saved choices start with a left sidebar and closed accordions. Existing users, workspaces and requests are unchanged. Code rollback can leave the new table and migration marker in place; older versions ignore them. Back up the SQLite database using the normal verified-backup procedure before rollout. Deploy the updated contents of both `dist/` directories; a frontend-only deployment cannot provide cross-device persistence.


## Shared-host update requests

The browser client now carries DELETE/PATCH/PUT actions as POST requests with X-HTTP-Method-Override. The backend rewrites only those three methods on API POST requests before route selection, preserving existing role, tenant, version and personal-token checks. Existing native routes and POST aliases remain available. Deploy the rebuilt backend first, then the frontend. A harmless unauthenticated POST to /api/v1/collections/nonexistent with X-HTTP-Method-Override: DELETE returns JSON 401 on the updated backend; an older backend can return Cannot POST/404. Application CORS cannot repair a plain hosting-layer 403.

Production builds use tsconfig.build.json and exclude source test files. The build also removes stale compiled test JavaScript, declarations and maps from dist/. Keep dist/, package.json, pnpm-lock.yaml, pnpm-workspace.yaml and start.cjs when deploying this shared-host backend; retain its existing runtime dependencies, environment and persistent SQLite data. Production does not need to compile TypeScript. Source tests remain in the repository for development/CI.

Some LiteSpeed/cPanel hosts reject PATCH/PUT before the Node application, returning a plain 403 without CORS headers even when OPTIONS succeeds. Browsers report these as connection failures. The browser client saves sidebar preferences with `POST /api/v1/me/sidebar-preferences` and collection updates (including inline variables) with `POST /api/v1/collections/:id/update`. Existing PATCH endpoints remain supported. Both collection routes share role, tenant and expected-version checks; both preference routes share account ownership and workspace validation. Environment saves already use POST.

Deploy and restart the rebuilt backend before deploying the rebuilt frontend. POST aliases are new API routes; an old backend returns 404. No database migration beyond the existing sidebar migration 018 is needed for these aliases. Enable PATCH/PUT in the host if other API clients need those methods; changing the app's CORS configuration alone does not remove a hosting-layer block.


## Appearance preferences — migration 019

Deploy the rebuilt backend first, then the frontend. Startup or `npm run db:migrate` adds `019_user_appearance_preferences`, a JSON column for theme (`light`, `dark`, `system`), density (`compact`, `comfortable`) and response layout (`split`, `stacked`). Existing accounts default to system, compact and split; sidebar position/expansion choices remain intact. New clients GET/POST `/api/v1/me/preferences`, with the same account ownership, validation and transactional partial merges as sidebar settings. The old `/me/sidebar-preferences` routes retain their original response shape for older frontends. Older backend SQL can still read/write sidebar JSON without seeing new appearance fields; rollback can leave the new column and migration marker in place. Back up using the existing verified-backup procedure before rollout.

Request saves also support POST `/api/v1/requests/:id/update`, retaining PATCH semantics, authorization and expected-version checks for shared hosts that block PATCH. Theme, density and layout queue/retry through the existing account-scoped cache; other foreground devices pick up settings on focus or reload. Global variables continue to use their existing device-local storage and are labelled accordingly.


## Team revocation deployment — 16 December 2026

Team invitation revocation, member removal and role changes use POST aliases under `/api/v1/organisations/:id`: `invitations/:inviteId/revoke`, `members/:memberId/remove`, and `members/:memberId/update`. The original DELETE/PATCH routes remain supported for other clients. Permissions and last-owner protections are identical on both routes.

Both repositories track `dist/`. A source-only Git update or upload leaves the hosted application running the old implementation. Build the backend (`corepack pnpm build`), deploy its complete `dist/`, and restart the Node application using its existing environment and SQLite path. Before uploading the frontend, POST to a nonexistent team's `/invitations/nonexistent/revoke` without Authorization: the rebuilt protected route returns JSON 401 `AUTH_REQUIRED`. JSON 404 means the route is missing from the running backend. A plain HTML 403 without `X-Request-Id` indicates the host blocked the request before Node.

Then build the frontend with the production API origin, deploy all of `dist/` (including `.htaccess`) together, and clear hosting/CDN HTML caches. The generated app bundle must use POST `/revoke`, `/remove`, and `/update`. The HTML entry points revalidate so fresh navigation picks up the current asset hashes. Refresh already-open tabs after rollout. Verify revocation and removal while signed in as an OWNER/ADMIN using a disposable invitation/member; verify an ordinary member cannot perform these actions. Do not weaken team permissions or enable unrestricted CORS to work around a hosting block.

### Website and API endpoint monitoring (17 December 2026)

Endpoint monitors use migration 020 and the existing scheduler, SQLite leases and at-least-once execution. Keep `MASTER_KEY_ENCRYPTION_KEY` stable: saved endpoint targets, tokens, headers and bodies are AES-GCM encrypted with monitor-specific authentication context. Restoring endpoint monitors needs the same key. Existing alert webhook destinations retain their existing storage format; do not expose database/backup files.

`POST /monitors/http` creates an endpoint check; collection schedules still use `POST /monitors`. Settings, notification channels, alert policies and deletion have hosting-compatible POST routes under `/monitors/:id/{update,notifications/update,policy/update,remove}?workspaceId=...`. Existing PATCH policy and DELETE routes remain supported. Settings/notification updates require `expectedVersion`; refresh on 409. EDITOR can configure, TESTER can trigger and VIEWER can inspect within their organisation/workspace. Personal-token route access is not expanded.

Checks use the existing HTTP execution engine with TLS verification, DNS address validation on socket lookup, validated redirects, a 60-second maximum endpoint timeout and 2 MB response limit. GET/HEAD are recommended. Repeated write methods need explicit side-effect acknowledgement. Credential-bearing cross-origin redirects do not forward authorization. A monitor stores only safe failure categories/check results in history; manual monitoring responses omit raw run items. Custom endpoint locations are not provisioned; only collection monitors use registered private runners.

Email is opt-in and goes to the account address of the editor who enables it; a recipient removed from the organisation is no longer eligible. Configure the same `SMTP_*` variables used by account emails. Failures appear in the monitor's last notification status without exposing transport errors. No-channel monitors continue recording check results. All configured channels must succeed to acknowledge a notification, so partial failures can duplicate messages on subsequent checks. Webhooks do not follow redirects and now use the pinned-DNS HTTP engine.

The dashboard shows when `MONITOR_SCHEDULER_ENABLED=false`; manual checks remain available. An enabled monitor without a recent result is Unknown, rather than claiming downtime or uptime. Charts/pass percentages describe retained checks, not a time-weighted SLA. History retains up to 500 checks (latest 100 returned). Deletion removes policy, encrypted target and samples; delete is rejected while a check is running. Workspace quota is 100 monitors.

### Standalone workspace requests (17 December 2026)

Migration 021 makes request collection membership nullable while retaining workspace ownership. Back up and verify SQLite before rollout, then deploy the backend before the frontend. The migration rebuilds requests transactionally, preserves dependent examples with connection-local foreign keys disabled during the table replacement, runs foreign_key_check before commit, and restores enforcement afterward. Existing data/configuration JSON is copied unchanged. Backups and counts now include requests outside collections. Older binaries cannot parse null collection IDs; database rollback uses the offline verified-backup restore procedure.

POST /requests accepts collectionId: null (or omits it) for a standalone request. workspaceId is required; folderId must be null outside collections. POST /requests/:id/update with collectionId: null moves a request to workspace root and clears its folder unless an explicit invalid folder is supplied, which is rejected. Set collectionId and optionally folderId to move it into a collection. Moving requires expectedVersion; 409 requires refreshing the saved version. IDs, examples and history remain attached to the same request. Creation is not an upsert of an existing request ID.

Workspace, target collection/folder and request ownership are checked on create, updates and offline sync. Saved-example IDs stay bound to their original request/workspace. Standalone requests use workspace authentication; no collection variable scope is inherited. Backend execution and multi-environment comparisons use the existing network/secret protections; Local Agent and Browser Direct retain their existing origin/host/CORS limits. Collection runners and monitors still run only their collection's members. Deleting a collection does not delete standalone requests.

### Private email testing (18 December 2026)

The authenticated SMTP listener starts alongside the HTTP API in main.ts, on EMAIL_SMTP_BIND_HOST / EMAIL_SMTP_PORT (defaults 0.0.0.0:2525). Set EMAIL_SMTP_HOST to the hostname clients can reach, not the internal bind address. The host and firewall must expose a raw TCP port. An HTTP reverse proxy alone cannot accept SMTP, and local listener success does not prove public ingress. Stop/restart the API process to stop/restart both listeners. Set EMAIL_SMTP_ENABLED=false on HTTP-only/shared hosts to disable inbound capture explicitly; account email delivery through SMTP_* is independent.

In production, EMAIL_SMTP_TLS_KEY and EMAIL_SMTP_TLS_CERT point to readable PEM files with a certificate matching the advertised host. The SMTP listener rejects missing certificates; authentication requires STARTTLS. Missing/unreadable certificates or a failed port bind leave SMTP unavailable and emit a configuration warning while the HTTP API, login and workspace access remain running. No plaintext fallback is enabled. After correcting settings, restart and verify SMTP independently: a successful API readiness check does not establish SMTP availability. Client examples use secure:false and requireTLS:true for production STARTTLS, not implicit SSL. Certificates and their renewal/restart process are operator responsibilities. Account SMTP_* delivery settings are separate from the inbound EMAIL_* listener.

### Hosted login connection failures (18 December 2026)

The previous bootstrap awaited SMTP startup after opening HTTP without isolating rejection. Missing production SMTP certificates or a bind failure could terminate the entire API, causing the host to return 503 for login and workspace requests. Deploy the rebuilt complete backend dist/ and restart the Node application with its existing signing/encryption keys and SQLite path. HTTP-only hosts can set EMAIL_SMTP_ENABLED=false. Confirm /api/v1/health/ready returns 200 and the auth/login OPTIONS preflight returns 204 with the exact frontend origin, then verify login, logout and login again. Do not change keys or recreate the database to resolve connectivity.

CORS now runs before JSON parsing and rate limiting so allowed browser origins receive readable validation/429 responses and preflight requests do not consume the login rate budget. A hosting-layer 503 still requires checking that the Node application started; application CORS cannot add headers to a response generated by LiteSpeed.

Use the existing persistent SQLite path. Original MIME and attachments live in the same database as workspace data, so normal verified SQLite backups cover them together. Preserve MASTER_KEY_ENCRYPTION_KEY securely alongside the recovery procedure: passwords are hashed for authentication and encrypted for later settings retrieval. Never put the key, captured contents or SMTP credentials in logs or handover files.

Limits default to EMAIL_MAX_MESSAGE_BYTES=10485760, EMAIL_MAX_INBOX_BYTES=26214400, EMAIL_MAX_MESSAGES_PER_HOUR=120, EMAIL_RETENTION_DAYS=30. Retention cleanup runs on startup and hourly. Full/rate-limited inboxes return SMTP 452, oversized messages 552, and storage failures 451. Receipt is acknowledged only after storage succeeds. Inboxes never relay captured mail to named recipients.

After deployment, create a disposable inbox as an editor, copy its SMTP settings into a test sender, submit a message with HTML, text and an embedded image/attachment, then verify the reader and protected downloads. Replace credentials, confirm the old pair fails, delete the fixture and confirm storage usage falls. Also verify Viewer/Tester's read-only UI and a different organisation's access rejection. Use only authorised fixture recipients and inboxes. Public TCP reachability, the live certificate and this hosted smoke test remain unverified in the local UI work.

The web UI provides loading/retry and local action errors, prevents duplicate mutations, masks passwords, displays storage/retention, and refreshes on socket reconnect. SMTP settings work on smaller screens in a scrollable native dialog. Preview width controls are browser widths, not real email-client render tests. Email scripts, forms, remote resources and navigation are disabled; original source downloads remain attachments.
