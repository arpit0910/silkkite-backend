import {
  CollectionSchema,
  RequestDefinitionSchema,
  WorkspaceSchema,
  type Collection,
  type RequestDefinition,
  type Workspace,
} from '../contracts/index.js';
import { ConflictError } from './sqlite-storage.js';

export interface PgQueryResult<R = Record<string, unknown>> {
  rows: R[];
  rowCount: number | null;
}

export interface PgClientLike {
  query<R = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<PgQueryResult<R>>;
}

export const POSTGRES_MIGRATIONS: Array<{ version: number; name: string; sql: string }> = [
  {
    version: 1,
    name: '001_postgres_initial',
    sql: `
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE TABLE IF NOT EXISTS workspaces (
        id TEXT PRIMARY KEY,
        organisation_id TEXT NOT NULL,
        project_id TEXT NOT NULL,
        name TEXT NOT NULL,
        visibility TEXT NOT NULL DEFAULT 'private',
        default_auth_json JSONB NOT NULL,
        version INTEGER NOT NULL DEFAULT 1,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_workspaces_org ON workspaces (organisation_id);
      CREATE TABLE IF NOT EXISTS collections (
        id TEXT PRIMARY KEY,
        organisation_id TEXT NOT NULL,
        workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        config_json JSONB NOT NULL,
        sort_order INTEGER NOT NULL DEFAULT 0,
        version INTEGER NOT NULL DEFAULT 1,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_collections_org_ws ON collections (organisation_id, workspace_id);
      CREATE TABLE IF NOT EXISTS requests (
        id TEXT PRIMARY KEY,
        organisation_id TEXT NOT NULL,
        workspace_id TEXT NOT NULL,
        collection_id TEXT NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
        folder_id TEXT,
        name TEXT NOT NULL,
        protocol TEXT NOT NULL DEFAULT 'http',
        method TEXT NOT NULL DEFAULT 'GET',
        url_template TEXT NOT NULL DEFAULT '',
        config_json JSONB NOT NULL,
        sort_order INTEGER NOT NULL DEFAULT 0,
        version INTEGER NOT NULL DEFAULT 1,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_requests_org_col ON requests (organisation_id, collection_id);
      CREATE TABLE IF NOT EXISTS audit_logs (
        id TEXT PRIMARY KEY,
        organisation_id TEXT NOT NULL,
        actor_id TEXT NOT NULL,
        action TEXT NOT NULL,
        resource_type TEXT NOT NULL,
        resource_id TEXT NOT NULL,
        metadata_json JSONB NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_audit_org_time ON audit_logs (organisation_id, created_at DESC);
    `,
  },
];

/**
 * PostgreSQL runtime storage adapter matching ControlPlaneStore semantics.
 * Accepts any node-postgres (`pg`) Pool or Client implementing PgClientLike.
 */
export class PostgresStorage {
  constructor(private readonly client: PgClientLike) {}

  async migrate(): Promise<number[]> {
    await this.client.query(
      `CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`,
    );
    const existing = await this.client.query<{ version: number }>('SELECT version FROM schema_migrations');
    const appliedSet = new Set(existing.rows.map((r) => Number(r.version)));
    const newlyApplied: number[] = [];

    for (const m of POSTGRES_MIGRATIONS) {
      if (appliedSet.has(m.version)) continue;
      await this.client.query(m.sql);
      await this.client.query('INSERT INTO schema_migrations (version, name) VALUES ($1, $2)', [
        m.version,
        m.name,
      ]);
      newlyApplied.push(m.version);
    }
    return newlyApplied;
  }

  async upsertWorkspace(ws: Workspace): Promise<Workspace> {
    const parsed = WorkspaceSchema.parse(ws);
    await this.client.query(
      `INSERT INTO workspaces (id, organisation_id, project_id, name, visibility, default_auth_json, version)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, visibility = EXCLUDED.visibility, default_auth_json = EXCLUDED.default_auth_json, version = EXCLUDED.version, updated_at = NOW()`,
      [
        parsed.id,
        parsed.organisationId,
        parsed.projectId,
        parsed.name,
        parsed.visibility,
        JSON.stringify(parsed.defaultAuth),
        parsed.version,
      ],
    );
    return parsed;
  }

  async listWorkspacesForOrg(organisationId: string): Promise<Workspace[]> {
    const res = await this.client.query<{
      id: string;
      organisation_id: string;
      project_id: string;
      name: string;
      visibility: 'private' | 'team' | 'organisation';
      default_auth_json: unknown;
      version: number;
    }>(
      'SELECT id, organisation_id, project_id, name, visibility, default_auth_json, version FROM workspaces WHERE organisation_id = $1',
      [organisationId],
    );
    return res.rows.map((r) =>
      WorkspaceSchema.parse({
        id: r.id,
        organisationId: r.organisation_id,
        projectId: r.project_id,
        name: r.name,
        visibility: r.visibility,
        defaultAuth:
          typeof r.default_auth_json === 'string'
            ? JSON.parse(r.default_auth_json)
            : r.default_auth_json,
        version: Number(r.version),
      }),
    );
  }

  async saveCollection(organisationId: string, col: Collection, expectedVersion?: number): Promise<Collection> {
    const parsed = CollectionSchema.parse(col);
    const existing = await this.client.query<{ version: number }>(
      'SELECT version FROM collections WHERE id = $1 AND organisation_id = $2',
      [parsed.id, organisationId],
    );
    if (existing.rows.length > 0) {
      const currentVersion = Number(existing.rows[0]!.version);
      if (expectedVersion !== undefined && expectedVersion !== currentVersion) {
        throw new ConflictError('collection', parsed.id, expectedVersion, currentVersion);
      }
      const next = { ...parsed, version: currentVersion + 1 };
      await this.client.query(
        'UPDATE collections SET name = $1, description = $2, config_json = $3, sort_order = $4, version = $5, updated_at = NOW() WHERE id = $6 AND organisation_id = $7',
        [
          next.name,
          next.description,
          JSON.stringify({ auth: next.auth, scripts: next.scripts, variables: next.variables }),
          next.sortOrder,
          next.version,
          next.id,
          organisationId,
        ],
      );
      return next;
    }

    await this.client.query(
      'INSERT INTO collections (id, organisation_id, workspace_id, name, description, config_json, sort_order, version) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)',
      [
        parsed.id,
        organisationId,
        parsed.workspaceId,
        parsed.name,
        parsed.description,
        JSON.stringify({ auth: parsed.auth, scripts: parsed.scripts, variables: parsed.variables }),
        parsed.sortOrder,
        parsed.version,
      ],
    );
    return parsed;
  }

  async saveRequest(organisationId: string, req: RequestDefinition, expectedVersion?: number): Promise<RequestDefinition> {
    const parsed = RequestDefinitionSchema.parse(req);
    const existing = await this.client.query<{ version: number }>(
      'SELECT version FROM requests WHERE id = $1 AND organisation_id = $2',
      [parsed.id, organisationId],
    );
    if (existing.rows.length > 0) {
      const currentVersion = Number(existing.rows[0]!.version);
      if (expectedVersion !== undefined && expectedVersion !== currentVersion) {
        throw new ConflictError('request', parsed.id, expectedVersion, currentVersion);
      }
      const next = { ...parsed, version: currentVersion + 1 };
      await this.client.query(
        'UPDATE requests SET name = $1, method = $2, url_template = $3, config_json = $4, version = $5, updated_at = NOW() WHERE id = $6 AND organisation_id = $7',
        [next.name, next.method, next.urlTemplate, JSON.stringify(next), next.version, next.id, organisationId],
      );
      return next;
    }

    await this.client.query(
      'INSERT INTO requests (id, organisation_id, workspace_id, collection_id, folder_id, name, protocol, method, url_template, config_json, sort_order, version) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)',
      [
        parsed.id,
        organisationId,
        parsed.workspaceId,
        parsed.collectionId,
        parsed.folderId,
        parsed.name,
        parsed.protocol,
        parsed.method,
        parsed.urlTemplate,
        JSON.stringify(parsed),
        parsed.sortOrder,
        parsed.version,
      ],
    );
    return parsed;
  }

  async recordAudit(entry: {
    id: string;
    organisationId: string;
    actorId: string;
    action: string;
    resourceType: string;
    resourceId: string;
    metadata: Record<string, unknown>;
  }): Promise<void> {
    await this.client.query(
      'INSERT INTO audit_logs (id, organisation_id, actor_id, action, resource_type, resource_id, metadata_json) VALUES ($1, $2, $3, $4, $5, $6, $7)',
      [
        entry.id,
        entry.organisationId,
        entry.actorId,
        entry.action,
        entry.resourceType,
        entry.resourceId,
        JSON.stringify(entry.metadata),
      ],
    );
  }
}
