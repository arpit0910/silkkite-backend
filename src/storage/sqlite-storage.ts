import { sealSecret, openSecret } from '../auth/encryption.js';
import { HttpMonitorSchema, type HttpMonitor } from '../services/http-monitor.js';
import { SidebarPreferencesSchema, mergeSidebarPreferences, type SidebarPreferencesPatch } from '../contracts/sidebar-preferences.js';
import { DesignRulesSchema, type DesignRules } from '../contracts/design-rules.js';
import type { CollectionReview } from '../contracts/collection-review.js';
import { MonitorPolicySchema, type MonitorPolicy } from '../services/monitor-policy.js';
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync, backup } from 'node:sqlite';
import {
  CollectionSchema,
  EnvironmentSchema,
  FolderSchema,
  RequestDefinitionSchema,
  RunResultSchema,
  SavedExampleSchema,
  WorkspaceSchema,
  type Collection,
  type Environment,
  type Folder,
  type RequestDefinition,
  type RunResult,
  type SavedExample,
  type SyncOperation,
  type Workspace,
} from '../contracts/index.js';

const MIGRATIONS: Array<{ version: number; name: string; sql: string }> = [
  {
    version: 1,
    name: '001_initial_schema',
    sql: `
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        applied_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS workspaces (
        id TEXT PRIMARY KEY,
        organisation_id TEXT NOT NULL,
        project_id TEXT NOT NULL,
        name TEXT NOT NULL,
        visibility TEXT NOT NULL,
        default_auth_json TEXT NOT NULL,
        version INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS collections (
        id TEXT PRIMARY KEY,
        workspace_id TEXT NOT NULL,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        auth_json TEXT NOT NULL,
        scripts_json TEXT NOT NULL,
        variables_json TEXT NOT NULL,
        sort_order INTEGER NOT NULL DEFAULT 0,
        version INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
      );
      CREATE TABLE IF NOT EXISTS folders (
        id TEXT PRIMARY KEY,
        workspace_id TEXT NOT NULL,
        collection_id TEXT NOT NULL,
        parent_folder_id TEXT,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        auth_json TEXT NOT NULL,
        scripts_json TEXT NOT NULL,
        sort_order INTEGER NOT NULL DEFAULT 0,
        version INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (collection_id) REFERENCES collections(id) ON DELETE CASCADE
      );
      CREATE TABLE IF NOT EXISTS requests (
        id TEXT PRIMARY KEY,
        workspace_id TEXT NOT NULL,
        collection_id TEXT NOT NULL,
        folder_id TEXT,
        name TEXT NOT NULL,
        protocol TEXT NOT NULL DEFAULT 'http',
        method TEXT NOT NULL DEFAULT 'GET',
        url_template TEXT NOT NULL DEFAULT '',
        config_json TEXT NOT NULL,
        sort_order INTEGER NOT NULL DEFAULT 0,
        version INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (collection_id) REFERENCES collections(id) ON DELETE CASCADE
      );
      CREATE TABLE IF NOT EXISTS environments (
        id TEXT PRIMARY KEY,
        workspace_id TEXT NOT NULL,
        name TEXT NOT NULL,
        variables_json TEXT NOT NULL,
        is_active INTEGER NOT NULL DEFAULT 0,
        version INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
      );
      CREATE TABLE IF NOT EXISTS saved_examples (
        id TEXT PRIMARY KEY,
        workspace_id TEXT NOT NULL,
        request_id TEXT NOT NULL,
        name TEXT NOT NULL,
        status_code INTEGER NOT NULL,
        status_text TEXT NOT NULL DEFAULT '',
        headers_json TEXT NOT NULL,
        body TEXT NOT NULL DEFAULT '',
        version INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        FOREIGN KEY (request_id) REFERENCES requests(id) ON DELETE CASCADE
      );
      CREATE TABLE IF NOT EXISTS run_history (
        run_id TEXT PRIMARY KEY,
        workspace_id TEXT NOT NULL,
        request_id TEXT,
        status TEXT NOT NULL,
        status_code INTEGER,
        method TEXT NOT NULL DEFAULT 'GET',
        url TEXT NOT NULL DEFAULT '',
        result_json TEXT NOT NULL,
        started_at TEXT NOT NULL,
        finished_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS sync_queue (
        operation_id TEXT PRIMARY KEY,
        idempotency_key TEXT NOT NULL UNIQUE,
        entity_type TEXT NOT NULL,
        entity_id TEXT NOT NULL,
        action TEXT NOT NULL,
        base_revision INTEGER NOT NULL,
        payload_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS tombstones (
        entity_type TEXT NOT NULL,
        entity_id TEXT NOT NULL,
        deleted_at TEXT NOT NULL,
        PRIMARY KEY (entity_type, entity_id)
      );
    `,
  },
  {
    version: 2,
    name: '002_users_and_invitations',
    sql: `
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        display_name TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS invitations (
        id TEXT PRIMARY KEY,
        organisation_id TEXT NOT NULL,
        email TEXT NOT NULL,
        role TEXT NOT NULL,
        token TEXT NOT NULL UNIQUE,
        invited_by TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending',
        created_at TEXT NOT NULL
      );
    `,
  },
  {
    version: 3,
    name: '003_lifecycle_and_collaboration',
    sql: `
      CREATE TABLE IF NOT EXISTS monitors (
        id TEXT PRIMARY KEY,
        workspace_id TEXT NOT NULL,
        collection_id TEXT NOT NULL,
        name TEXT NOT NULL,
        interval_minutes INTEGER NOT NULL DEFAULT 60,
        enabled INTEGER NOT NULL DEFAULT 1,
        last_run_at TEXT,
        last_status TEXT,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS revisions (
        id TEXT PRIMARY KEY,
        workspace_id TEXT NOT NULL,
        entity_type TEXT NOT NULL,
        entity_id TEXT NOT NULL,
        version INTEGER NOT NULL,
        snapshot_json TEXT NOT NULL,
        author_email TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS comments (
        id TEXT PRIMARY KEY,
        workspace_id TEXT NOT NULL,
        request_id TEXT NOT NULL,
        author_email TEXT NOT NULL,
        body TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS share_links (
        token TEXT PRIMARY KEY,
        workspace_id TEXT NOT NULL,
        collection_id TEXT NOT NULL,
        created_by TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
    `,
  },
  {
    version: 4,
    name: '004_collection_codes_and_links',
    sql: `
      CREATE TABLE IF NOT EXISTS collection_codes (
        collection_id TEXT PRIMARY KEY,
        code TEXT UNIQUE NOT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY (collection_id) REFERENCES collections(id) ON DELETE CASCADE
      );
      CREATE TABLE IF NOT EXISTS collection_links (
        user_id TEXT NOT NULL,
        collection_id TEXT NOT NULL,
        joined_at TEXT NOT NULL,
        PRIMARY KEY (user_id, collection_id),
        FOREIGN KEY (collection_id) REFERENCES collections(id) ON DELETE CASCADE
      );
    `,
  },
  {
    version: 5,
    name: '005_password_resets',
    sql: `
      CREATE TABLE IF NOT EXISTS password_resets (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        email TEXT NOT NULL,
        token_hash TEXT NOT NULL UNIQUE,
        expires_at TEXT NOT NULL,
        used_at TEXT,
        created_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_password_resets_user ON password_resets(user_id);
    `,
  },
  {
    version: 6,
    name: '006_orgs_and_members',
    sql: `
      CREATE TABLE IF NOT EXISTS organisations (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        slug TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS org_members (
        id TEXT PRIMARY KEY,
        organisation_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        email TEXT NOT NULL,
        display_name TEXT NOT NULL,
        role TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_org_members_org ON org_members(organisation_id);
    `,
  },
  {
    version: 7,
    name: '007_p8_enterprise_parity',
    sql: `
      CREATE TABLE IF NOT EXISTS api_specs (
        id TEXT PRIMARY KEY,
        workspace_id TEXT NOT NULL,
        name TEXT NOT NULL,
        format TEXT NOT NULL DEFAULT 'yaml',
        content TEXT NOT NULL,
        version INTEGER NOT NULL DEFAULT 1,
        updated_at TEXT NOT NULL,
        updated_by TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_api_specs_ws ON api_specs(workspace_id);

      ALTER TABLE share_links ADD COLUMN config_json TEXT;

      CREATE TABLE IF NOT EXISTS org_sso_scim (
        organisation_id TEXT PRIMARY KEY,
        config_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS scim_groups (
        id TEXT PRIMARY KEY,
        organisation_id TEXT NOT NULL,
        display_name TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'VIEWER',
        member_user_ids_json TEXT NOT NULL DEFAULT '[]',
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_scim_groups_org ON scim_groups(organisation_id);

      CREATE TABLE IF NOT EXISTS git_connections (
        id TEXT PRIMARY KEY,
        workspace_id TEXT NOT NULL,
        collection_id TEXT NOT NULL,
        provider TEXT NOT NULL,
        repo_url TEXT NOT NULL,
        branch TEXT NOT NULL DEFAULT 'main',
        file_path TEXT NOT NULL DEFAULT 'openapi.yaml',
        token TEXT NOT NULL DEFAULT '',
        last_synced_at TEXT,
        last_commit_sha TEXT,
        last_synced_content TEXT,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_git_connections_ws ON git_connections(workspace_id);

      CREATE TABLE IF NOT EXISTS runner_nodes (
        id TEXT PRIMARY KEY,
        workspace_id TEXT NOT NULL,
        name TEXT NOT NULL,
        region TEXT NOT NULL DEFAULT 'local',
        endpoint_url TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'online',
        max_vus INTEGER NOT NULL DEFAULT 250,
        last_heartbeat_at TEXT NOT NULL,
        capabilities_json TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_runner_nodes_ws ON runner_nodes(workspace_id);

      CREATE TABLE IF NOT EXISTS client_certificates (
        id TEXT PRIMARY KEY,
        workspace_id TEXT NOT NULL,
        host_pattern TEXT NOT NULL,
        cert_pem TEXT,
        key_pem TEXT,
        ca_pem TEXT,
        pfx_base64 TEXT,
        passphrase TEXT,
        enabled INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_client_certs_ws ON client_certificates(workspace_id);

      CREATE TABLE IF NOT EXISTS org_governance_policies (
        organisation_id TEXT PRIMARY KEY,
        policy_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `,
  },
  {
    version: 8,
    name: 'single_device_sessions_and_personal_access_tokens',
    sql: `
      CREATE TABLE IF NOT EXISTS user_sessions (
        user_id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL,
        device_label TEXT,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS personal_access_tokens (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        organisation_id TEXT NOT NULL,
        name TEXT NOT NULL,
        token_prefix TEXT NOT NULL,
        token_hash TEXT NOT NULL UNIQUE,
        scopes_json TEXT NOT NULL,
        expires_at TEXT,
        last_used_at TEXT,
        created_at TEXT NOT NULL,
        revoked_at TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_pat_user_org ON personal_access_tokens(user_id, organisation_id);
      CREATE INDEX IF NOT EXISTS idx_pat_hash ON personal_access_tokens(token_hash);
    `,
  },
  {
    version: 9,
    name: '009_email_verification',
    sql: `
      ALTER TABLE users ADD COLUMN email_verified_at TEXT;
      CREATE TABLE email_verifications (
        user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        token_hash TEXT NOT NULL UNIQUE,
        expires_at TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
    `,
  },
  {
    version: 10,
    name: '010_application_crash_reports',
    sql: `
      CREATE TABLE application_crash_reports (
        id TEXT PRIMARY KEY,
        source TEXT NOT NULL,
        error_name TEXT NOT NULL,
        location TEXT NOT NULL,
        frames_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE INDEX idx_crash_reports_time ON application_crash_reports(created_at DESC);
    `,
  },
  {
    version: 11,
    name: '011_seeded_platform_admins',
    sql: 'ALTER TABLE users ADD COLUMN platform_admin_seeded_at TEXT;',
  },
  {
    version: 12, name: '012_durable_monitors', sql: `
      ALTER TABLE monitors ADD COLUMN next_run_at TEXT;
      ALTER TABLE monitors ADD COLUMN lease_until TEXT;
      ALTER TABLE monitors ADD COLUMN lease_owner TEXT;
      ALTER TABLE monitors ADD COLUMN alert_webhook_url TEXT;
      ALTER TABLE monitors ADD COLUMN last_alert_status TEXT;
      UPDATE monitors SET next_run_at = strftime('%Y-%m-%dT%H:%M:%fZ', COALESCE(last_run_at, created_at), '+' || interval_minutes || ' minutes');
      CREATE INDEX idx_monitors_due ON monitors(enabled, next_run_at);
    `,
  },
  {
    version: 13, name: '013_operator_security_and_incidents', sql: `
      ALTER TABLE users ADD COLUMN mfa_secret TEXT;
      ALTER TABLE users ADD COLUMN mfa_pending_secret TEXT;
      ALTER TABLE users ADD COLUMN mfa_last_step INTEGER NOT NULL DEFAULT -1;
      ALTER TABLE users ADD COLUMN mfa_recovery_json TEXT NOT NULL DEFAULT '[]';
      ALTER TABLE application_crash_reports ADD COLUMN fingerprint TEXT;
      ALTER TABLE application_crash_reports ADD COLUMN release_id TEXT NOT NULL DEFAULT 'unknown';
      ALTER TABLE application_crash_reports ADD COLUMN request_id TEXT;
      ALTER TABLE application_crash_reports ADD COLUMN resolved_at TEXT;
      CREATE INDEX idx_crash_fingerprint ON application_crash_reports(fingerprint);
      CREATE TABLE platform_audit (id TEXT PRIMARY KEY, actor_id TEXT NOT NULL, action TEXT NOT NULL, resource_id TEXT NOT NULL, created_at TEXT NOT NULL);
    `,
  },
  { version: 14, name: '014_email_delivery_health', sql: `CREATE TABLE email_delivery_events (id INTEGER PRIMARY KEY, kind TEXT NOT NULL, delivered INTEGER NOT NULL, created_at TEXT NOT NULL);` },
  { version: 15, name: '015_persistent_docs_domains', sql: `CREATE TABLE docs_domains (host TEXT PRIMARY KEY, collection_id TEXT NOT NULL, token TEXT NOT NULL);` },
  { version: 16, name: '016_persistent_catalog', sql: `CREATE TABLE IF NOT EXISTS catalog_publications (collection_id TEXT PRIMARY KEY, organisation_id TEXT NOT NULL, published_by TEXT NOT NULL, published_at TEXT NOT NULL); CREATE INDEX IF NOT EXISTS idx_catalog_org ON catalog_publications(organisation_id);` },
  { version: 17, name: '017_free_team_workflows', sql: `
    ALTER TABLE catalog_publications ADD COLUMN owner TEXT NOT NULL DEFAULT '';
    ALTER TABLE catalog_publications ADD COLUMN lifecycle TEXT NOT NULL DEFAULT 'active';
    ALTER TABLE catalog_publications ADD COLUMN api_version TEXT NOT NULL DEFAULT '1.0.0';
    ALTER TABLE catalog_publications ADD COLUMN tags_json TEXT NOT NULL DEFAULT '[]';
    CREATE TABLE design_rules (workspace_id TEXT PRIMARY KEY, rules_json TEXT NOT NULL);
    CREATE TABLE catalog_imports (collection_id TEXT PRIMARY KEY, source_id TEXT NOT NULL, organisation_id TEXT NOT NULL, source_version TEXT NOT NULL, source_published_at TEXT NOT NULL);
    CREATE TABLE managed_secrets (id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, owner_id TEXT NOT NULL, name TEXT NOT NULL, ciphertext TEXT NOT NULL, origins_json TEXT NOT NULL, version INTEGER NOT NULL, updated_at TEXT NOT NULL, UNIQUE(workspace_id, owner_id, name));
    CREATE TABLE organisation_audit (id TEXT PRIMARY KEY, organisation_id TEXT NOT NULL, data_json TEXT NOT NULL, created_at TEXT NOT NULL);
    CREATE INDEX idx_org_audit ON organisation_audit(organisation_id, created_at);
    CREATE TABLE spec_baselines (id TEXT PRIMARY KEY, spec_id TEXT NOT NULL, version INTEGER NOT NULL, content TEXT NOT NULL, approved_by TEXT NOT NULL, approved_at TEXT NOT NULL, UNIQUE(spec_id, version));
    CREATE INDEX idx_spec_baselines ON spec_baselines(spec_id, version);
    CREATE TABLE collection_reviews (id TEXT PRIMARY KEY, organisation_id TEXT NOT NULL, source_id TEXT NOT NULL, target_id TEXT NOT NULL, data_json TEXT NOT NULL);
    CREATE INDEX idx_collection_reviews ON collection_reviews(organisation_id, target_id);
    CREATE TABLE monitor_policies (monitor_id TEXT PRIMARY KEY, policy_json TEXT NOT NULL, failures INTEGER NOT NULL DEFAULT 0, incident_open INTEGER NOT NULL DEFAULT 0, last_notified_at TEXT);
    CREATE TABLE monitor_samples (id INTEGER PRIMARY KEY, monitor_id TEXT NOT NULL, status TEXT NOT NULL, total_ms REAL NOT NULL, failed_requests INTEGER NOT NULL, failed_assertions INTEGER NOT NULL, created_at TEXT NOT NULL);
    CREATE INDEX idx_monitor_samples ON monitor_samples(monitor_id, id);
  ` },
  { version: 18, name: '018_user_sidebar_preferences', sql: `
    CREATE TABLE IF NOT EXISTS user_sidebar_preferences (
      user_id TEXT PRIMARY KEY,
      preferences_json TEXT NOT NULL
    );
  ` },
  { version: 19, name: '019_user_appearance_preferences', sql: `
    ALTER TABLE user_sidebar_preferences ADD COLUMN appearance_json TEXT NOT NULL DEFAULT '{}';
    UPDATE user_sidebar_preferences SET
      appearance_json = json_object(
        'theme', COALESCE(json_extract(preferences_json, '$.theme'), 'system'),
        'density', COALESCE(json_extract(preferences_json, '$.density'), 'compact'),
        'responseLayout', COALESCE(json_extract(preferences_json, '$.responseLayout'), 'split')
      ),
      preferences_json = json_remove(preferences_json, '$.theme', '$.density', '$.responseLayout');
  ` },
  { version: 20, name: '020_http_monitors', sql: `
    ALTER TABLE monitors ADD COLUMN version INTEGER NOT NULL DEFAULT 1;
    ALTER TABLE monitors ADD COLUMN notify_email TEXT;
    CREATE TABLE monitor_targets (monitor_id TEXT PRIMARY KEY REFERENCES monitors(id) ON DELETE CASCADE, kind TEXT NOT NULL, display_url TEXT NOT NULL, config_ciphertext TEXT NOT NULL);
    ALTER TABLE monitor_samples ADD COLUMN reason TEXT;
    ALTER TABLE monitor_samples ADD COLUMN status_code INTEGER;
  ` },
  { version: 21, name: '021_workspace_requests', sql: `
    CREATE TABLE requests_next (
      id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, collection_id TEXT, folder_id TEXT,
      name TEXT NOT NULL, protocol TEXT NOT NULL DEFAULT 'http', method TEXT NOT NULL DEFAULT 'GET', url_template TEXT NOT NULL DEFAULT '',
      config_json TEXT NOT NULL, sort_order INTEGER NOT NULL DEFAULT 0, version INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
      FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
      FOREIGN KEY (collection_id) REFERENCES collections(id) ON DELETE CASCADE,
      CHECK (collection_id IS NOT NULL OR folder_id IS NULL)
    );
    INSERT INTO requests_next SELECT id, workspace_id, collection_id, folder_id, name, protocol, method, url_template, config_json, sort_order, version, created_at, updated_at FROM requests;
    DROP TABLE requests;
    ALTER TABLE requests_next RENAME TO requests;
    CREATE INDEX idx_requests_workspace ON requests(workspace_id, collection_id, sort_order);
  ` },
  { version: 22, name: '022_email_testing', sql: `
    CREATE TABLE email_inboxes (
      id TEXT PRIMARY KEY, organisation_id TEXT NOT NULL, created_by TEXT NOT NULL,
      name TEXT NOT NULL, address TEXT NOT NULL UNIQUE, username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
    );
    CREATE INDEX idx_email_inboxes_org ON email_inboxes(organisation_id, created_at DESC);
    CREATE TABLE captured_emails (
      id TEXT PRIMARY KEY, inbox_id TEXT NOT NULL REFERENCES email_inboxes(id) ON DELETE CASCADE,
      from_json TEXT NOT NULL, to_json TEXT NOT NULL, cc_json TEXT NOT NULL,
      envelope_recipients_json TEXT NOT NULL, subject TEXT NOT NULL, headers_json TEXT NOT NULL,
      text_body TEXT NOT NULL, html_body TEXT NOT NULL, message_id TEXT NOT NULL DEFAULT '',
      raw_email BLOB NOT NULL, raw_size INTEGER NOT NULL, received_at TEXT NOT NULL
    );
    CREATE INDEX idx_captured_emails_inbox ON captured_emails(inbox_id, received_at DESC);
    CREATE TABLE captured_email_attachments (
      id TEXT PRIMARY KEY, email_id TEXT NOT NULL REFERENCES captured_emails(id) ON DELETE CASCADE,
      filename TEXT NOT NULL, content_type TEXT NOT NULL, content BLOB NOT NULL, size_bytes INTEGER NOT NULL
    );
    CREATE INDEX idx_email_attachments_email ON captured_email_attachments(email_id);
  ` },
  { version: 23, name: '023_email_workspace_ownership', sql: `
    DROP INDEX IF EXISTS idx_email_inboxes_org;
    DROP INDEX IF EXISTS idx_captured_emails_inbox;
    DROP INDEX IF EXISTS idx_email_attachments_email;
    ALTER TABLE captured_email_attachments RENAME TO captured_email_attachments_old;
    ALTER TABLE captured_emails RENAME TO captured_emails_old;
    ALTER TABLE email_inboxes RENAME TO email_inboxes_old;
    CREATE TABLE email_inboxes_next (
      id TEXT PRIMARY KEY, organisation_id TEXT NOT NULL,
      workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      created_by TEXT NOT NULL, name TEXT NOT NULL, address TEXT NOT NULL UNIQUE,
      username TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL, updated_at TEXT NOT NULL
    );
    INSERT INTO email_inboxes_next SELECT i.id,i.organisation_id,
      COALESCE((SELECT w.id FROM workspaces w WHERE w.organisation_id=i.organisation_id ORDER BY w.created_at LIMIT 1),(SELECT id FROM workspaces ORDER BY created_at LIMIT 1)),
      i.created_by,i.name,i.address,i.username,i.password_hash,i.created_at,i.updated_at FROM email_inboxes_old i;
    CREATE TABLE captured_emails_next (
      id TEXT PRIMARY KEY, inbox_id TEXT NOT NULL REFERENCES email_inboxes_next(id) ON DELETE CASCADE,
      from_json TEXT NOT NULL,to_json TEXT NOT NULL,cc_json TEXT NOT NULL,envelope_recipients_json TEXT NOT NULL,
      subject TEXT NOT NULL,headers_json TEXT NOT NULL,text_body TEXT NOT NULL,html_body TEXT NOT NULL,
      message_id TEXT NOT NULL DEFAULT '',raw_email BLOB NOT NULL,raw_size INTEGER NOT NULL,received_at TEXT NOT NULL
    );
    INSERT INTO captured_emails_next SELECT id,inbox_id,from_json,to_json,cc_json,envelope_recipients_json,subject,headers_json,text_body,html_body,message_id,raw_email,raw_size,received_at FROM captured_emails_old;
    CREATE TABLE captured_email_attachments_next (
      id TEXT PRIMARY KEY,email_id TEXT NOT NULL REFERENCES captured_emails_next(id) ON DELETE CASCADE,
      filename TEXT NOT NULL,content_type TEXT NOT NULL,content BLOB NOT NULL,size_bytes INTEGER NOT NULL
    );
    INSERT INTO captured_email_attachments_next SELECT id,email_id,filename,content_type,content,size_bytes FROM captured_email_attachments_old;
    DROP TABLE captured_email_attachments_old;
    DROP TABLE captured_emails_old;
    DROP TABLE email_inboxes_old;
    ALTER TABLE email_inboxes_next RENAME TO email_inboxes;
    ALTER TABLE captured_emails_next RENAME TO captured_emails;
    ALTER TABLE captured_email_attachments_next RENAME TO captured_email_attachments;
    CREATE INDEX idx_email_inboxes_org ON email_inboxes(organisation_id,workspace_id,created_at DESC);
    CREATE INDEX idx_captured_emails_inbox ON captured_emails(inbox_id,received_at DESC);
    CREATE INDEX idx_email_attachments_email ON captured_email_attachments(email_id);
  ` },
  { version: 24, name: '024_email_inline_attachments', sql: `
    ALTER TABLE captured_email_attachments ADD COLUMN content_id TEXT NOT NULL DEFAULT '';
    ALTER TABLE captured_email_attachments ADD COLUMN is_inline INTEGER NOT NULL DEFAULT 0;
  ` },
  { version: 25, name: '025_encrypted_email_credentials', sql: `
    ALTER TABLE email_inboxes ADD COLUMN password_ciphertext TEXT;
  ` },

];

export class ConflictError extends Error {
  readonly code = 'VERSION_CONFLICT';
  readonly serverVersion: number;
  readonly expectedVersion: number;
  readonly serverState?: unknown;

  constructor(
    entityType: string,
    id: string,
    expectedVersion: number,
    serverVersion: number,
    serverState?: unknown,
  ) {
    super(`Version conflict on ${entityType} ${id}: expected ${expectedVersion}, found ${serverVersion}`);
    this.name = 'ConflictError';
    this.expectedVersion = expectedVersion;
    this.serverVersion = serverVersion;
    this.serverState = serverState;
  }
}

export class SqliteStorage {
  private readonly db: DatabaseSync;

  constructor(dbPath: string) {
    if (dbPath !== ':memory:') mkdirSync(dirname(dbPath), { recursive: true });
    this.db = new DatabaseSync(dbPath);
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.runMigrations();
  }

  createEmailInbox(input: { id: string; organisationId: string; workspaceId: string; createdBy: string; name: string; address: string; username: string; passwordHash: string; passwordCiphertext: string; now: string }) {
    this.db.prepare('INSERT INTO email_inboxes(id,organisation_id,workspace_id,created_by,name,address,username,password_hash,password_ciphertext,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)').run(input.id,input.organisationId,input.workspaceId,input.createdBy,input.name,input.address,input.username,input.passwordHash,input.passwordCiphertext,input.now,input.now);
  }

  findEmailInboxByUsername(username: string) {
    return this.db.prepare('SELECT * FROM email_inboxes WHERE username=?').get(username) as Record<string, unknown> | undefined;
  }

  findEmailInboxById(id: string) {
    return this.db.prepare('SELECT * FROM email_inboxes WHERE id=?').get(id) as Record<string, unknown> | undefined;
  }

  findEmailInbox(organisationId: string, id: string) {
    return this.db.prepare('SELECT * FROM email_inboxes WHERE organisation_id=? AND id=?').get(organisationId,id) as Record<string, unknown> | undefined;
  }

  listEmailInboxes(organisationId: string, workspaceId: string) {
    return this.db.prepare(`SELECT i.id,i.name,i.address,i.created_at,
      (SELECT COUNT(*) FROM captured_emails e WHERE e.inbox_id=i.id) AS message_count,
      (SELECT COALESCE(SUM(e.raw_size+(SELECT COALESCE(SUM(a.size_bytes),0) FROM captured_email_attachments a WHERE a.email_id=e.id)),0) FROM captured_emails e WHERE e.inbox_id=i.id) AS storage_bytes
      FROM email_inboxes i WHERE i.organisation_id=? AND i.workspace_id=? ORDER BY i.updated_at DESC`).all(organisationId,workspaceId) as Array<Record<string, unknown>>;
  }

  renameEmailInbox(organisationId: string, id: string, name: string, now: string): boolean {
    return this.db.prepare('UPDATE email_inboxes SET name=?,updated_at=? WHERE organisation_id=? AND id=?').run(name,now,organisationId,id).changes > 0;
  }

  rotateEmailInboxCredentials(organisationId: string, id: string, username: string, passwordHash: string, passwordCiphertext: string, now: string): boolean {
    return this.db.prepare('UPDATE email_inboxes SET username=?,password_hash=?,password_ciphertext=?,updated_at=? WHERE organisation_id=? AND id=?').run(username,passwordHash,passwordCiphertext,now,organisationId,id).changes > 0;
  }

  deleteEmailInbox(organisationId: string, id: string): boolean {
    return this.db.prepare('DELETE FROM email_inboxes WHERE organisation_id=? AND id=?').run(organisationId,id).changes > 0;
  }

  emailInboxUsage(organisationId: string, inboxId: string): number | null {
    const row = this.db.prepare('SELECT COALESCE(SUM(e.raw_size+(SELECT COALESCE(SUM(a.size_bytes),0) FROM captured_email_attachments a WHERE a.email_id=e.id)),0) AS used FROM email_inboxes i LEFT JOIN captured_emails e ON e.inbox_id=i.id WHERE i.organisation_id=? AND i.id=?').get(organisationId,inboxId) as { used: number } | undefined;
    return row ? Number(row.used) : null;
  }

  countEmailMessagesSince(inboxId: string, since: string): number {
    return Number((this.db.prepare('SELECT COUNT(*) AS total FROM captured_emails WHERE inbox_id=? AND received_at>=?').get(inboxId,since) as { total: number }).total);
  }

  saveCapturedEmail(input: { id: string; inboxId: string; from: string; to: string; cc: string; recipients: string; subject: string; headers: string; text: string; html: string; messageId: string; raw: Buffer; receivedAt: string; attachments: Array<{ id: string; filename: string; contentType: string; content: Buffer; size: number; contentId: string; inline: boolean }> }) {
    this.transaction(() => {
      this.db.prepare('INSERT INTO captured_emails(id,inbox_id,from_json,to_json,cc_json,envelope_recipients_json,subject,headers_json,text_body,html_body,message_id,raw_email,raw_size,received_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(input.id,input.inboxId,input.from,input.to,input.cc,input.recipients,input.subject,input.headers,input.text,input.html,input.messageId,input.raw,input.raw.length,input.receivedAt);
      const insert = this.db.prepare('INSERT INTO captured_email_attachments(id,email_id,filename,content_type,content,size_bytes,content_id,is_inline) VALUES(?,?,?,?,?,?,?,?)');
      for (const attachment of input.attachments) insert.run(attachment.id,input.id,attachment.filename,attachment.contentType,attachment.content,attachment.size,attachment.contentId,attachment.inline?1:0);
    });
  }

  listCapturedEmails(organisationId: string, inboxId: string, query: string, limit: number, offset: number) {
    const pattern = `%${query.replace(/[%_]/g, '')}%`;
    const where = `e.inbox_id=? AND i.organisation_id=? AND (?='' OR e.subject LIKE ? OR e.from_json LIKE ? OR e.to_json LIKE ? OR e.cc_json LIKE ? OR e.envelope_recipients_json LIKE ?)`;
    const params = [inboxId,organisationId,query,pattern,pattern,pattern,pattern,pattern];
    const total = Number((this.db.prepare(`SELECT COUNT(*) AS n FROM captured_emails e JOIN email_inboxes i ON i.id=e.inbox_id WHERE ${where}`).get(...params) as { n: number }).n);
    const rows = this.db.prepare(`SELECT e.id,e.from_json,e.to_json,e.cc_json,e.envelope_recipients_json,e.subject,e.received_at FROM captured_emails e JOIN email_inboxes i ON i.id=e.inbox_id WHERE ${where} ORDER BY e.received_at DESC LIMIT ? OFFSET ?`).all(...params,limit,offset) as Array<Record<string, unknown>>;
    return { total, rows };
  }

  getCapturedEmail(organisationId: string, inboxId: string, messageId: string) {
    const row = this.db.prepare('SELECT e.* FROM captured_emails e JOIN email_inboxes i ON i.id=e.inbox_id WHERE i.organisation_id=? AND e.inbox_id=? AND e.id=?').get(organisationId,inboxId,messageId) as Record<string, unknown> | undefined;
    if (!row) return null;
    const attachments = this.db.prepare('SELECT id,filename,content_type,size_bytes,content_id,is_inline FROM captured_email_attachments WHERE email_id=? ORDER BY filename').all(messageId) as Array<Record<string, unknown>>;
    return { row, attachments };
  }

  getCapturedEmailSource(organisationId: string, inboxId: string, messageId: string) {
    return this.db.prepare('SELECT e.raw_email FROM captured_emails e JOIN email_inboxes i ON i.id=e.inbox_id WHERE i.organisation_id=? AND e.inbox_id=? AND e.id=?').get(organisationId,inboxId,messageId) as { raw_email: Uint8Array } | undefined;
  }

  getCapturedEmailAttachment(organisationId: string, inboxId: string, messageId: string, attachmentId: string) {
    return this.db.prepare('SELECT a.filename,a.content_type,a.content FROM captured_email_attachments a JOIN captured_emails e ON e.id=a.email_id JOIN email_inboxes i ON i.id=e.inbox_id WHERE i.organisation_id=? AND e.inbox_id=? AND e.id=? AND a.id=?').get(organisationId,inboxId,messageId,attachmentId) as { filename: string; content_type: string; content: Uint8Array } | undefined;
  }

  deleteCapturedEmail(organisationId: string, inboxId: string, messageId: string): boolean {
    return this.db.prepare('DELETE FROM captured_emails WHERE id=? AND inbox_id=? AND EXISTS(SELECT 1 FROM email_inboxes WHERE id=? AND organisation_id=?)').run(messageId,inboxId,inboxId,organisationId).changes > 0;
  }

  clearCapturedEmails(organisationId: string, inboxId: string): number {
    return Number(this.db.prepare('DELETE FROM captured_emails WHERE inbox_id=? AND EXISTS(SELECT 1 FROM email_inboxes WHERE id=? AND organisation_id=?)').run(inboxId,inboxId,organisationId).changes);
  }

  cleanupCapturedEmails(before: string): number {
    return Number(this.db.prepare('DELETE FROM captured_emails WHERE received_at < ?').run(before).changes);
  }

  getSidebarPreferences(userId: string) {
    const row = this.db.prepare('SELECT preferences_json, appearance_json FROM user_sidebar_preferences WHERE user_id = ?').get(userId) as { preferences_json: string; appearance_json: string } | undefined;
    return SidebarPreferencesSchema.parse(row ? { ...JSON.parse(row.preferences_json), ...JSON.parse(row.appearance_json) } : {});
  }

  patchSidebarPreferences(userId: string, patch: SidebarPreferencesPatch) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const preferences = mergeSidebarPreferences(this.getSidebarPreferences(userId), patch);
      const { position, expandedByWorkspace, ...appearance } = preferences;
      this.db.prepare(`INSERT INTO user_sidebar_preferences (user_id, preferences_json, appearance_json) VALUES (?, ?, ?)
        ON CONFLICT(user_id) DO UPDATE SET preferences_json = excluded.preferences_json, appearance_json = excluded.appearance_json`).run(userId, JSON.stringify({ position, expandedByWorkspace }), JSON.stringify(appearance));
      this.db.exec('COMMIT');
      return preferences;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  async backupTo(path: string) {
    await backup(this.db, path);
    const copy = new DatabaseSync(path, { readOnly: true });
    try { if ((copy.prepare('PRAGMA integrity_check').get() as { integrity_check: string }).integrity_check !== 'ok') throw new Error('Backup integrity check failed.'); }
    finally { copy.close(); }
  }
  checkReadiness() {
    this.db.exec('BEGIN IMMEDIATE');
    try { this.db.prepare('SELECT COUNT(*) FROM schema_migrations').get(); this.db.exec('ROLLBACK'); return true; }
    catch (error) { this.db.exec('ROLLBACK'); throw error; }
  }

  private runMigrations(): void {
    this.db.exec(
      'CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL);',
    );
    const applied = new Set<number>(
      (this.db.prepare('SELECT version FROM schema_migrations').all() as Array<{ version: number }>).map(
        (r) => r.version,
      ),
    );
    for (const migration of MIGRATIONS) {
      if (applied.has(migration.version)) continue;
      // Rebuilding requests must preserve dependent saved examples without cascading deletes.
      if (migration.version === 21 || migration.version === 23) this.db.exec('PRAGMA foreign_keys = OFF');
      this.db.exec('BEGIN;');
      try {
        this.db.exec(migration.sql);
        if ((migration.version === 21 || migration.version === 23) && this.db.prepare('PRAGMA foreign_key_check').all().length) throw new Error(`Migration ${migration.version} failed foreign key validation.`);
        this.db
          .prepare('INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)')
          .run(migration.version, migration.name, new Date().toISOString());
        this.db.exec('COMMIT;');
      } catch (err) {
        this.db.exec('ROLLBACK;');
        throw err;
      } finally { if (migration.version === 21 || migration.version === 23) this.db.exec('PRAGMA foreign_keys = ON'); }
    }
  }

  transaction<T>(operation: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try { const value = operation(); this.db.exec('COMMIT'); return value; }
    catch (error) { this.db.exec('ROLLBACK'); throw error; }
  }

  close(): void {
    this.db.close();
  }

  listWorkspaces(): Workspace[] {
    const rows = this.db.prepare('SELECT * FROM workspaces ORDER BY created_at ASC').all() as Array<
      Record<string, unknown>
    >;
    return rows.map((r) =>
      WorkspaceSchema.parse({
        id: r.id,
        organisationId: r.organisation_id,
        projectId: r.project_id,
        name: r.name,
        visibility: r.visibility,
        defaultAuth: JSON.parse(String(r.default_auth_json)),
        version: r.version,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
      }),
    );
  }

  upsertWorkspace(ws: Workspace): Workspace {
    const parsed = WorkspaceSchema.parse(ws);
    const now = new Date().toISOString();
    const createdAt = parsed.createdAt ?? now;
    const updatedAt = parsed.updatedAt ?? now;
    this.db
      .prepare(
        `INSERT INTO workspaces (id, organisation_id, project_id, name, visibility, default_auth_json, version, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           name = excluded.name,
           visibility = excluded.visibility,
           default_auth_json = excluded.default_auth_json,
           version = excluded.version,
           updated_at = excluded.updated_at`,
      )
      .run(
        parsed.id,
        parsed.organisationId,
        parsed.projectId,
        parsed.name,
        parsed.visibility,
        JSON.stringify(parsed.defaultAuth),
        parsed.version,
        createdAt,
        updatedAt,
      );
    return { ...parsed, createdAt, updatedAt };
  }

  listCollections(workspaceId: string): Collection[] {
    const rows = this.db
      .prepare('SELECT * FROM collections WHERE workspace_id = ? ORDER BY sort_order ASC, created_at ASC')
      .all(workspaceId) as Array<Record<string, unknown>>;
    return rows.map((r) =>
      CollectionSchema.parse({
        id: r.id,
        workspaceId: r.workspace_id,
        name: r.name,
        description: r.description,
        auth: JSON.parse(String(r.auth_json)),
        scripts: JSON.parse(String(r.scripts_json)),
        variables: JSON.parse(String(r.variables_json)),
        sortOrder: r.sort_order,
        version: r.version,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
      }),
    );
  }

  getCollection(id: string | null): Collection | null {
    if (id === null) return null;
    const r = this.db.prepare('SELECT * FROM collections WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    if (!r) return null;
    return CollectionSchema.parse({
      id: r.id,
      workspaceId: r.workspace_id,
      name: r.name,
      description: r.description,
      auth: JSON.parse(String(r.auth_json)),
      scripts: JSON.parse(String(r.scripts_json)),
      variables: JSON.parse(String(r.variables_json)),
      sortOrder: r.sort_order,
      version: r.version,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    });
  }

  getOrCreateCollectionCode(collectionId: string): string {
    const existing = this.db
      .prepare('SELECT code FROM collection_codes WHERE collection_id = ?')
      .get(collectionId) as { code: string } | undefined;
    if (existing) return existing.code;

    const now = new Date().toISOString();
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const code = `PP-${randomBytes(3).toString('hex').toUpperCase()}`;
      try {
        this.db
          .prepare('INSERT INTO collection_codes (collection_id, code, created_at) VALUES (?, ?, ?)')
          .run(collectionId, code, now);
        return code;
      } catch {
        // retry on rare collision
      }
    }
    throw new Error('Failed to allocate unique collection code');
  }

  getCollectionByCode(rawCode: string): Collection | null {
    const normalized = rawCode.trim().toUpperCase();
    if (!normalized) return null;
    const row = this.db
      .prepare('SELECT collection_id FROM collection_codes WHERE UPPER(code) = ?')
      .get(normalized) as { collection_id: string } | undefined;
    if (!row) return null;
    return this.getCollection(row.collection_id);
  }

  linkUserToCollection(userId: string, collectionId: string): void {
    const now = new Date().toISOString();
    this.db
      .prepare('INSERT OR IGNORE INTO collection_links (user_id, collection_id, joined_at) VALUES (?, ?, ?)')
      .run(userId, collectionId, now);
  }

  unlinkUserFromCollection(userId: string, collectionId: string): boolean {
    const res = this.db
      .prepare('DELETE FROM collection_links WHERE user_id = ? AND collection_id = ?')
      .run(userId, collectionId);
    return res.changes > 0;
  }

  isUserLinkedToCollection(userId: string, collectionId: string | null): boolean {
    if (collectionId === null) return false;
    const row = this.db
      .prepare('SELECT 1 FROM collection_links WHERE user_id = ? AND collection_id = ?')
      .get(userId, collectionId);
    return Boolean(row);
  }

  listCollectionJoinedUsers(collectionId: string): Array<{
    userId: string;
    email: string;
    displayName: string;
    joinedAt: string;
  }> {
    const rows = this.db
      .prepare(
        `SELECT l.user_id, l.joined_at, u.email, u.display_name
         FROM collection_links l
         LEFT JOIN users u ON u.id = l.user_id
         WHERE l.collection_id = ?
         ORDER BY l.joined_at DESC`,
      )
      .all(collectionId) as Array<{
      user_id: string;
      joined_at: string;
      email: string | null;
      display_name: string | null;
    }>;
    return rows.map((r) => ({
      userId: r.user_id,
      email: r.email ?? r.user_id,
      displayName: r.display_name ?? r.email ?? 'Joined User',
      joinedAt: r.joined_at,
    }));
  }

  listLinkedCollectionsForUser(userId: string): Collection[] {
    const rows = this.db
      .prepare(
        `SELECT c.* FROM collections c
         INNER JOIN collection_links l ON l.collection_id = c.id
         WHERE l.user_id = ?
         ORDER BY c.sort_order ASC, c.name ASC`,
      )
      .all(userId) as Array<Record<string, unknown>>;
    return rows.map((r) =>
      CollectionSchema.parse({
        id: r.id,
        workspaceId: r.workspace_id,
        name: r.name,
        description: r.description,
        auth: JSON.parse(String(r.auth_json)),
        scripts: JSON.parse(String(r.scripts_json)),
        variables: JSON.parse(String(r.variables_json)),
        sortOrder: r.sort_order,
        version: r.version,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
      }),
    );
  }

  saveCollection(collection: Collection, expectedVersion?: number): Collection {
    const parsed = CollectionSchema.parse(collection);
    const existing = this.getCollection(parsed.id);
    const now = new Date().toISOString();
    if (existing) {
      if (existing.workspaceId !== parsed.workspaceId) throw new Error('Collection ownership cannot change');
      if (expectedVersion !== undefined && existing.version !== expectedVersion) {
        throw new ConflictError('collection', parsed.id, expectedVersion, existing.version);
      }
      const nextVersion = existing.version + 1;
      this.db
        .prepare(
          `UPDATE collections SET name = ?, description = ?, auth_json = ?, scripts_json = ?, variables_json = ?, sort_order = ?, version = ?, updated_at = ? WHERE id = ?`,
        )
        .run(
          parsed.name,
          parsed.description,
          JSON.stringify(parsed.auth),
          JSON.stringify(parsed.scripts),
          JSON.stringify(parsed.variables),
          parsed.sortOrder,
          nextVersion,
          now,
          parsed.id,
        );
      return { ...parsed, version: nextVersion, createdAt: existing.createdAt, updatedAt: now };
    }
    const createdAt = parsed.createdAt ?? now;
    this.db
      .prepare(
        `INSERT INTO collections (id, workspace_id, name, description, auth_json, scripts_json, variables_json, sort_order, version, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        parsed.id,
        parsed.workspaceId,
        parsed.name,
        parsed.description,
        JSON.stringify(parsed.auth),
        JSON.stringify(parsed.scripts),
        JSON.stringify(parsed.variables),
        parsed.sortOrder,
        parsed.version,
        createdAt,
        now,
      );
    return { ...parsed, createdAt, updatedAt: now };
  }

  deleteCollection(id: string): boolean {
    const res = this.db.prepare('DELETE FROM collections WHERE id = ?').run(id);
    if (res.changes > 0) {
      this.recordTombstone('collection', id);
      return true;
    }
    return false;
  }

  listFolders(collectionId: string): Folder[] {
    const rows = this.db
      .prepare('SELECT * FROM folders WHERE collection_id = ? ORDER BY sort_order ASC, created_at ASC')
      .all(collectionId) as Array<Record<string, unknown>>;
    return rows.map((r) => this.mapFolderRow(r));
  }

  getFolder(id: string): Folder | null {
    const r = this.db.prepare('SELECT * FROM folders WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    return r ? this.mapFolderRow(r) : null;
  }

  private mapFolderRow(r: Record<string, unknown>): Folder {
    return FolderSchema.parse({
      id: r.id,
      workspaceId: r.workspace_id,
      collectionId: r.collection_id,
      parentFolderId: r.parent_folder_id ?? null,
      name: r.name,
      description: r.description,
      auth: JSON.parse(String(r.auth_json)),
      scripts: JSON.parse(String(r.scripts_json)),
      sortOrder: r.sort_order,
      version: r.version,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    });
  }

  saveFolder(folder: Folder, expectedVersion?: number): Folder {
    const parsed = FolderSchema.parse(folder);
    if (parsed.parentFolderId) {
      if (parsed.parentFolderId === parsed.id) throw new Error('Folder cannot be its own parent');
      let cursor: string | null = parsed.parentFolderId;
      const visited = new Set<string>([parsed.id]);
      while (cursor) {
        if (visited.has(cursor)) throw new Error('Folder cycle detected');
        visited.add(cursor);
        const parent = this.getFolder(cursor);
        cursor = parent ? parent.parentFolderId : null;
      }
    }

    const existing = this.getFolder(parsed.id);
    const now = new Date().toISOString();
    if (existing) {
      if (expectedVersion !== undefined && existing.version !== expectedVersion) {
        throw new ConflictError('folder', parsed.id, expectedVersion, existing.version);
      }
      const nextVersion = existing.version + 1;
      this.db
        .prepare(
          `UPDATE folders SET collection_id = ?, parent_folder_id = ?, name = ?, description = ?, auth_json = ?, scripts_json = ?, sort_order = ?, version = ?, updated_at = ? WHERE id = ?`,
        )
        .run(
          parsed.collectionId,
          parsed.parentFolderId,
          parsed.name,
          parsed.description,
          JSON.stringify(parsed.auth),
          JSON.stringify(parsed.scripts),
          parsed.sortOrder,
          nextVersion,
          now,
          parsed.id,
        );
      if (existing.collectionId !== parsed.collectionId) {
        const allFolders = this.listFolders(existing.collectionId);
        const descendantIds = new Set<string>([parsed.id]);
        let added = true;
        while (added) {
          added = false;
          for (const f of allFolders) {
            if (f.parentFolderId && descendantIds.has(f.parentFolderId) && !descendantIds.has(f.id)) {
              descendantIds.add(f.id);
              added = true;
            }
          }
        }
        const updateChildFolder = this.db.prepare('UPDATE folders SET collection_id = ?, updated_at = ? WHERE id = ?');
        const updateChildReq = this.db.prepare('UPDATE requests SET collection_id = ?, updated_at = ? WHERE folder_id = ?');
        for (const fid of descendantIds) {
          if (fid !== parsed.id) {
            updateChildFolder.run(parsed.collectionId, now, fid);
          }
          updateChildReq.run(parsed.collectionId, now, fid);
        }
      }
      return { ...parsed, version: nextVersion, createdAt: existing.createdAt, updatedAt: now };
    }
    const createdAt = parsed.createdAt ?? now;
    this.db
      .prepare(
        `INSERT INTO folders (id, workspace_id, collection_id, parent_folder_id, name, description, auth_json, scripts_json, sort_order, version, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        parsed.id,
        parsed.workspaceId,
        parsed.collectionId,
        parsed.parentFolderId,
        parsed.name,
        parsed.description,
        JSON.stringify(parsed.auth),
        JSON.stringify(parsed.scripts),
        parsed.sortOrder,
        parsed.version,
        createdAt,
        now,
      );
    return { ...parsed, createdAt, updatedAt: now };
  }

  deleteFolder(id: string): boolean {
    const res = this.db.prepare('DELETE FROM folders WHERE id = ?').run(id);
    if (res.changes > 0) {
      this.recordTombstone('folder', id);
      return true;
    }
    return false;
  }

  listRequests(collectionId: string): RequestDefinition[] {
    const rows = this.db
      .prepare('SELECT * FROM requests WHERE collection_id = ? ORDER BY sort_order ASC, created_at ASC')
      .all(collectionId) as Array<Record<string, unknown>>;
    return rows.map((r) => this.mapRequestRow(r));
  }

  listWorkspaceRequests(workspaceId: string): RequestDefinition[] {
    return (this.db.prepare('SELECT * FROM requests WHERE workspace_id = ? ORDER BY sort_order, created_at').all(workspaceId) as Array<Record<string, unknown>>).map(row => this.mapRequestRow(row));
  }

  getRequest(id: string): RequestDefinition | null {
    const r = this.db.prepare('SELECT * FROM requests WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    return r ? this.mapRequestRow(r) : null;
  }

  private mapRequestRow(r: Record<string, unknown>): RequestDefinition {
    const cfg = JSON.parse(String(r.config_json)) as Record<string, unknown>;
    return RequestDefinitionSchema.parse({
      ...cfg,
      id: r.id,
      workspaceId: r.workspace_id,
      collectionId: r.collection_id,
      folderId: r.folder_id ?? null,
      name: r.name,
      protocol: r.protocol,
      method: r.method,
      urlTemplate: r.url_template,
      sortOrder: r.sort_order,
      version: r.version,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    });
  }

  saveRequest(reqDef: RequestDefinition, expectedVersion?: number): RequestDefinition {
    const parsed = RequestDefinitionSchema.parse(reqDef);
    const existing = this.getRequest(parsed.id);
    const now = new Date().toISOString();
    const configJson = JSON.stringify({
      queryParams: parsed.queryParams,
      headers: parsed.headers,
      auth: parsed.auth,
      body: parsed.body,
      scripts: parsed.scripts,
      settings: parsed.settings,
      documentation: parsed.documentation,
    });

    if (existing) {
      if (existing.workspaceId !== parsed.workspaceId) throw new Error('Request ownership cannot change');
      if (expectedVersion !== undefined && existing.version !== expectedVersion) {
        throw new ConflictError('request', parsed.id, expectedVersion, existing.version, existing);
      }
      const nextVersion = existing.version + 1;
      this.db
        .prepare(
          `UPDATE requests SET collection_id = ?, folder_id = ?, name = ?, protocol = ?, method = ?, url_template = ?, config_json = ?, sort_order = ?, version = ?, updated_at = ? WHERE id = ?`,
        )
        .run(
          parsed.collectionId,
          parsed.folderId,
          parsed.name,
          parsed.protocol,
          parsed.method,
          parsed.urlTemplate,
          configJson,
          parsed.sortOrder,
          nextVersion,
          now,
          parsed.id,
        );
      return { ...parsed, version: nextVersion, createdAt: existing.createdAt, updatedAt: now };
    }

    const createdAt = parsed.createdAt ?? now;
    this.db
      .prepare(
        `INSERT INTO requests (id, workspace_id, collection_id, folder_id, name, protocol, method, url_template, config_json, sort_order, version, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        parsed.id,
        parsed.workspaceId,
        parsed.collectionId,
        parsed.folderId,
        parsed.name,
        parsed.protocol,
        parsed.method,
        parsed.urlTemplate,
        configJson,
        parsed.sortOrder,
        parsed.version,
        createdAt,
        now,
      );
    return { ...parsed, createdAt, updatedAt: now };
  }

  deleteRequest(id: string): boolean {
    const res = this.db.prepare('DELETE FROM requests WHERE id = ?').run(id);
    if (res.changes > 0) {
      this.recordTombstone('request', id);
      return true;
    }
    return false;
  }

  listEnvironments(workspaceId: string): Environment[] {
    const rows = this.db
      .prepare('SELECT * FROM environments WHERE workspace_id = ? ORDER BY created_at ASC')
      .all(workspaceId) as Array<Record<string, unknown>>;
    return rows.map((r) =>
      EnvironmentSchema.parse({
        id: r.id,
        workspaceId: r.workspace_id,
        name: r.name,
        variables: JSON.parse(String(r.variables_json)),
        isActive: Boolean(r.is_active),
        version: r.version,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
      }),
    );
  }

  getEnvironment(id: string): Environment | null {
    const row = this.db.prepare('SELECT workspace_id FROM environments WHERE id = ?').get(id) as { workspace_id: string } | undefined;
    return row ? this.listEnvironments(row.workspace_id).find((env) => env.id === id) ?? null : null;
  }

  saveEnvironment(env: Environment, expectedVersion?: number): Environment {
    const parsed = EnvironmentSchema.parse(env);
    const now = new Date().toISOString();
    const existing = this.db
      .prepare('SELECT version, created_at, workspace_id FROM environments WHERE id = ?')
      .get(parsed.id) as { version: number; created_at: string; workspace_id: string } | undefined;

    if (existing) {
      if (existing.workspace_id !== parsed.workspaceId) throw new Error('Environment ownership cannot change');
      if (expectedVersion !== undefined && expectedVersion !== existing.version) throw new ConflictError('environment', parsed.id, expectedVersion, existing.version);
      const nextVersion = existing.version + 1;
      this.db
        .prepare(
          `UPDATE environments SET name = ?, variables_json = ?, is_active = ?, version = ?, updated_at = ? WHERE id = ?`,
        )
        .run(
          parsed.name,
          JSON.stringify(parsed.variables),
          parsed.isActive ? 1 : 0,
          nextVersion,
          now,
          parsed.id,
        );
      return { ...parsed, version: nextVersion, createdAt: existing.created_at, updatedAt: now };
    }
    const createdAt = parsed.createdAt ?? now;
    this.db
      .prepare(
        `INSERT INTO environments (id, workspace_id, name, variables_json, is_active, version, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        parsed.id,
        parsed.workspaceId,
        parsed.name,
        JSON.stringify(parsed.variables),
        parsed.isActive ? 1 : 0,
        parsed.version,
        createdAt,
        now,
      );
    return { ...parsed, createdAt, updatedAt: now };
  }

  deleteEnvironment(id: string): boolean {
    const res = this.db.prepare('DELETE FROM environments WHERE id = ?').run(id);
    return res.changes > 0;
  }

  listExamples(requestId: string): SavedExample[] {
    const rows = this.db
      .prepare('SELECT * FROM saved_examples WHERE request_id = ? ORDER BY created_at DESC')
      .all(requestId) as Array<Record<string, unknown>>;
    return rows.map((r) =>
      SavedExampleSchema.parse({
        id: r.id,
        workspaceId: r.workspace_id,
        requestId: r.request_id,
        name: r.name,
        statusCode: r.status_code,
        statusText: r.status_text,
        headers: JSON.parse(String(r.headers_json)),
        body: r.body,
        version: r.version,
        createdAt: r.created_at,
      }),
    );
  }

  saveExample(example: SavedExample): SavedExample {
    const parsed = SavedExampleSchema.parse(example);
    const createdAt = parsed.createdAt ?? new Date().toISOString();
    this.db
      .prepare(
        `INSERT OR REPLACE INTO saved_examples (id, workspace_id, request_id, name, status_code, status_text, headers_json, body, version, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        parsed.id,
        parsed.workspaceId,
        parsed.requestId,
        parsed.name,
        parsed.statusCode,
        parsed.statusText,
        JSON.stringify(parsed.headers),
        parsed.body,
        parsed.version,
        createdAt,
      );
    return { ...parsed, createdAt };
  }

  getExample(id: string): SavedExample | null {
    const r = this.db.prepare('SELECT * FROM saved_examples WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    if (!r) return null;
    return SavedExampleSchema.parse({
      id: r.id,
      workspaceId: r.workspace_id,
      requestId: r.request_id,
      name: r.name,
      statusCode: r.status_code,
      statusText: r.status_text,
      headers: JSON.parse(String(r.headers_json)),
      body: r.body,
      version: r.version,
      createdAt: r.created_at,
    });
  }

  deleteExample(id: string): boolean {
    const res = this.db.prepare('DELETE FROM saved_examples WHERE id = ?').run(id);
    return res.changes > 0;
  }

  recordRunHistory(workspaceId: string, result: RunResult): void {
    const parsed = RunResultSchema.parse(result);
    this.db
      .prepare(
        `INSERT OR REPLACE INTO run_history (run_id, workspace_id, request_id, status, status_code, method, url, result_json, started_at, finished_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        parsed.runId,
        workspaceId,
        parsed.requestId ?? null,
        parsed.status,
        parsed.statusCode,
        parsed.redactedRequest?.method ?? 'GET',
        parsed.redactedRequest?.url ?? '',
        JSON.stringify(parsed),
        parsed.startedAt,
        parsed.finishedAt,
      );
  }

  listRunHistory(workspaceId: string, limit = 50): RunResult[] {
    const rows = this.db
      .prepare(
        'SELECT result_json FROM run_history WHERE workspace_id = ? ORDER BY started_at DESC LIMIT ?',
      )
      .all(workspaceId, limit) as Array<{ result_json: string }>;
    return rows.map((r) => RunResultSchema.parse(JSON.parse(r.result_json)));
  }

  enqueueSyncOperation(op: SyncOperation): void {
    this.db
      .prepare(
        `INSERT OR IGNORE INTO sync_queue (operation_id, idempotency_key, entity_type, entity_id, action, base_revision, payload_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        op.operationId,
        op.idempotencyKey,
        op.entityType,
        op.entityId,
        op.action,
        op.baseRevision,
        JSON.stringify(op.payload),
        op.timestamp,
      );
  }

  private recordTombstone(entityType: string, entityId: string): void {
    this.db
      .prepare(
        'INSERT OR REPLACE INTO tombstones (entity_type, entity_id, deleted_at) VALUES (?, ?, ?)',
      )
      .run(entityType, entityId, new Date().toISOString());
  }

  recordEmailDelivery(kind: string, delivered: boolean) {
    this.db.prepare('INSERT INTO email_delivery_events (kind, delivered, created_at) VALUES (?, ?, ?)').run(kind, delivered ? 1 : 0, new Date().toISOString());
    this.db.prepare('DELETE FROM email_delivery_events WHERE id NOT IN (SELECT id FROM email_delivery_events ORDER BY id DESC LIMIT 500)').run();
  }
  emailDeliveryHealth() {
    return this.db.prepare(`SELECT COUNT(*) AS attempts24h, COALESCE(SUM(CASE WHEN delivered = 0 THEN 1 ELSE 0 END),0) AS failures24h,
      MAX(CASE WHEN delivered = 1 THEN created_at END) AS lastSuccess, MAX(CASE WHEN delivered = 0 THEN created_at END) AS lastFailure
      FROM email_delivery_events WHERE created_at >= ?`).get(new Date(Date.now() - 86400_000).toISOString());
  }
  resetAdminMfa(userId: string) {
    this.db.prepare("UPDATE users SET mfa_secret = NULL, mfa_pending_secret = NULL, mfa_recovery_json = '[]', mfa_last_step = -1 WHERE id = ?").run(userId);
    this.clearActiveSession(userId);
  }

  getAdminMfa(userId: string) {
    return this.db.prepare('SELECT mfa_secret AS secret, mfa_pending_secret AS pending, mfa_recovery_json AS recoveryJson FROM users WHERE id = ?').get(userId) as { secret: string | null; pending: string | null; recoveryJson: string } | undefined;
  }
  setMfaPending(userId: string, secret: string) { this.db.prepare('UPDATE users SET mfa_pending_secret = ? WHERE id = ? AND mfa_secret IS NULL').run(secret, userId); }
  confirmMfa(userId: string, pending: string, codes: string[], step: number) {
    return this.db.prepare('UPDATE users SET mfa_secret = mfa_pending_secret, mfa_pending_secret = NULL, mfa_recovery_json = ?, mfa_last_step = ? WHERE id = ? AND mfa_pending_secret = ? AND mfa_secret IS NULL')
      .run(JSON.stringify(codes), step, userId, pending).changes > 0;
  }
  consumeMfaStep(userId: string, step: number) { return this.db.prepare('UPDATE users SET mfa_last_step = ? WHERE id = ? AND mfa_last_step < ?').run(step, userId, step).changes > 0; }
  consumeRecoveryCode(userId: string, digest: string) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const row = this.getAdminMfa(userId); const codes = JSON.parse(row?.recoveryJson || '[]') as string[];
      const found = codes.includes(digest);
      if (found) this.db.prepare('UPDATE users SET mfa_recovery_json = ? WHERE id = ?').run(JSON.stringify(codes.filter(code => code !== digest)), userId);
      this.db.exec('COMMIT'); return found;
    } catch (error) { this.db.exec('ROLLBACK'); throw error; }
  }
  recordPlatformAudit(id: string, actorId: string, action: string, resourceId = '') {
    this.db.prepare('INSERT INTO platform_audit VALUES (?, ?, ?, ?, ?)').run(id, actorId, action, resourceId, new Date().toISOString());
    this.db.prepare('DELETE FROM platform_audit WHERE id NOT IN (SELECT id FROM platform_audit ORDER BY created_at DESC, rowid DESC LIMIT 10000)').run();
  }
  listPlatformAudit(offset: number) {
    return { items: this.db.prepare('SELECT id, actor_id AS actorId, action, resource_id AS resourceId, created_at AS createdAt FROM platform_audit ORDER BY created_at DESC, rowid DESC LIMIT 50 OFFSET ?').all(offset), total: (this.db.prepare('SELECT COUNT(*) AS n FROM platform_audit').get() as { n: number }).n };
  }
  listIncidents(offset: number) {
    return { items: this.db.prepare(`SELECT COALESCE(fingerprint, id) AS fingerprint, source, error_name AS errorName, location, release_id AS releaseId,
      COUNT(*) AS occurrences, MIN(created_at) AS firstSeen, MAX(created_at) AS lastSeen,
      CASE WHEN SUM(CASE WHEN resolved_at IS NULL THEN 1 ELSE 0 END) > 0 THEN 'open' ELSE 'resolved' END AS status
      FROM application_crash_reports GROUP BY COALESCE(fingerprint, id) ORDER BY MAX(created_at) DESC LIMIT 50 OFFSET ?`).all(offset),
      total: (this.db.prepare('SELECT COUNT(DISTINCT COALESCE(fingerprint,id)) AS n FROM application_crash_reports').get() as { n: number }).n };
  }
  resolveIncident(fingerprint: string) { return this.db.prepare('UPDATE application_crash_reports SET resolved_at = ? WHERE fingerprint = ? OR (fingerprint IS NULL AND id = ?)').run(new Date().toISOString(), fingerprint, fingerprint).changes > 0; }

  getPlatformOverview() {
    this.pruneApplicationCrashes();
    const since24h = new Date(Date.now() - 86400_000).toISOString();
    return this.db.prepare(`SELECT
      (SELECT COUNT(*) FROM users) AS users,
      (SELECT COUNT(*) FROM users WHERE email_verified_at IS NOT NULL) AS verifiedUsers,
      (SELECT COUNT(*) FROM users WHERE created_at >= ?) AS newUsers7d,
      (SELECT COUNT(*) FROM organisations) AS teams,
      (SELECT COUNT(*) FROM workspaces) AS workspaces,
      (SELECT COUNT(*) FROM collections) AS collections,
      (SELECT COUNT(*) FROM requests) AS requests,
      (SELECT COUNT(*) FROM run_history WHERE started_at >= ?) AS runs24h,
      (SELECT COUNT(*) FROM run_history WHERE started_at >= ? AND (status = 'failed' OR status_code >= 400)) AS failedRuns24h,
      (SELECT COUNT(*) FROM application_crash_reports WHERE created_at >= ?) AS crashes24h
    `).get(new Date(Date.now() - 7 * 86400_000).toISOString(), since24h, since24h, since24h) as {
      users: number; verifiedUsers: number; newUsers7d: number; teams: number; workspaces: number;
      collections: number; requests: number; runs24h: number; failedRuns24h: number; crashes24h: number;
    };
  }

  listPlatformUsers(search: string, offset: number) {
    const where = "instr(lower(email || ' ' || display_name), lower(?)) > 0";
    const total = (this.db.prepare(`SELECT COUNT(*) AS count FROM users WHERE ${where}`).get(search) as { count: number }).count;
    const items = this.db.prepare(`SELECT id, email, display_name AS displayName, created_at AS createdAt,
      email_verified_at AS verifiedAt, (SELECT COUNT(*) FROM org_members WHERE user_id = users.id) AS teamCount
      FROM users WHERE ${where} ORDER BY created_at DESC, id DESC LIMIT 50 OFFSET ?`).all(search, offset) as Array<{
        id: string; email: string; displayName: string; createdAt: string; verifiedAt: string | null; teamCount: number;
      }>;
    return { items, total };
  }

  recordApplicationCrash(report: { id: string; source: 'browser' | 'backend'; errorName: string; location: string; frames: string[]; requestId?: string; releaseId?: string }) {
    const now = new Date().toISOString();
    const release = report.releaseId || process.env.RELEASE_ID || 'development';
    const fingerprint = createHash('sha256').update(JSON.stringify([report.source, report.errorName, report.location, report.frames, release])).digest('hex');
    this.db.prepare('INSERT INTO application_crash_reports (id, source, error_name, location, frames_json, created_at, fingerprint, release_id, request_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(report.id, report.source, report.errorName, report.location, JSON.stringify(report.frames), now, fingerprint, release.slice(0, 100), report.requestId || null);
    this.pruneApplicationCrashes();
  }

  private pruneApplicationCrashes() {
    this.db.prepare('DELETE FROM application_crash_reports WHERE created_at < ? OR id NOT IN (SELECT id FROM application_crash_reports ORDER BY created_at DESC, rowid DESC LIMIT 1000)')
      .run(new Date(Date.now() - 30 * 86400_000).toISOString());
  }

  listApplicationCrashes(offset: number) {
    this.pruneApplicationCrashes();
    const total = (this.db.prepare('SELECT COUNT(*) AS count FROM application_crash_reports').get() as { count: number }).count;
    const items = this.db.prepare(`SELECT id, source, error_name AS errorName, location, frames_json AS framesJson,
      created_at AS createdAt, release_id AS releaseId, request_id AS requestId FROM application_crash_reports ORDER BY created_at DESC, rowid DESC LIMIT 50 OFFSET ?`).all(offset) as Array<{
        id: string; source: 'browser' | 'backend'; errorName: string; location: string; framesJson: string; createdAt: string; releaseId: string; requestId: string | null;
      }>;
    return { total, items: items.map(({ framesJson, ...row }) => ({ ...row, frames: JSON.parse(framesJson) as string[] })) };
  }

  createUser(user: {
    id: string;
    email: string;
    displayName: string;
    passwordHash: string;
    createdAt: string;
  }): void {
    this.db
      .prepare(
        'INSERT INTO users (id, email, display_name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)',
      )
      .run(user.id, user.email.toLowerCase(), user.displayName, user.passwordHash, user.createdAt);
  }

  findUserByEmail(email: string): {
    id: string;
    email: string;
    displayName: string;
    passwordHash: string;
    createdAt: string;
  } | null {
    const row = this.db
      .prepare(
        'SELECT id, email, display_name, password_hash, created_at FROM users WHERE email = ?',
      )
      .get(email.toLowerCase()) as
      | { id: string; email: string; display_name: string; password_hash: string; created_at: string }
      | undefined;
    if (!row) return null;
    return {
      id: row.id,
      email: row.email,
      displayName: row.display_name,
      passwordHash: row.password_hash,
      createdAt: row.created_at,
    };
  }

  isPlatformAdminSeeded(userId: string): boolean {
    const row = this.db.prepare('SELECT platform_admin_seeded_at FROM users WHERE id = ?').get(userId) as { platform_admin_seeded_at: string | null } | undefined;
    return Boolean(row?.platform_admin_seeded_at);
  }

  seedPlatformAdmin(input: { id: string; email: string; displayName: string; passwordHash: string }): 'created' | 'provisioned' | 'unchanged' {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const existing = this.findUserByEmail(input.email);
      if (existing && this.isPlatformAdminSeeded(existing.id)) {
        this.db.exec('COMMIT');
        return 'unchanged';
      }
      const now = new Date().toISOString();
      const id = existing?.id ?? input.id;
      if (!existing) this.createUser({ ...input, createdAt: now });
      this.db.prepare('UPDATE users SET password_hash = ?, email_verified_at = ?, platform_admin_seeded_at = ? WHERE id = ?')
        .run(input.passwordHash, now, now, id);
      this.clearActiveSession(id);
      this.db.prepare('DELETE FROM password_resets WHERE user_id = ?').run(id);
      this.db.prepare('DELETE FROM email_verifications WHERE user_id = ?').run(id);
      this.db.prepare('UPDATE personal_access_tokens SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL').run(now, id);
      this.db.exec('COMMIT');
      return existing ? 'provisioned' : 'created';
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  updateUserPassword(userId: string, passwordHash: string): void {
    this.db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(passwordHash, userId);
  }

  isEmailVerified(userId: string): boolean {
    const row = this.db.prepare('SELECT email_verified_at FROM users WHERE id = ?').get(userId) as { email_verified_at: string | null } | undefined;
    return Boolean(row?.email_verified_at);
  }

  emailRecentlyRequested(userId: string, kind: 'reset' | 'verify', since: string): boolean {
    const table = kind === 'reset' ? 'password_resets' : 'email_verifications';
    return Boolean(this.db.prepare(`SELECT 1 FROM ${table} WHERE user_id = ? AND created_at > ? LIMIT 1`).get(userId, since));
  }

  createEmailVerification(userId: string, tokenHash: string, expiresAt: string, createdAt: string): void {
    this.db.prepare(`INSERT INTO email_verifications (user_id, token_hash, expires_at, created_at)
      VALUES (?, ?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET token_hash = excluded.token_hash,
      expires_at = excluded.expires_at, created_at = excluded.created_at`).run(userId, tokenHash, expiresAt, createdAt);
  }

  verifyEmail(tokenHash: string, now: string): string | null {
    // Synchronous transaction: consume the token and confirm ownership together.
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const row = this.db.prepare('SELECT v.user_id, u.email FROM email_verifications v JOIN users u ON u.id = v.user_id WHERE v.token_hash = ? AND v.expires_at > ?')
        .get(tokenHash, now) as { user_id: string; email: string } | undefined;
      if (row) {
        this.db.prepare('UPDATE users SET email_verified_at = ? WHERE id = ?').run(now, row.user_id);
        this.db.prepare('DELETE FROM email_verifications WHERE user_id = ?').run(row.user_id);
      }
      this.db.exec('COMMIT');
      return row?.email ?? null;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  createPasswordReset(reset: {
    id: string;
    userId: string;
    email: string;
    tokenHash: string;
    expiresAt: string;
    createdAt: string;
  }): void {
    this.db
      .prepare('UPDATE password_resets SET used_at = ? WHERE user_id = ? AND used_at IS NULL')
      .run(reset.createdAt, reset.userId);
    this.db
      .prepare(
        `INSERT INTO password_resets (id, user_id, email, token_hash, expires_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(reset.id, reset.userId, reset.email.toLowerCase(), reset.tokenHash, reset.expiresAt, reset.createdAt);
  }

  findValidPasswordResetByTokenHash(
    tokenHash: string,
    nowIso: string,
  ): { id: string; userId: string; email: string; expiresAt: string } | null {
    const row = this.db
      .prepare(
        `SELECT id, user_id, email, expires_at
         FROM password_resets
         WHERE token_hash = ? AND used_at IS NULL AND expires_at > ?`,
      )
      .get(tokenHash, nowIso) as
      | { id: string; user_id: string; email: string; expires_at: string }
      | undefined;
    if (!row) return null;
    return {
      id: row.id,
      userId: row.user_id,
      email: row.email,
      expiresAt: row.expires_at,
    };
  }

  consumePasswordReset(tokenHash: string, now: string, passwordHash: string): { userId: string; email: string } | null {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const reset = this.findValidPasswordResetByTokenHash(tokenHash, now);
      if (reset) {
        this.updateUserPassword(reset.userId, passwordHash);
        this.db.prepare('UPDATE password_resets SET used_at = ? WHERE user_id = ? AND used_at IS NULL').run(now, reset.userId);
        this.clearActiveSession(reset.userId);
      }
      this.db.exec('COMMIT');
      return reset;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  markPasswordResetUsed(id: string, usedAt: string): void {
    this.db.prepare('UPDATE password_resets SET used_at = ? WHERE id = ?').run(usedAt, id);
  }

  upsertOrganisation(org: { id: string; name: string; slug: string; createdAt: string }): void {
    this.db
      .prepare(
        `INSERT INTO organisations (id, name, slug, created_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET name = excluded.name, slug = excluded.slug`,
      )
      .run(org.id, org.name, org.slug, org.createdAt);
  }

  listOrganisations(): Array<{ id: string; name: string; slug: string; createdAt: string }> {
    const rows = this.db.prepare('SELECT id, name, slug, created_at FROM organisations').all() as Array<{
      id: string;
      name: string;
      slug: string;
      created_at: string;
    }>;
    return rows.map((r) => ({ id: r.id, name: r.name, slug: r.slug, createdAt: r.created_at }));
  }

  upsertOrgMember(member: {
    id: string;
    organisationId: string;
    userId: string;
    email: string;
    displayName: string;
    role: string;
    createdAt: string;
  }): void {
    this.db
      .prepare(
        `INSERT INTO org_members (id, organisation_id, user_id, email, display_name, role, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET user_id = excluded.user_id, email = excluded.email, role = excluded.role, display_name = excluded.display_name`,
      )
      .run(
        member.id,
        member.organisationId,
        member.userId,
        member.email.toLowerCase(),
        member.displayName,
        member.role,
        member.createdAt,
      );
  }

  findOrgMemberRole(organisationId: string, userId: string): string | null {
    const row = this.db.prepare('SELECT role FROM org_members WHERE organisation_id = ? AND user_id = ?').get(organisationId, userId) as { role: string } | undefined;
    return row?.role ?? null;
  }

  deleteOrgMember(organisationId: string, id: string): void {
    this.db.prepare('DELETE FROM org_members WHERE organisation_id = ? AND id = ?').run(organisationId, id);
  }

  listOrgMembers(): Array<{
    id: string;
    organisationId: string;
    userId: string;
    email: string;
    displayName: string;
    role: string;
    createdAt: string;
  }> {
    const rows = this.db
      .prepare('SELECT id, organisation_id, user_id, email, display_name, role, created_at FROM org_members')
      .all() as Array<{
      id: string;
      organisation_id: string;
      user_id: string;
      email: string;
      display_name: string;
      role: string;
      created_at: string;
    }>;
    return rows.map((r) => ({
      id: r.id,
      organisationId: r.organisation_id,
      userId: r.user_id,
      email: r.email,
      displayName: r.display_name,
      role: r.role,
      createdAt: r.created_at,
    }));
  }

  createInvitation(inv: {
    id: string;
    organisationId: string;
    email: string;
    role: string;
    token: string;
    invitedBy: string;
    createdAt: string;
  }): void {
    this.db
      .prepare(
        `INSERT INTO invitations (id, organisation_id, email, role, token, invited_by, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 'pending', ?)`,
      )
      .run(inv.id, inv.organisationId, inv.email.toLowerCase(), inv.role, inv.token, inv.invitedBy, inv.createdAt);
  }

  listInvitations(organisationId: string): Array<{
    id: string;
    organisationId: string;
    email: string;
    role: string;
    token: string;
    invitedBy: string;
    status: string;
    createdAt: string;
  }> {
    const rows = this.db
      .prepare(
        `SELECT id, organisation_id, email, role, token, invited_by, status, created_at
         FROM invitations WHERE organisation_id = ? ORDER BY created_at DESC`,
      )
      .all(organisationId) as Array<{
      id: string;
      organisation_id: string;
      email: string;
      role: string;
      token: string;
      invited_by: string;
      status: string;
      created_at: string;
    }>;
    return rows.map((r) => ({
      id: r.id,
      organisationId: r.organisation_id,
      email: r.email,
      role: r.role,
      token: r.token,
      invitedBy: r.invited_by,
      status: r.status,
      createdAt: r.created_at,
    }));
  }

  findInvitationByToken(token: string): {
    id: string;
    organisationId: string;
    email: string;
    role: string;
    token: string;
    invitedBy: string;
    status: string;
    createdAt: string;
  } | null {
    const r = this.db
      .prepare(
        `SELECT id, organisation_id, email, role, token, invited_by, status, created_at
         FROM invitations WHERE token = ?`,
      )
      .get(token) as
      | {
          id: string;
          organisation_id: string;
          email: string;
          role: string;
          token: string;
          invited_by: string;
          status: string;
          created_at: string;
        }
      | undefined;
    if (!r) return null;
    return {
      id: r.id,
      organisationId: r.organisation_id,
      email: r.email,
      role: r.role,
      token: r.token,
      invitedBy: r.invited_by,
      status: r.status,
      createdAt: r.created_at,
    };
  }

  markInvitationAccepted(id: string): void {
    this.db.prepare(`UPDATE invitations SET status = 'accepted' WHERE id = ?`).run(id);
  }

  deleteInvitationsForEmail(organisationId: string, email: string, pendingOnly = false): void {
    this.db.prepare("DELETE FROM invitations WHERE organisation_id = ? AND lower(email) = ? AND (? = 0 OR status = 'pending')").run(organisationId, email.toLowerCase(), pendingOnly ? 1 : 0);
  }

  deleteInvitation(organisationId: string, id: string): boolean {
    const res = this.db
      .prepare('DELETE FROM invitations WHERE id = ? AND organisation_id = ?')
      .run(id, organisationId);
    return res.changes > 0;
  }

  monitorTargetSummary(id: string) {
    const row = this.db.prepare('SELECT kind, display_url AS displayUrl FROM monitor_targets WHERE monitor_id = ?').get(id) as { kind: string; displayUrl: string } | undefined;
    return row ?? { kind: 'collection', displayUrl: null };
  }
  getHttpMonitor(id: string): HttpMonitor | null {
    const row = this.db.prepare('SELECT config_ciphertext FROM monitor_targets WHERE monitor_id = ?').get(id) as { config_ciphertext: string } | undefined;
    return row ? HttpMonitorSchema.parse(JSON.parse(openSecret(row.config_ciphertext, `monitor:${id}`))) : null;
  }
  createHttpMonitor(monitor: Parameters<SqliteStorage['saveMonitor']>[0], config: HttpMonitor, alertUrl: string | null, policy: MonitorPolicy, email: string | null) {
    const ciphertext = sealSecret(JSON.stringify(config), `monitor:${monitor.id}`);
    const url = new URL(config.url);
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.saveMonitor(monitor);
      this.configureMonitor(monitor.id, alertUrl);
      this.saveMonitorPolicy(monitor.id, policy);
      this.db.prepare('INSERT INTO monitor_targets (monitor_id, kind, display_url, config_ciphertext) VALUES (?, ?, ?, ?)').run(monitor.id, config.kind, `${url.origin}${url.pathname}`, ciphertext);
      this.db.prepare('UPDATE monitors SET notify_email = ? WHERE id = ?').run(email, monitor.id);
      this.db.exec('COMMIT');
    } catch (error) { this.db.exec('ROLLBACK'); throw error; }
  }
  setMonitorEmail(id: string, email: string | null) { this.db.prepare('UPDATE monitors SET notify_email = ? WHERE id = ?').run(email, id); }
  updateMonitorNotifications(id: string, workspaceId: string, expectedVersion: number, email: string | null, webhook: string | null | undefined) {
    return this.db.prepare(`UPDATE monitors SET notify_email = ?, alert_webhook_url = CASE WHEN ? = 1 THEN ? ELSE alert_webhook_url END,
      version = version + 1 WHERE id = ? AND workspace_id = ? AND version = ?`).run(email, webhook === undefined ? 0 : 1, webhook ?? null, id, workspaceId, expectedVersion).changes > 0;
  }
  updateMonitorSettings(id: string, workspaceId: string, expectedVersion: number, input: { enabled: boolean; intervalMinutes: number; name: string }) {
    const result = this.db.prepare(`UPDATE monitors SET enabled = ?, interval_minutes = ?, name = ?, version = version + 1,
      next_run_at = CASE WHEN enabled = 0 AND ? = 1 THEN strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHEN interval_minutes != ? THEN strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '+' || ? || ' minutes') ELSE next_run_at END
      WHERE id = ? AND workspace_id = ? AND version = ?`).run(input.enabled ? 1 : 0, input.intervalMinutes, input.name, input.enabled ? 1 : 0, input.intervalMinutes, input.intervalMinutes, id, workspaceId, expectedVersion);
    return result.changes > 0;
  }

  configureMonitor(id: string, alertUrl: string | null) {
    this.db.prepare("UPDATE monitors SET alert_webhook_url = ?, next_run_at = strftime('%Y-%m-%dT%H:%M:%fZ', created_at, '+' || interval_minutes || ' minutes') WHERE id = ?")
      .run(alertUrl, id);
  }

  dueMonitorIds(now: string) {
    return (this.db.prepare('SELECT id FROM monitors WHERE enabled = 1 AND next_run_at <= ? AND (lease_until IS NULL OR lease_until <= ?) ORDER BY next_run_at LIMIT 10').all(now, now) as Array<{ id: string }>).map(row => row.id);
  }

  getMonitorPolicy(id: string) {
    const row = this.db.prepare('SELECT policy_json, failures, incident_open, last_notified_at FROM monitor_policies WHERE monitor_id = ?').get(id) as { policy_json: string; failures: number; incident_open: number; last_notified_at: string | null } | undefined;
    return { policy: MonitorPolicySchema.parse(row ? JSON.parse(row.policy_json) : { failureThreshold: 1, cooldownMinutes: 0, notifyRecovery: false }), failures: row?.failures ?? 0, incidentOpen: Boolean(row?.incident_open), lastNotifiedAt: row?.last_notified_at ?? null };
  }
  saveMonitorPolicy(id: string, policy: MonitorPolicy) {
    this.db.prepare('INSERT INTO monitor_policies (monitor_id, policy_json) VALUES (?, ?) ON CONFLICT(monitor_id) DO UPDATE SET policy_json = excluded.policy_json').run(id, JSON.stringify(policy));
  }
  updateMonitorIncident(id: string, failures: number, incidentOpen: boolean, notifiedAt: string | null) {
    if (!this.db.prepare('SELECT monitor_id FROM monitor_policies WHERE monitor_id = ?').get(id)) this.saveMonitorPolicy(id, this.getMonitorPolicy(id).policy);
    this.db.prepare('UPDATE monitor_policies SET failures = ?, incident_open = ?, last_notified_at = ? WHERE monitor_id = ?').run(failures, incidentOpen ? 1 : 0, notifiedAt, id);
  }
  recordMonitorSample(id: string, status: string, totalMs: number, failedRequests: number, failedAssertions: number, reason: string | null = null, statusCode: number | null = null) {
    this.db.prepare('INSERT INTO monitor_samples (monitor_id, status, total_ms, failed_requests, failed_assertions, created_at, reason, status_code) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(id, status, Number.isFinite(totalMs) ? Math.max(0, totalMs) : 0, failedRequests, failedAssertions, new Date().toISOString(), reason, statusCode);
    this.db.prepare('DELETE FROM monitor_samples WHERE monitor_id = ? AND id NOT IN (SELECT id FROM monitor_samples WHERE monitor_id = ? ORDER BY id DESC LIMIT 500)').run(id, id);
  }
  listMonitorSamples(id: string) {
    return this.db.prepare('SELECT id, status, total_ms AS totalMs, failed_requests AS failedRequests, failed_assertions AS failedAssertions, created_at AS createdAt, reason, status_code AS statusCode FROM monitor_samples WHERE monitor_id = ? ORDER BY id DESC LIMIT 100').all(id) as Array<{ id: number; status: string; totalMs: number; failedRequests: number; failedAssertions: number; createdAt: string; reason: string | null; statusCode: number | null }>;
  }

  claimMonitor(id: string, owner: string, now: string, scheduled: boolean) {
    return this.db.prepare(`UPDATE monitors SET lease_owner = ?, lease_until = ? WHERE id = ? AND enabled = 1
      AND (lease_until IS NULL OR lease_until <= ?) AND (? = 0 OR next_run_at <= ?)`)
      .run(owner, new Date(new Date(now).getTime() + 150_000).toISOString(), id, now, scheduled ? 1 : 0, now).changes > 0;
  }

  monitorExecution(id: string) {
    return this.db.prepare(`SELECT id, workspace_id AS workspaceId, collection_id AS collectionId, name,
      interval_minutes AS intervalMinutes, alert_webhook_url AS alertWebhookUrl, notify_email AS notifyEmail FROM monitors WHERE id = ?`).get(id) as {
        id: string; workspaceId: string; collectionId: string; name: string; intervalMinutes: number; alertWebhookUrl: string | null; notifyEmail: string | null;
      } | undefined;
  }

  finishMonitor(id: string, owner: string, status: string, alertStatus: string | null) {
    const now = new Date().toISOString();
    this.db.prepare(`UPDATE monitors SET last_run_at = ?, last_status = ?, last_alert_status = ?,
      next_run_at = strftime('%Y-%m-%dT%H:%M:%fZ', ?, '+' || interval_minutes || ' minutes'), lease_owner = NULL, lease_until = NULL
      WHERE id = ? AND lease_owner = ?`).run(now, status, alertStatus, now, id, owner);
  }

  saveMonitor(m: {
    id: string;
    workspaceId: string;
    collectionId: string;
    name: string;
    intervalMinutes: number;
    enabled: boolean;
    lastRunAt?: string | null;
    lastStatus?: string | null;
    createdAt: string;
  }): void {
    this.db
      .prepare(
        `INSERT INTO monitors (id, workspace_id, collection_id, name, interval_minutes, enabled, last_run_at, last_status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET name=excluded.name, interval_minutes=excluded.interval_minutes,
         enabled=excluded.enabled, last_run_at=excluded.last_run_at, last_status=excluded.last_status`,
      )
      .run(
        m.id,
        m.workspaceId,
        m.collectionId,
        m.name,
        m.intervalMinutes,
        m.enabled ? 1 : 0,
        m.lastRunAt ?? null,
        m.lastStatus ?? null,
        m.createdAt,
      );
  }

  listMonitors(workspaceId: string): Array<{
    id: string;
    workspaceId: string;
    collectionId: string;
    name: string;
    intervalMinutes: number;
    enabled: boolean;
    lastRunAt: string | null;
    lastStatus: string | null;
    nextRunAt: string | null;
    running: boolean;
    lastAlertStatus: string | null;
    createdAt: string;
    version: number; kind: string; displayUrl: string | null;
  }> {
    const rows = this.db
      .prepare(
        `SELECT id, workspace_id, collection_id, name, interval_minutes, enabled, last_run_at, last_status, created_at, next_run_at, lease_until, last_alert_status, version
         FROM monitors WHERE workspace_id = ? ORDER BY created_at DESC`,
      )
      .all(workspaceId) as Array<{
      id: string;
      workspace_id: string;
      collection_id: string;
      name: string;
      interval_minutes: number;
      enabled: number;
      last_run_at: string | null;
      last_status: string | null;
      next_run_at: string | null;
      lease_until: string | null;
      last_alert_status: string | null;
      created_at: string;
      version: number;
    }>;
    return rows.map((r) => ({
      id: r.id,
      workspaceId: r.workspace_id,
      collectionId: r.collection_id,
      version: r.version,
      ...this.monitorTargetSummary(r.id),
      name: r.name,
      intervalMinutes: r.interval_minutes,
      enabled: Boolean(r.enabled),
      lastRunAt: r.last_run_at,
      lastStatus: r.last_status,
      nextRunAt: r.next_run_at,
      running: Boolean(r.lease_until && r.lease_until > new Date().toISOString()),
      lastAlertStatus: r.last_alert_status,
      createdAt: r.created_at,
    }));
  }

  deleteMonitor(workspaceId: string, id: string): boolean {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const res = this.db.prepare('DELETE FROM monitors WHERE id = ? AND workspace_id = ?').run(id, workspaceId);
      if (res.changes > 0) {
        this.db.prepare('DELETE FROM monitor_targets WHERE monitor_id = ?').run(id);
        this.db.prepare('DELETE FROM monitor_samples WHERE monitor_id = ?').run(id);
        this.db.prepare('DELETE FROM monitor_policies WHERE monitor_id = ?').run(id);
      }
      this.db.exec('COMMIT');
      return res.changes > 0;
    } catch (error) { this.db.exec('ROLLBACK'); throw error; }
  }

  recordRevision(rev: {
    id: string;
    workspaceId: string;
    entityType: string;
    entityId: string;
    version: number;
    snapshotJson: string;
    authorEmail: string;
    createdAt: string;
  }): void {
    this.db
      .prepare(
        `INSERT INTO revisions (id, workspace_id, entity_type, entity_id, version, snapshot_json, author_email, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        rev.id,
        rev.workspaceId,
        rev.entityType,
        rev.entityId,
        rev.version,
        rev.snapshotJson,
        rev.authorEmail,
        rev.createdAt,
      );
  }

  listRevisions(entityId: string): Array<{
    id: string;
    version: number;
    authorEmail: string;
    createdAt: string;
    snapshot: unknown;
  }> {
    const rows = this.db
      .prepare(
        `SELECT id, version, author_email, created_at, snapshot_json
         FROM revisions WHERE entity_id = ? ORDER BY version DESC LIMIT 50`,
      )
      .all(entityId) as Array<{
      id: string;
      version: number;
      author_email: string;
      created_at: string;
      snapshot_json: string;
    }>;
    return rows.map((r) => ({
      id: r.id,
      version: r.version,
      authorEmail: r.author_email,
      createdAt: r.created_at,
      snapshot: JSON.parse(r.snapshot_json) as unknown,
    }));
  }

  addComment(c: {
    id: string;
    workspaceId: string;
    requestId: string;
    authorEmail: string;
    body: string;
    createdAt: string;
  }): void {
    this.db
      .prepare(
        `INSERT INTO comments (id, workspace_id, request_id, author_email, body, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(c.id, c.workspaceId, c.requestId, c.authorEmail, c.body, c.createdAt);
  }

  listComments(requestId: string): Array<{
    id: string;
    requestId: string;
    authorEmail: string;
    body: string;
    createdAt: string;
  }> {
    const rows = this.db
      .prepare(
        `SELECT id, request_id, author_email, body, created_at
         FROM comments WHERE request_id = ? ORDER BY created_at ASC`,
      )
      .all(requestId) as Array<{
      id: string;
      request_id: string;
      author_email: string;
      body: string;
      created_at: string;
    }>;
    return rows.map((r) => ({
      id: r.id,
      requestId: r.request_id,
      authorEmail: r.author_email,
      body: r.body,
      createdAt: r.created_at,
    }));
  }

  deleteComment(workspaceId: string, id: string): boolean {
    const res = this.db
      .prepare('DELETE FROM comments WHERE id = ? AND workspace_id = ?')
      .run(id, workspaceId);
    return res.changes > 0;
  }

  createShareLink(link: {
    token: string;
    workspaceId: string;
    collectionId: string;
    createdBy: string;
    createdAt: string;
    config?: Record<string, unknown>;
  }): void {
    this.db
      .prepare(
        `INSERT INTO share_links (token, workspace_id, collection_id, created_by, created_at, config_json)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(token) DO UPDATE SET
           collection_id = excluded.collection_id,
           config_json = excluded.config_json`,
      )
      .run(
        link.token,
        link.workspaceId,
        link.collectionId,
        link.createdBy,
        link.createdAt,
        link.config ? JSON.stringify(link.config) : null,
      );
  }

  findShareLink(token: string): {
    token: string;
    workspaceId: string;
    collectionId: string;
    createdBy: string;
    createdAt: string;
    config?: Record<string, unknown>;
  } | null {
    const row = this.db
      .prepare(
        `SELECT token, workspace_id, collection_id, created_by, created_at, config_json
         FROM share_links WHERE token = ?`,
      )
      .get(token) as
      | {
          token: string;
          workspace_id: string;
          collection_id: string;
          created_by: string;
          created_at: string;
          config_json: string | null;
        }
      | undefined;
    if (!row) return null;
    return {
      token: row.token,
      workspaceId: row.workspace_id,
      collectionId: row.collection_id,
      createdBy: row.created_by,
      createdAt: row.created_at,
      config: row.config_json ? (JSON.parse(row.config_json) as Record<string, unknown>) : undefined,
    };
  }

  getDesignRules(workspaceId: string): DesignRules {
    const row = this.db.prepare('SELECT rules_json FROM design_rules WHERE workspace_id = ?').get(workspaceId) as { rules_json: string } | undefined;
    return DesignRulesSchema.parse(row ? JSON.parse(row.rules_json) : {});
  }
  saveDesignRules(workspaceId: string, rules: DesignRules) { this.db.prepare('INSERT INTO design_rules (workspace_id, rules_json) VALUES (?, ?) ON CONFLICT(workspace_id) DO UPDATE SET rules_json = excluded.rules_json').run(workspaceId, JSON.stringify(rules)); }
  recordCatalogImport(collectionId: string, sourceId: string, organisationId: string, version: string, publishedAt: string) { this.db.prepare('INSERT INTO catalog_imports (collection_id, source_id, organisation_id, source_version, source_published_at) VALUES (?, ?, ?, ?, ?)').run(collectionId, sourceId, organisationId, version, publishedAt); }
  listCatalogUpdates(organisationId: string) {
    const rows = this.db.prepare(`SELECT i.collection_id AS collectionId, c.name AS collectionName, i.source_id AS sourceId, i.source_version AS importedVersion, p.api_version AS currentVersion, p.published_at AS currentPublishedAt, i.source_published_at AS importedPublishedAt FROM catalog_imports i JOIN collections c ON c.id = i.collection_id JOIN workspaces w ON w.id = c.workspace_id JOIN catalog_publications p ON p.collection_id = i.source_id WHERE i.organisation_id = ? AND w.organisation_id = ? AND p.organisation_id = ?`).all(organisationId, organisationId, organisationId) as Array<{ collectionId: string; collectionName: string; sourceId: string; importedVersion: string; currentVersion: string; currentPublishedAt: string; importedPublishedAt: string }>;
    return rows.map(row => ({ ...row, updateAvailable: row.importedVersion !== row.currentVersion || row.importedPublishedAt !== row.currentPublishedAt }));
  }

  listManagedSecrets(workspaceId: string, userId: string) {
    return this.db.prepare("SELECT id, workspace_id AS workspaceId, owner_id AS ownerId, name, ciphertext, origins_json AS originsJson, version, updated_at AS updatedAt FROM managed_secrets WHERE workspace_id = ? AND (owner_id = '' OR owner_id = ?) ORDER BY name").all(workspaceId, userId) as Array<{ id: string; workspaceId: string; ownerId: string; name: string; ciphertext: string; originsJson: string; version: number; updatedAt: string }>;
  }
  saveManagedSecret(secret: { id: string; workspaceId: string; ownerId: string; name: string; ciphertext: string; origins: string[] }) {
    this.db.prepare('INSERT INTO managed_secrets (id, workspace_id, owner_id, name, ciphertext, origins_json, version, updated_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?) ON CONFLICT(workspace_id, owner_id, name) DO UPDATE SET ciphertext = excluded.ciphertext, origins_json = excluded.origins_json, version = managed_secrets.version + 1, updated_at = excluded.updated_at').run(secret.id, secret.workspaceId, secret.ownerId, secret.name, secret.ciphertext, JSON.stringify(secret.origins), new Date().toISOString());
  }
  deleteManagedSecret(id: string, workspaceId: string) { return this.db.prepare('DELETE FROM managed_secrets WHERE id = ? AND workspace_id = ?').run(id, workspaceId).changes > 0; }
  saveOrganisationAudit(entry: import('../auth/session.js').AuditLogRecord) {
    // Audit contains identifiers and actions; free-text payloads and credentials stay out of the archive.
    const sanitized = { ...entry, metadata: {} };
    this.db.prepare('INSERT INTO organisation_audit (id, organisation_id, data_json, created_at) VALUES (?, ?, ?, ?)').run(entry.id, entry.organisationId, JSON.stringify(sanitized), entry.createdAt);
    this.db.prepare('DELETE FROM organisation_audit WHERE organisation_id = ? AND id NOT IN (SELECT id FROM organisation_audit WHERE organisation_id = ? ORDER BY created_at DESC LIMIT 10000)').run(entry.organisationId, entry.organisationId);
  }
  listOrganisationAudit(organisationId: string) {
    const rows = this.db.prepare('SELECT data_json FROM organisation_audit WHERE organisation_id = ? ORDER BY created_at DESC LIMIT 10000').all(organisationId) as Array<{ data_json: string }>;
    return rows.map(row => JSON.parse(row.data_json) as import('../auth/session.js').AuditLogRecord);
  }

  saveCollectionReview(review: CollectionReview) {
    this.db.prepare('INSERT INTO collection_reviews (id, organisation_id, source_id, target_id, data_json) VALUES (?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET data_json = excluded.data_json WHERE collection_reviews.organisation_id = excluded.organisation_id').run(review.id, review.organisationId, review.sourceCollectionId, review.targetCollectionId, JSON.stringify(review));
  }
  getCollectionReview(id: string): CollectionReview | null {
    const row = this.db.prepare('SELECT data_json FROM collection_reviews WHERE id = ?').get(id) as { data_json: string } | undefined;
    return row ? JSON.parse(row.data_json) as CollectionReview : null;
  }
  listCollectionReviews(organisationId: string, collectionId: string): CollectionReview[] {
    const rows = this.db.prepare('SELECT data_json FROM collection_reviews WHERE organisation_id = ? AND (source_id = ? OR target_id = ?) ORDER BY rowid DESC LIMIT 100').all(organisationId, collectionId, collectionId) as Array<{ data_json: string }>;
    return rows.map(row => JSON.parse(row.data_json) as CollectionReview);
  }

  publishCatalogEntry(collectionId: string, organisationId: string, publishedBy: string, metadata?: { owner: string; lifecycle: string; version: string; tags: string[] }) {
    this.db.prepare(`INSERT INTO catalog_publications (collection_id, organisation_id, published_by, published_at) VALUES (?, ?, ?, ?)
      ON CONFLICT(collection_id) DO UPDATE SET published_by = excluded.published_by, published_at = excluded.published_at WHERE catalog_publications.organisation_id = excluded.organisation_id`).run(collectionId, organisationId, publishedBy, new Date().toISOString());
    if (metadata) this.db.prepare('UPDATE catalog_publications SET owner = ?, lifecycle = ?, api_version = ?, tags_json = ? WHERE collection_id = ? AND organisation_id = ?').run(metadata.owner, metadata.lifecycle, metadata.version, JSON.stringify(metadata.tags), collectionId, organisationId);
  }

  listCatalogEntries(organisationId: string) {
    const rows = this.db.prepare(`SELECT c.id AS collectionId, p.organisation_id AS organisationId, c.name, c.description,
      (SELECT COUNT(*) FROM requests r WHERE r.collection_id = c.id) AS requestCount, p.published_by AS publishedBy, p.published_at AS publishedAt,
      p.owner, p.lifecycle, p.api_version AS version, p.tags_json AS tagsJson
      FROM catalog_publications p JOIN collections c ON c.id = p.collection_id JOIN workspaces w ON w.id = c.workspace_id
      WHERE p.organisation_id = ? AND w.organisation_id = ? ORDER BY p.published_at DESC`).all(organisationId, organisationId) as Array<{ collectionId: string; organisationId: string; name: string; description: string; requestCount: number; publishedBy: string; publishedAt: string; owner: string; lifecycle: 'draft' | 'active' | 'deprecated'; version: string; tagsJson: string }>;
    return rows.map(({ tagsJson, ...row }) => ({ ...row, tags: JSON.parse(tagsJson) as string[] }));
  }

  approveSpecBaseline(spec: { id: string; version: number; content: string }, approvedBy: string) {
    this.db.prepare('INSERT OR IGNORE INTO spec_baselines (id, spec_id, version, content, approved_by, approved_at) VALUES (?, ?, ?, ?, ?, ?)').run(crypto.randomUUID(), spec.id, spec.version, spec.content, approvedBy, new Date().toISOString());
    return this.getSpecBaseline(spec.id)!;
  }

  getSpecBaseline(specId: string) {
    return this.db.prepare('SELECT id, spec_id AS specId, version, content, approved_by AS approvedBy, approved_at AS approvedAt FROM spec_baselines WHERE spec_id = ? ORDER BY version DESC LIMIT 1').get(specId) as { id: string; specId: string; version: number; content: string; approvedBy: string; approvedAt: string } | undefined;
  }

  unpublishCatalogEntry(collectionId: string, organisationId: string) {
    return this.db.prepare('DELETE FROM catalog_publications WHERE collection_id = ? AND organisation_id = ?').run(collectionId, organisationId).changes > 0;
  }

  // --- P8-01: OpenAPI Specs ---
  listApiSpecs(workspaceId: string): Array<{
    id: string;
    workspaceId: string;
    name: string;
    format: 'yaml' | 'json';
    content: string;
    version: number;
    updatedAt: string;
    updatedBy: string;
  }> {
    const rows = this.db
      .prepare(
        `SELECT id, workspace_id, name, format, content, version, updated_at, updated_by
         FROM api_specs WHERE workspace_id = ? ORDER BY updated_at DESC`,
      )
      .all(workspaceId) as Array<{
      id: string;
      workspace_id: string;
      name: string;
      format: 'yaml' | 'json';
      content: string;
      version: number;
      updated_at: string;
      updated_by: string;
    }>;
    return rows.map((r) => ({
      id: r.id,
      workspaceId: r.workspace_id,
      name: r.name,
      format: r.format,
      content: r.content,
      version: r.version,
      updatedAt: r.updated_at,
      updatedBy: r.updated_by,
    }));
  }

  getApiSpec(id: string) {
    const r = this.db
      .prepare(
        `SELECT id, workspace_id, name, format, content, version, updated_at, updated_by
         FROM api_specs WHERE id = ?`,
      )
      .get(id) as
      | {
          id: string;
          workspace_id: string;
          name: string;
          format: 'yaml' | 'json';
          content: string;
          version: number;
          updated_at: string;
          updated_by: string;
        }
      | undefined;
    if (!r) return null;
    return {
      id: r.id,
      workspaceId: r.workspace_id,
      name: r.name,
      format: r.format,
      content: r.content,
      version: r.version,
      updatedAt: r.updated_at,
      updatedBy: r.updated_by,
    };
  }

  upsertApiSpec(spec: {
    id: string;
    workspaceId: string;
    name: string;
    format: 'yaml' | 'json';
    content: string;
    version: number;
    updatedAt: string;
    updatedBy: string;
  }) {
    this.db
      .prepare(
        `INSERT INTO api_specs (id, workspace_id, name, format, content, version, updated_at, updated_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           name = excluded.name,
           format = excluded.format,
           content = excluded.content,
           version = excluded.version,
           updated_at = excluded.updated_at,
           updated_by = excluded.updated_by`,
      )
      .run(
        spec.id,
        spec.workspaceId,
        spec.name,
        spec.format,
        spec.content,
        spec.version,
        spec.updatedAt,
        spec.updatedBy,
      );
    return spec;
  }

  deleteApiSpec(id: string): boolean {
    return this.db.prepare('DELETE FROM api_specs WHERE id = ?').run(id).changes > 0;
  }

  // --- P8-04: Org SSO / SCIM ---
  containLegacySamlAuthentication(): string[] {
    return this.transaction(() => {
      const now = new Date().toISOString();
      // Previously issued SAML sessions must not survive the verifier shutdown.
      this.db.prepare("UPDATE personal_access_tokens SET revoked_at = ? WHERE revoked_at IS NULL AND user_id IN (SELECT user_id FROM user_sessions WHERE device_label = 'saml-sso')").run(now);
      this.db.prepare("DELETE FROM user_sessions WHERE device_label = 'saml-sso'").run();
      const rows = this.db.prepare('SELECT organisation_id, config_json FROM org_sso_scim').all() as Array<{ organisation_id: string; config_json: string }>;
      const affected: string[] = [];
      for (const row of rows) {
        const config = JSON.parse(row.config_json) as Record<string, unknown>;
        if (config.samlEnabled !== true) continue;
        this.db.prepare('UPDATE personal_access_tokens SET revoked_at = ? WHERE organisation_id = ? AND revoked_at IS NULL').run(now, row.organisation_id);
        this.db.prepare('DELETE FROM user_sessions WHERE user_id IN (SELECT user_id FROM org_members WHERE organisation_id = ?)').run(row.organisation_id);
        this.upsertOrgSsoScim(row.organisation_id, { ...config, samlEnabled: false });
        affected.push(row.organisation_id);
      }
      return affected;
    });
  }

  getOrgSsoScim(organisationId: string): Record<string, unknown> | null {
    const row = this.db
      .prepare('SELECT config_json FROM org_sso_scim WHERE organisation_id = ?')
      .get(organisationId) as { config_json: string } | undefined;
    return row ? (JSON.parse(row.config_json) as Record<string, unknown>) : null;
  }

  findOrgByScimToken(token: string): { organisationId: string; config: Record<string, unknown> } | null {
    const rows = this.db
      .prepare('SELECT organisation_id, config_json FROM org_sso_scim')
      .all() as Array<{ organisation_id: string; config_json: string }>;
    for (const r of rows) {
      const cfg = JSON.parse(r.config_json) as Record<string, unknown>;
      if (cfg.scimEnabled && cfg.scimBearerToken && cfg.scimBearerToken === token) {
        return { organisationId: r.organisation_id, config: cfg };
      }
    }
    return null;
  }

  upsertOrgSsoScim(organisationId: string, config: Record<string, unknown>): void {
    this.db
      .prepare(
        `INSERT INTO org_sso_scim (organisation_id, config_json, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(organisation_id) DO UPDATE SET
           config_json = excluded.config_json,
           updated_at = excluded.updated_at`,
      )
      .run(organisationId, JSON.stringify(config), new Date().toISOString());
  }

  listScimGroups(organisationId: string): Array<{
    id: string;
    organisationId: string;
    displayName: string;
    role: string;
    memberUserIds: string[];
    createdAt: string;
  }> {
    const rows = this.db
      .prepare(
        'SELECT id, organisation_id, display_name, role, member_user_ids_json, created_at FROM scim_groups WHERE organisation_id = ? ORDER BY created_at ASC',
      )
      .all(organisationId) as Array<{
      id: string;
      organisation_id: string;
      display_name: string;
      role: string;
      member_user_ids_json: string;
      created_at: string;
    }>;
    return rows.map((r) => ({
      id: r.id,
      organisationId: r.organisation_id,
      displayName: r.display_name,
      role: r.role,
      memberUserIds: JSON.parse(r.member_user_ids_json) as string[],
      createdAt: r.created_at,
    }));
  }

  upsertScimGroup(group: {
    id: string;
    organisationId: string;
    displayName: string;
    role: string;
    memberUserIds: string[];
    createdAt: string;
  }) {
    this.db
      .prepare(
        `INSERT INTO scim_groups (id, organisation_id, display_name, role, member_user_ids_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           display_name = excluded.display_name,
           role = excluded.role,
           member_user_ids_json = excluded.member_user_ids_json`,
      )
      .run(
        group.id,
        group.organisationId,
        group.displayName,
        group.role,
        JSON.stringify(group.memberUserIds),
        group.createdAt,
      );
    return group;
  }

  deleteScimGroup(organisationId: string, id: string): boolean {
    return (
      this.db
        .prepare('DELETE FROM scim_groups WHERE id = ? AND organisation_id = ?')
        .run(id, organisationId).changes > 0
    );
  }

  // --- P8-05: Git Connections ---
  listGitConnections(workspaceId: string) {
    const rows = this.db
      .prepare(
        `SELECT id, workspace_id, collection_id, provider, repo_url, branch, file_path, token, last_synced_at, last_commit_sha, last_synced_content, created_at
         FROM git_connections WHERE workspace_id = ? ORDER BY created_at DESC`,
      )
      .all(workspaceId) as Array<{
      id: string;
      workspace_id: string;
      collection_id: string;
      provider: 'github' | 'gitlab' | 'bitbucket';
      repo_url: string;
      branch: string;
      file_path: string;
      token: string;
      last_synced_at: string | null;
      last_commit_sha: string | null;
      last_synced_content: string | null;
      created_at: string;
    }>;
    return rows.map((r) => ({
      id: r.id,
      workspaceId: r.workspace_id,
      collectionId: r.collection_id,
      provider: r.provider,
      repoUrl: r.repo_url,
      branch: r.branch,
      filePath: r.file_path,
      hasToken: Boolean(r.token),
      token: r.token,
      lastSyncedAt: r.last_synced_at,
      lastCommitSha: r.last_commit_sha,
      lastSyncedContent: r.last_synced_content,
      createdAt: r.created_at,
    }));
  }

  getGitConnection(id: string) {
    const r = this.db
      .prepare(
        `SELECT id, workspace_id, collection_id, provider, repo_url, branch, file_path, token, last_synced_at, last_commit_sha, last_synced_content, created_at
         FROM git_connections WHERE id = ?`,
      )
      .get(id) as
      | {
          id: string;
          workspace_id: string;
          collection_id: string;
          provider: 'github' | 'gitlab' | 'bitbucket';
          repo_url: string;
          branch: string;
          file_path: string;
          token: string;
          last_synced_at: string | null;
          last_commit_sha: string | null;
          last_synced_content: string | null;
          created_at: string;
        }
      | undefined;
    if (!r) return null;
    return {
      id: r.id,
      workspaceId: r.workspace_id,
      collectionId: r.collection_id,
      provider: r.provider,
      repoUrl: r.repo_url,
      branch: r.branch,
      filePath: r.file_path,
      token: r.token,
      lastSyncedAt: r.last_synced_at,
      lastCommitSha: r.last_commit_sha,
      lastSyncedContent: r.last_synced_content,
      createdAt: r.created_at,
    };
  }

  upsertGitConnection(conn: {
    id: string;
    workspaceId: string;
    collectionId: string;
    provider: 'github' | 'gitlab' | 'bitbucket';
    repoUrl: string;
    branch: string;
    filePath: string;
    token: string;
    lastSyncedAt?: string | null;
    lastCommitSha?: string | null;
    lastSyncedContent?: string | null;
    createdAt: string;
  }) {
    this.db
      .prepare(
        `INSERT INTO git_connections (id, workspace_id, collection_id, provider, repo_url, branch, file_path, token, last_synced_at, last_commit_sha, last_synced_content, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           branch = excluded.branch,
           file_path = excluded.file_path,
           token = excluded.token,
           last_synced_at = excluded.last_synced_at,
           last_commit_sha = excluded.last_commit_sha,
           last_synced_content = excluded.last_synced_content`,
      )
      .run(
        conn.id,
        conn.workspaceId,
        conn.collectionId,
        conn.provider,
        conn.repoUrl,
        conn.branch,
        conn.filePath,
        conn.token,
        conn.lastSyncedAt ?? null,
        conn.lastCommitSha ?? null,
        conn.lastSyncedContent ?? null,
        conn.createdAt,
      );
    return conn;
  }

  deleteGitConnection(id: string): boolean {
    return this.db.prepare('DELETE FROM git_connections WHERE id = ?').run(id).changes > 0;
  }

  // --- P8-06: Distributed Runner Nodes ---
  listRunnerNodes(workspaceId: string) {
    const rows = this.db
      .prepare(
        `SELECT id, workspace_id, name, region, endpoint_url, status, max_vus, last_heartbeat_at, capabilities_json, created_at
         FROM runner_nodes WHERE workspace_id = ? ORDER BY created_at DESC`,
      )
      .all(workspaceId) as Array<{
      id: string;
      workspace_id: string;
      name: string;
      region: string;
      endpoint_url: string;
      status: string;
      max_vus: number;
      last_heartbeat_at: string;
      capabilities_json: string;
      created_at: string;
    }>;
    return rows.map((r) => ({
      id: r.id,
      workspaceId: r.workspace_id,
      name: r.name,
      region: r.region,
      endpointUrl: r.endpoint_url,
      status: r.status,
      maxVUs: r.max_vus,
      lastHeartbeatAt: r.last_heartbeat_at,
      capabilities: JSON.parse(r.capabilities_json) as Record<string, unknown>,
      createdAt: r.created_at,
    }));
  }

  upsertRunnerNode(node: {
    id: string;
    workspaceId: string;
    name: string;
    region: string;
    endpointUrl: string;
    status: string;
    maxVUs: number;
    lastHeartbeatAt: string;
    capabilities?: Record<string, unknown>;
    createdAt: string;
  }) {
    this.db
      .prepare(
        `INSERT INTO runner_nodes (id, workspace_id, name, region, endpoint_url, status, max_vus, last_heartbeat_at, capabilities_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           name = excluded.name,
           region = excluded.region,
           endpoint_url = excluded.endpoint_url,
           status = excluded.status,
           max_vus = excluded.max_vus,
           last_heartbeat_at = excluded.last_heartbeat_at,
           capabilities_json = excluded.capabilities_json`,
      )
      .run(
        node.id,
        node.workspaceId,
        node.name,
        node.region,
        node.endpointUrl,
        node.status,
        node.maxVUs,
        node.lastHeartbeatAt,
        JSON.stringify(node.capabilities ?? {}),
        node.createdAt,
      );
    return node;
  }

  saveDocsDomain(host: string, collectionId: string, token: string): boolean {
    return this.db.prepare(`INSERT INTO docs_domains (host, collection_id, token) VALUES (?, ?, ?)
      ON CONFLICT(host) DO UPDATE SET token = excluded.token WHERE docs_domains.collection_id = excluded.collection_id`).run(host, collectionId, token).changes > 0;
  }

  findDocsDomain(host: string): string | undefined {
    return (this.db.prepare('SELECT token FROM docs_domains WHERE host = ?').get(host) as { token: string } | undefined)?.token;
  }

  deleteRunnerNode(id: string): boolean {
    return this.db.prepare('DELETE FROM runner_nodes WHERE id = ?').run(id).changes > 0;
  }

  // --- P8-08: Per-Domain Client Certificates ---
  listClientCertificates(workspaceId: string) {
    const rows = this.db
      .prepare(
        `SELECT id, workspace_id, host_pattern, cert_pem, key_pem, ca_pem, pfx_base64, passphrase, enabled, created_at
         FROM client_certificates WHERE workspace_id = ? ORDER BY created_at DESC`,
      )
      .all(workspaceId) as Array<{
      id: string;
      workspace_id: string;
      host_pattern: string;
      cert_pem: string | null;
      key_pem: string | null;
      ca_pem: string | null;
      pfx_base64: string | null;
      passphrase: string | null;
      enabled: number;
      created_at: string;
    }>;
    return rows.map((r) => ({
      id: r.id,
      workspaceId: r.workspace_id,
      hostPattern: r.host_pattern,
      certPem: r.cert_pem ?? undefined,
      keyPem: r.key_pem ?? undefined,
      caPem: r.ca_pem ?? undefined,
      pfxBase64: r.pfx_base64 ?? undefined,
      passphrase: r.passphrase ?? undefined,
      enabled: Boolean(r.enabled),
      createdAt: r.created_at,
    }));
  }

  upsertClientCertificate(cert: {
    id: string;
    workspaceId: string;
    hostPattern: string;
    certPem?: string;
    keyPem?: string;
    caPem?: string;
    pfxBase64?: string;
    passphrase?: string;
    enabled: boolean;
    createdAt: string;
  }) {
    this.db
      .prepare(
        `INSERT INTO client_certificates (id, workspace_id, host_pattern, cert_pem, key_pem, ca_pem, pfx_base64, passphrase, enabled, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           host_pattern = excluded.host_pattern,
           cert_pem = excluded.cert_pem,
           key_pem = excluded.key_pem,
           ca_pem = excluded.ca_pem,
           pfx_base64 = excluded.pfx_base64,
           passphrase = excluded.passphrase,
           enabled = excluded.enabled`,
      )
      .run(
        cert.id,
        cert.workspaceId,
        cert.hostPattern,
        cert.certPem ?? null,
        cert.keyPem ?? null,
        cert.caPem ?? null,
        cert.pfxBase64 ?? null,
        cert.passphrase ?? null,
        cert.enabled ? 1 : 0,
        cert.createdAt,
      );
    return cert;
  }

  deleteClientCertificate(id: string): boolean {
    return this.db.prepare('DELETE FROM client_certificates WHERE id = ?').run(id).changes > 0;
  }

  // --- P8-09: Org Governance Policies ---
  getOrgGovernancePolicy(organisationId: string): {
    requireAuth: boolean;
    requireDescriptions: boolean;
    requireHttps: boolean;
    namingConvention: 'any' | 'kebab-case' | 'Title Case';
    minScore: number;
    updatedAt?: string;
  } {
    const row = this.db
      .prepare('SELECT policy_json, updated_at FROM org_governance_policies WHERE organisation_id = ?')
      .get(organisationId) as { policy_json: string; updated_at: string } | undefined;
    if (!row) {
      return {
        requireAuth: true,
        requireDescriptions: true,
        requireHttps: true,
        namingConvention: 'any',
        minScore: 75,
      };
    }
    return {
      ...(JSON.parse(row.policy_json) as {
        requireAuth: boolean;
        requireDescriptions: boolean;
        requireHttps: boolean;
        namingConvention: 'any' | 'kebab-case' | 'Title Case';
        minScore: number;
      }),
      updatedAt: row.updated_at,
    };
  }

  upsertOrgGovernancePolicy(
    organisationId: string,
    policy: {
      requireAuth: boolean;
      requireDescriptions: boolean;
      requireHttps: boolean;
      namingConvention: 'any' | 'kebab-case' | 'Title Case';
      minScore: number;
    },
  ) {
    const updatedAt = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO org_governance_policies (organisation_id, policy_json, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(organisation_id) DO UPDATE SET
           policy_json = excluded.policy_json,
           updated_at = excluded.updated_at`,
      )
      .run(organisationId, JSON.stringify(policy), updatedAt);
    return { ...policy, updatedAt };
  }

  findUserById(userId: string): { id: string; email: string; displayName: string; createdAt: string } | null {
    const row = this.db
      .prepare('SELECT id, email, display_name, created_at FROM users WHERE id = ?')
      .get(userId) as
      | { id: string; email: string; display_name: string; created_at: string }
      | undefined;
    if (!row) return null;
    return {
      id: row.id,
      email: row.email,
      displayName: row.display_name,
      createdAt: row.created_at,
    };
  }

  setActiveSession(userId: string, sessionId: string, deviceLabel?: string): void {
    const updatedAt = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO user_sessions (user_id, session_id, device_label, updated_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(user_id) DO UPDATE SET
           session_id = excluded.session_id,
           device_label = excluded.device_label,
           updated_at = excluded.updated_at`,
      )
      .run(userId, sessionId, deviceLabel ?? null, updatedAt);
  }

  getActiveSession(userId: string): { sessionId: string; deviceLabel: string | null; updatedAt: string } | null {
    const row = this.db
      .prepare('SELECT session_id, device_label, updated_at FROM user_sessions WHERE user_id = ?')
      .get(userId) as { session_id: string; device_label: string | null; updated_at: string } | undefined;
    if (!row) return null;
    return {
      sessionId: row.session_id,
      deviceLabel: row.device_label,
      updatedAt: row.updated_at,
    };
  }

  clearActiveSession(userId: string): void {
    this.db.prepare('DELETE FROM user_sessions WHERE user_id = ?').run(userId);
  }

  createPersonalAccessToken(pat: {
    id: string;
    userId: string;
    organisationId: string;
    name: string;
    tokenPrefix: string;
    tokenHash: string;
    scopes: string[];
    expiresAt: string | null;
    createdAt: string;
  }): void {
    this.db
      .prepare(
        `INSERT INTO personal_access_tokens (id, user_id, organisation_id, name, token_prefix, token_hash, scopes_json, expires_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        pat.id,
        pat.userId,
        pat.organisationId,
        pat.name,
        pat.tokenPrefix,
        pat.tokenHash,
        JSON.stringify(pat.scopes),
        pat.expiresAt,
        pat.createdAt,
      );
  }

  listPersonalAccessTokens(userId: string, organisationId: string): Array<{
    id: string;
    name: string;
    tokenPrefix: string;
    scopes: string[];
    expiresAt: string | null;
    lastUsedAt: string | null;
    createdAt: string;
    revokedAt: string | null;
  }> {
    const rows = this.db
      .prepare(
        `SELECT id, name, token_prefix, scopes_json, expires_at, last_used_at, created_at, revoked_at
         FROM personal_access_tokens
         WHERE user_id = ? AND organisation_id = ?
         ORDER BY created_at DESC`,
      )
      .all(userId, organisationId) as Array<{
      id: string;
      name: string;
      token_prefix: string;
      scopes_json: string;
      expires_at: string | null;
      last_used_at: string | null;
      created_at: string;
      revoked_at: string | null;
    }>;
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      tokenPrefix: r.token_prefix,
      scopes: JSON.parse(r.scopes_json) as string[],
      expiresAt: r.expires_at,
      lastUsedAt: r.last_used_at,
      createdAt: r.created_at,
      revokedAt: r.revoked_at,
    }));
  }

  findValidPersonalAccessTokenByHash(
    tokenHash: string,
    nowIso: string,
  ): { id: string; userId: string; organisationId: string; scopes: string[] } | null {
    const row = this.db
      .prepare(
        `SELECT id, user_id, organisation_id, scopes_json, expires_at, revoked_at
         FROM personal_access_tokens
         WHERE token_hash = ?`,
      )
      .get(tokenHash) as
      | {
          id: string;
          user_id: string;
          organisation_id: string;
          scopes_json: string;
          expires_at: string | null;
          revoked_at: string | null;
        }
      | undefined;
    if (!row || row.revoked_at) return null;
    if (row.expires_at && row.expires_at <= nowIso) return null;
    return {
      id: row.id,
      userId: row.user_id,
      organisationId: row.organisation_id,
      scopes: JSON.parse(row.scopes_json) as string[],
    };
  }

  touchPersonalAccessToken(id: string, nowIso: string): void {
    this.db.prepare('UPDATE personal_access_tokens SET last_used_at = ? WHERE id = ?').run(nowIso, id);
  }

  revokePersonalAccessToken(id: string, userId: string, nowIso: string): boolean {
    const res = this.db
      .prepare('UPDATE personal_access_tokens SET revoked_at = ? WHERE id = ? AND user_id = ? AND revoked_at IS NULL')
      .run(nowIso, id, userId);
    return Number(res.changes ?? 0) > 0;
  }
}
