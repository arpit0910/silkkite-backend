import { type OnModuleDestroy } from '@nestjs/common';
import type { Collection, Environment, Folder, RequestDefinition, Role, Workspace } from '../contracts/index.js';
import type { AuditLogRecord, OrganisationMemberRecord, OrganisationRecord, SyncEventRecord } from '../auth/session.js';
import { SqliteStorage } from './sqlite-storage.js';
export declare class ControlPlaneStore implements OnModuleDestroy {
    readonly sqlite: SqliteStorage;
    readonly organisations: Map<string, OrganisationRecord>;
    readonly members: Map<string, OrganisationMemberRecord[]>;
    readonly auditLogs: AuditLogRecord[];
    readonly syncEvents: SyncEventRecord[];
    readonly processedIdempotencyKeys: Map<string, SyncEventRecord>;
    readonly workspaceOrgIndex: Map<string, string>;
    private readonly syncListeners;
    private syncSequence;
    constructor(dbPath?: string);
    onModuleDestroy(): void;
    private bootstrapDefaultTenant;
    ensureOrg(org: OrganisationRecord, owner: {
        userId: string;
        email: string;
        displayName: string;
        role?: Role;
    }): void;
    listMembers(organisationId: string): OrganisationMemberRecord[];
    getMemberRole(organisationId: string, userId: string): Role | null;
    getWorkspaceForOrg(workspaceId: string, organisationId: string): Workspace | null;
    listWorkspacesForOrg(organisationId: string): Workspace[];
    getCollectionForOrg(collectionId: string | null, organisationId: string): Collection | null;
    getFolderForOrg(folderId: string, organisationId: string): Folder | null;
    getRequestForOrg(requestId: string, organisationId: string): RequestDefinition | null;
    getEnvironmentForOrg(envId: string, workspaceId: string, organisationId: string): Environment | null;
    recordAudit(entry: Omit<AuditLogRecord, 'id' | 'createdAt'>): AuditLogRecord;
    onSyncEvent(listener: (event: SyncEventRecord) => void): () => void;
    appendSyncEvent(event: Omit<SyncEventRecord, 'sequence' | 'createdAt'>): SyncEventRecord;
}
