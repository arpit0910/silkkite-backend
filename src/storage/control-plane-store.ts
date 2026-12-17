import { Injectable, Optional, type OnModuleDestroy } from '@nestjs/common';
import type {
  Collection,
  Environment,
  Folder,
  RequestDefinition,
  Role,
  Workspace,
} from '../contracts/index.js';
import type {
  AuditLogRecord,
  OrganisationMemberRecord,
  OrganisationRecord,
  SyncEventRecord,
} from '../auth/session.js';
import { SqliteStorage } from './sqlite-storage.js';

@Injectable()
export class ControlPlaneStore implements OnModuleDestroy {
  readonly sqlite: SqliteStorage;
  readonly organisations = new Map<string, OrganisationRecord>();
  readonly members = new Map<string, OrganisationMemberRecord[]>();
  readonly auditLogs: AuditLogRecord[] = [];
  readonly syncEvents: SyncEventRecord[] = [];
  readonly processedIdempotencyKeys = new Map<string, SyncEventRecord>();
  readonly workspaceOrgIndex = new Map<string, string>();
  private readonly syncListeners = new Set<(event: SyncEventRecord) => void>();
  private syncSequence = 0;

  constructor(@Optional() dbPath?: string) {
    const resolvedPath =
      dbPath ?? process.env.SQLITE_DB_PATH ?? './.postpecker-data/postpecker.sqlite';
    this.sqlite = new SqliteStorage(resolvedPath);
    const contained = this.sqlite.containLegacySamlAuthentication();
    this.bootstrapDefaultTenant();
    for (const organisationId of contained) this.recordAudit({ organisationId, actorId: 'system', action: 'auth.saml.contained', resourceType: 'organisation', resourceId: organisationId, metadata: {} });
  }

  onModuleDestroy(): void {
    this.sqlite.close();
  }

  private bootstrapDefaultTenant(): void {
    for (const org of this.sqlite.listOrganisations()) {
      this.organisations.set(org.id, org);
    }
    for (const m of this.sqlite.listOrgMembers()) {
      const list = this.members.get(m.organisationId) ?? [];
      if (!list.some((existing) => existing.id === m.id)) {
        list.push({
          id: m.id,
          organisationId: m.organisationId,
          userId: m.userId,
          email: m.email,
          displayName: m.displayName,
          role: m.role as Role,
          createdAt: m.createdAt,
        });
        this.members.set(m.organisationId, list);
      }
    }

    const now = new Date().toISOString();
    const defaultOrgId = 'org-default';
    if (!this.organisations.has(defaultOrgId)) {
      this.organisations.set(defaultOrgId, {
        id: defaultOrgId,
        name: 'Postpecker Local Org',
        slug: 'local-org',
        createdAt: now,
      });
      this.members.set(defaultOrgId, [
        {
          id: 'mem-default-owner',
          organisationId: defaultOrgId,
          userId: 'user-local-owner',
          email: 'owner@postpecker.local',
          displayName: 'Local Owner',
          role: 'OWNER',
          createdAt: now,
        },
      ]);
    }

    const workspaces = this.sqlite.listWorkspaces();
    if (workspaces.length === 0) {
      const ws = this.sqlite.upsertWorkspace({
        id: 'ws-default',
        organisationId: defaultOrgId,
        projectId: 'proj-default',
        name: 'Default Workspace',
        visibility: 'private',
        defaultAuth: { type: 'none' },
        version: 1,
      });
      this.workspaceOrgIndex.set(ws.id, ws.organisationId);
    } else {
      for (const ws of workspaces) {
        this.workspaceOrgIndex.set(ws.id, ws.organisationId);
        if (!this.organisations.has(ws.organisationId)) {
          this.organisations.set(ws.organisationId, {
            id: ws.organisationId,
            name: `Org ${ws.organisationId}`,
            slug: ws.organisationId,
            createdAt: now,
          });
        }
      }
    }
  }

  ensureOrg(
    org: OrganisationRecord,
    owner: { userId: string; email: string; displayName: string; role?: Role },
  ): void {
    this.organisations.set(org.id, org);
    this.sqlite.upsertOrganisation(org);
    const list = this.members.get(org.id) ?? [];
    if (!list.some((m) => m.userId === owner.userId)) {
      const member: OrganisationMemberRecord = {
        id: `mem-${org.id}-${owner.userId}`,
        organisationId: org.id,
        userId: owner.userId,
        email: owner.email,
        displayName: owner.displayName,
        role: owner.role ?? 'OWNER',
        createdAt: new Date().toISOString(),
      };
      list.push(member);
      this.members.set(org.id, list);
      this.sqlite.upsertOrgMember(member);
    }
  }

  listMembers(organisationId: string): OrganisationMemberRecord[] {
    const members = this.sqlite.listOrgMembers().filter(member => member.organisationId === organisationId).map(member => ({ ...member, role: member.role as Role }));
    this.members.set(organisationId, members);
    return members;
  }

  getMemberRole(organisationId: string, userId: string): Role | null {
    const persisted = this.sqlite.findOrgMemberRole(organisationId, userId);
    if (persisted) return persisted as Role;
    // The built-in local identity exists only for explicitly enabled development access.
    if (organisationId === 'org-default' && userId === 'user-local-owner' && process.env.NODE_ENV !== 'production' && process.env.AUTH_MODE !== 'oidc' && process.env.REQUIRE_AUTH !== 'true') return 'OWNER';
    return null;
  }

  getWorkspaceForOrg(workspaceId: string, organisationId: string): Workspace | null {
    const all = this.sqlite.listWorkspaces();
    return all.find((w) => w.id === workspaceId && w.organisationId === organisationId) ?? null;
  }

  listWorkspacesForOrg(organisationId: string): Workspace[] {
    return this.sqlite.listWorkspaces().filter((w) => w.organisationId === organisationId);
  }

  getCollectionForOrg(collectionId: string | null, organisationId: string): Collection | null {
    const col = this.sqlite.getCollection(collectionId);
    if (!col) return null;
    const ws = this.getWorkspaceForOrg(col.workspaceId, organisationId);
    return ws ? col : null;
  }

  getFolderForOrg(folderId: string, organisationId: string): Folder | null {
    const folder = this.sqlite.getFolder(folderId);
    if (!folder) return null;
    const ws = this.getWorkspaceForOrg(folder.workspaceId, organisationId);
    return ws ? folder : null;
  }

  getRequestForOrg(requestId: string, organisationId: string): RequestDefinition | null {
    const req = this.sqlite.getRequest(requestId);
    if (!req) return null;
    const ws = this.getWorkspaceForOrg(req.workspaceId, organisationId);
    return ws ? req : null;
  }

  getEnvironmentForOrg(envId: string, workspaceId: string, organisationId: string): Environment | null {
    const ws = this.getWorkspaceForOrg(workspaceId, organisationId);
    if (!ws) return null;
    return this.sqlite.listEnvironments(workspaceId).find((e) => e.id === envId) ?? null;
  }

  recordAudit(entry: Omit<AuditLogRecord, 'id' | 'createdAt'>): AuditLogRecord {
    const rec: AuditLogRecord = {
      ...entry,
      id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      createdAt: new Date().toISOString(),
    };
    this.sqlite.saveOrganisationAudit(rec);
    this.auditLogs.push({ ...rec, metadata: {} });
    if (this.auditLogs.length > 10000) this.auditLogs.splice(0, this.auditLogs.length - 10000);
    return rec;
  }

  onSyncEvent(listener: (event: SyncEventRecord) => void): () => void {
    this.syncListeners.add(listener);
    return () => this.syncListeners.delete(listener);
  }

  appendSyncEvent(event: Omit<SyncEventRecord, 'sequence' | 'createdAt'>): SyncEventRecord {
    const existing = this.processedIdempotencyKeys.get(event.idempotencyKey);
    if (existing) return existing;

    this.syncSequence += 1;
    const rec: SyncEventRecord = {
      ...event,
      sequence: this.syncSequence,
      createdAt: new Date().toISOString(),
    };
    this.syncEvents.push(rec);
    this.processedIdempotencyKeys.set(event.idempotencyKey, rec);
    for (const listener of this.syncListeners) {
      listener(rec);
    }
    return rec;
  }
}
