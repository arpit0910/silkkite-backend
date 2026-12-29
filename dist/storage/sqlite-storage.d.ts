import { type HttpMonitor } from '../services/http-monitor.js';
import { type SidebarPreferencesPatch } from '../contracts/sidebar-preferences.js';
import { type DesignRules } from '../contracts/design-rules.js';
import type { CollectionReview } from '../contracts/collection-review.js';
import { type MonitorPolicy } from '../services/monitor-policy.js';
import { type Collection, type Environment, type Folder, type RequestDefinition, type RunResult, type SavedExample, type SyncOperation, type Workspace } from '../contracts/index.js';
export declare class ConflictError extends Error {
    readonly code = "VERSION_CONFLICT";
    readonly serverVersion: number;
    readonly expectedVersion: number;
    readonly serverState?: unknown;
    constructor(entityType: string, id: string, expectedVersion: number, serverVersion: number, serverState?: unknown);
}
export declare class SqliteStorage {
    private readonly db;
    constructor(dbPath: string);
    createEmailInbox(input: {
        id: string;
        organisationId: string;
        workspaceId: string;
        createdBy: string;
        name: string;
        address: string;
        username: string;
        passwordHash: string;
        passwordCiphertext: string;
        now: string;
    }): void;
    findEmailInboxByUsername(username: string): Record<string, unknown> | undefined;
    findEmailInboxById(id: string): Record<string, unknown> | undefined;
    findEmailInbox(organisationId: string, id: string): Record<string, unknown> | undefined;
    listEmailInboxes(organisationId: string, workspaceId: string): Array<Record<string, unknown>>;
    renameEmailInbox(organisationId: string, id: string, name: string, now: string): boolean;
    rotateEmailInboxCredentials(organisationId: string, id: string, username: string, passwordHash: string, passwordCiphertext: string, now: string): boolean;
    deleteEmailInbox(organisationId: string, id: string): boolean;
    emailInboxUsage(organisationId: string, inboxId: string): number | null;
    countEmailMessagesSince(inboxId: string, since: string): number;
    saveCapturedEmail(input: {
        id: string;
        inboxId: string;
        from: string;
        to: string;
        cc: string;
        recipients: string;
        subject: string;
        headers: string;
        text: string;
        html: string;
        messageId: string;
        raw: Buffer;
        receivedAt: string;
        attachments: Array<{
            id: string;
            filename: string;
            contentType: string;
            content: Buffer;
            size: number;
            contentId: string;
            inline: boolean;
        }>;
    }): void;
    listCapturedEmails(organisationId: string, inboxId: string, query: string, limit: number, offset: number): {
        total: number;
        rows: Record<string, unknown>[];
    };
    getCapturedEmail(organisationId: string, inboxId: string, messageId: string): {
        row: Record<string, unknown>;
        attachments: Record<string, unknown>[];
    } | null;
    getCapturedEmailSource(organisationId: string, inboxId: string, messageId: string): {
        raw_email: Uint8Array;
    } | undefined;
    getCapturedEmailAttachment(organisationId: string, inboxId: string, messageId: string, attachmentId: string): {
        filename: string;
        content_type: string;
        content: Uint8Array;
    } | undefined;
    deleteCapturedEmail(organisationId: string, inboxId: string, messageId: string): boolean;
    clearCapturedEmails(organisationId: string, inboxId: string): number;
    cleanupCapturedEmails(before: string): number;
    getSidebarPreferences(userId: string): {
        position: "left" | "right";
        theme: "light" | "dark" | "system";
        density: "compact" | "comfortable";
        responseLayout: "split" | "right" | "stacked";
        expandedByWorkspace: Record<string, Record<string, boolean>>;
    };
    patchSidebarPreferences(userId: string, patch: SidebarPreferencesPatch): {
        position: "left" | "right";
        theme: "light" | "dark" | "system";
        density: "compact" | "comfortable";
        responseLayout: "split" | "right" | "stacked";
        expandedByWorkspace: Record<string, Record<string, boolean>>;
    };
    backupTo(path: string): Promise<void>;
    checkReadiness(): boolean;
    private runMigrations;
    transaction<T>(operation: () => T): T;
    close(): void;
    listWorkspaces(): Workspace[];
    upsertWorkspace(ws: Workspace): Workspace;
    listCollections(workspaceId: string): Collection[];
    getCollection(id: string | null): Collection | null;
    getOrCreateCollectionCode(collectionId: string): string;
    getCollectionByCode(rawCode: string): Collection | null;
    linkUserToCollection(userId: string, collectionId: string): void;
    unlinkUserFromCollection(userId: string, collectionId: string): boolean;
    isUserLinkedToCollection(userId: string, collectionId: string | null): boolean;
    listCollectionJoinedUsers(collectionId: string): Array<{
        userId: string;
        email: string;
        displayName: string;
        joinedAt: string;
    }>;
    listLinkedCollectionsForUser(userId: string): Collection[];
    saveCollection(collection: Collection, expectedVersion?: number): Collection;
    deleteCollection(id: string): boolean;
    listFolders(collectionId: string): Folder[];
    getFolder(id: string): Folder | null;
    private mapFolderRow;
    saveFolder(folder: Folder, expectedVersion?: number): Folder;
    deleteFolder(id: string): boolean;
    listRequests(collectionId: string): RequestDefinition[];
    listWorkspaceRequests(workspaceId: string): RequestDefinition[];
    getRequest(id: string): RequestDefinition | null;
    private mapRequestRow;
    saveRequest(reqDef: RequestDefinition, expectedVersion?: number): RequestDefinition;
    deleteRequest(id: string): boolean;
    listEnvironments(workspaceId: string): Environment[];
    getEnvironment(id: string): Environment | null;
    saveEnvironment(env: Environment, expectedVersion?: number): Environment;
    deleteEnvironment(id: string): boolean;
    listExamples(requestId: string): SavedExample[];
    saveExample(example: SavedExample): SavedExample;
    getExample(id: string): SavedExample | null;
    deleteExample(id: string): boolean;
    recordRunHistory(workspaceId: string, result: RunResult): void;
    listRunHistory(workspaceId: string, limit?: number): RunResult[];
    enqueueSyncOperation(op: SyncOperation): void;
    private recordTombstone;
    recordEmailDelivery(kind: string, delivered: boolean): void;
    emailDeliveryHealth(): Record<string, import("node:sqlite").SQLOutputValue> | undefined;
    resetAdminMfa(userId: string): void;
    getAdminMfa(userId: string): {
        secret: string | null;
        pending: string | null;
        recoveryJson: string;
    } | undefined;
    setMfaPending(userId: string, secret: string): void;
    confirmMfa(userId: string, pending: string, codes: string[], step: number): boolean;
    consumeMfaStep(userId: string, step: number): boolean;
    consumeRecoveryCode(userId: string, digest: string): boolean;
    recordPlatformAudit(id: string, actorId: string, action: string, resourceId?: string): void;
    listPlatformAudit(offset: number): {
        items: Record<string, import("node:sqlite").SQLOutputValue>[];
        total: number;
    };
    listIncidents(offset: number): {
        items: Record<string, import("node:sqlite").SQLOutputValue>[];
        total: number;
    };
    resolveIncident(fingerprint: string): boolean;
    getPlatformOverview(): {
        users: number;
        verifiedUsers: number;
        newUsers7d: number;
        teams: number;
        workspaces: number;
        collections: number;
        requests: number;
        runs24h: number;
        failedRuns24h: number;
        crashes24h: number;
    };
    listPlatformUsers(search: string, offset: number): {
        items: {
            id: string;
            email: string;
            displayName: string;
            createdAt: string;
            verifiedAt: string | null;
            teamCount: number;
        }[];
        total: number;
    };
    recordApplicationCrash(report: {
        id: string;
        source: 'browser' | 'backend';
        errorName: string;
        location: string;
        frames: string[];
        requestId?: string;
        releaseId?: string;
    }): void;
    private pruneApplicationCrashes;
    listApplicationCrashes(offset: number): {
        total: number;
        items: {
            frames: string[];
            id: string;
            source: "browser" | "backend";
            errorName: string;
            location: string;
            createdAt: string;
            releaseId: string;
            requestId: string | null;
        }[];
    };
    createUser(user: {
        id: string;
        email: string;
        displayName: string;
        passwordHash: string;
        createdAt: string;
    }): void;
    findUserByEmail(email: string): {
        id: string;
        email: string;
        displayName: string;
        passwordHash: string;
        createdAt: string;
    } | null;
    isPlatformAdminSeeded(userId: string): boolean;
    seedPlatformAdmin(input: {
        id: string;
        email: string;
        displayName: string;
        passwordHash: string;
    }): 'created' | 'provisioned' | 'unchanged';
    updateUserPassword(userId: string, passwordHash: string): void;
    isEmailVerified(userId: string): boolean;
    emailRecentlyRequested(userId: string, kind: 'reset' | 'verify', since: string): boolean;
    createEmailVerification(userId: string, tokenHash: string, expiresAt: string, createdAt: string): void;
    verifyEmail(tokenHash: string, now: string): string | null;
    createPasswordReset(reset: {
        id: string;
        userId: string;
        email: string;
        tokenHash: string;
        expiresAt: string;
        createdAt: string;
    }): void;
    findValidPasswordResetByTokenHash(tokenHash: string, nowIso: string): {
        id: string;
        userId: string;
        email: string;
        expiresAt: string;
    } | null;
    consumePasswordReset(tokenHash: string, now: string, passwordHash: string): {
        userId: string;
        email: string;
    } | null;
    markPasswordResetUsed(id: string, usedAt: string): void;
    upsertOrganisation(org: {
        id: string;
        name: string;
        slug: string;
        createdAt: string;
    }): void;
    listOrganisations(): Array<{
        id: string;
        name: string;
        slug: string;
        createdAt: string;
    }>;
    upsertOrgMember(member: {
        id: string;
        organisationId: string;
        userId: string;
        email: string;
        displayName: string;
        role: string;
        createdAt: string;
    }): void;
    findOrgMemberRole(organisationId: string, userId: string): string | null;
    deleteOrgMember(organisationId: string, id: string): void;
    listOrgMembers(): Array<{
        id: string;
        organisationId: string;
        userId: string;
        email: string;
        displayName: string;
        role: string;
        createdAt: string;
    }>;
    createInvitation(inv: {
        id: string;
        organisationId: string;
        email: string;
        role: string;
        token: string;
        invitedBy: string;
        createdAt: string;
    }): void;
    listInvitations(organisationId: string): Array<{
        id: string;
        organisationId: string;
        email: string;
        role: string;
        token: string;
        invitedBy: string;
        status: string;
        createdAt: string;
    }>;
    findInvitationByToken(token: string): {
        id: string;
        organisationId: string;
        email: string;
        role: string;
        token: string;
        invitedBy: string;
        status: string;
        createdAt: string;
    } | null;
    markInvitationAccepted(id: string): void;
    deleteInvitationsForEmail(organisationId: string, email: string, pendingOnly?: boolean): void;
    deleteInvitation(organisationId: string, id: string): boolean;
    monitorTargetSummary(id: string): {
        kind: string;
        displayUrl: string;
    } | {
        kind: string;
        displayUrl: null;
    };
    getHttpMonitor(id: string): HttpMonitor | null;
    createHttpMonitor(monitor: Parameters<SqliteStorage['saveMonitor']>[0], config: HttpMonitor, alertUrl: string | null, policy: MonitorPolicy, email: string | null): void;
    setMonitorEmail(id: string, email: string | null): void;
    updateMonitorNotifications(id: string, workspaceId: string, expectedVersion: number, email: string | null, webhook: string | null | undefined): boolean;
    updateMonitorSettings(id: string, workspaceId: string, expectedVersion: number, input: {
        enabled: boolean;
        intervalMinutes: number;
        name: string;
    }): boolean;
    configureMonitor(id: string, alertUrl: string | null): void;
    dueMonitorIds(now: string): string[];
    getMonitorPolicy(id: string): {
        policy: {
            runnerId: string | null;
            runnerTokenRef: string | null;
            failureThreshold: number;
            cooldownMinutes: number;
            notifyRecovery: boolean;
            maintenanceUntil: string | null;
        };
        failures: number;
        incidentOpen: boolean;
        lastNotifiedAt: string | null;
    };
    saveMonitorPolicy(id: string, policy: MonitorPolicy): void;
    updateMonitorIncident(id: string, failures: number, incidentOpen: boolean, notifiedAt: string | null): void;
    recordMonitorSample(id: string, status: string, totalMs: number, failedRequests: number, failedAssertions: number, reason?: string | null, statusCode?: number | null): void;
    listMonitorSamples(id: string): Array<{
        id: number;
        status: string;
        totalMs: number;
        failedRequests: number;
        failedAssertions: number;
        createdAt: string;
        reason: string | null;
        statusCode: number | null;
    }>;
    claimMonitor(id: string, owner: string, now: string, scheduled: boolean): boolean;
    monitorExecution(id: string): {
        id: string;
        workspaceId: string;
        collectionId: string;
        name: string;
        intervalMinutes: number;
        alertWebhookUrl: string | null;
        notifyEmail: string | null;
    } | undefined;
    finishMonitor(id: string, owner: string, status: string, alertStatus: string | null): void;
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
    }): void;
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
        version: number;
        kind: string;
        displayUrl: string | null;
    }>;
    deleteMonitor(workspaceId: string, id: string): boolean;
    recordRevision(rev: {
        id: string;
        workspaceId: string;
        entityType: string;
        entityId: string;
        version: number;
        snapshotJson: string;
        authorEmail: string;
        createdAt: string;
    }): void;
    listRevisions(entityId: string): Array<{
        id: string;
        version: number;
        authorEmail: string;
        createdAt: string;
        snapshot: unknown;
    }>;
    addComment(c: {
        id: string;
        workspaceId: string;
        requestId: string;
        authorEmail: string;
        body: string;
        createdAt: string;
    }): void;
    listComments(requestId: string): Array<{
        id: string;
        requestId: string;
        authorEmail: string;
        body: string;
        createdAt: string;
    }>;
    deleteComment(workspaceId: string, id: string): boolean;
    createShareLink(link: {
        token: string;
        workspaceId: string;
        collectionId: string;
        createdBy: string;
        createdAt: string;
        config?: Record<string, unknown>;
    }): void;
    findShareLink(token: string): {
        token: string;
        workspaceId: string;
        collectionId: string;
        createdBy: string;
        createdAt: string;
        config?: Record<string, unknown>;
    } | null;
    getDesignRules(workspaceId: string): DesignRules;
    saveDesignRules(workspaceId: string, rules: DesignRules): void;
    recordCatalogImport(collectionId: string, sourceId: string, organisationId: string, version: string, publishedAt: string): void;
    listCatalogUpdates(organisationId: string): {
        updateAvailable: boolean;
        collectionId: string;
        collectionName: string;
        sourceId: string;
        importedVersion: string;
        currentVersion: string;
        currentPublishedAt: string;
        importedPublishedAt: string;
    }[];
    listManagedSecrets(workspaceId: string, userId: string): Array<{
        id: string;
        workspaceId: string;
        ownerId: string;
        name: string;
        ciphertext: string;
        originsJson: string;
        version: number;
        updatedAt: string;
    }>;
    saveManagedSecret(secret: {
        id: string;
        workspaceId: string;
        ownerId: string;
        name: string;
        ciphertext: string;
        origins: string[];
    }): void;
    deleteManagedSecret(id: string, workspaceId: string): boolean;
    saveOrganisationAudit(entry: import('../auth/session.js').AuditLogRecord): void;
    listOrganisationAudit(organisationId: string): import("../auth/session.js").AuditLogRecord[];
    saveCollectionReview(review: CollectionReview): void;
    getCollectionReview(id: string): CollectionReview | null;
    listCollectionReviews(organisationId: string, collectionId: string): CollectionReview[];
    publishCatalogEntry(collectionId: string, organisationId: string, publishedBy: string, metadata?: {
        owner: string;
        lifecycle: string;
        version: string;
        tags: string[];
    }): void;
    listCatalogEntries(organisationId: string): {
        tags: string[];
        collectionId: string;
        organisationId: string;
        name: string;
        description: string;
        requestCount: number;
        publishedBy: string;
        publishedAt: string;
        owner: string;
        lifecycle: "draft" | "active" | "deprecated";
        version: string;
    }[];
    approveSpecBaseline(spec: {
        id: string;
        version: number;
        content: string;
    }, approvedBy: string): {
        id: string;
        specId: string;
        version: number;
        content: string;
        approvedBy: string;
        approvedAt: string;
    };
    getSpecBaseline(specId: string): {
        id: string;
        specId: string;
        version: number;
        content: string;
        approvedBy: string;
        approvedAt: string;
    } | undefined;
    unpublishCatalogEntry(collectionId: string, organisationId: string): boolean;
    listApiSpecs(workspaceId: string): Array<{
        id: string;
        workspaceId: string;
        name: string;
        format: 'yaml' | 'json';
        content: string;
        version: number;
        updatedAt: string;
        updatedBy: string;
    }>;
    getApiSpec(id: string): {
        id: string;
        workspaceId: string;
        name: string;
        format: "json" | "yaml";
        content: string;
        version: number;
        updatedAt: string;
        updatedBy: string;
    } | null;
    upsertApiSpec(spec: {
        id: string;
        workspaceId: string;
        name: string;
        format: 'yaml' | 'json';
        content: string;
        version: number;
        updatedAt: string;
        updatedBy: string;
    }): {
        id: string;
        workspaceId: string;
        name: string;
        format: "yaml" | "json";
        content: string;
        version: number;
        updatedAt: string;
        updatedBy: string;
    };
    deleteApiSpec(id: string): boolean;
    containLegacySamlAuthentication(): string[];
    getOrgSsoScim(organisationId: string): Record<string, unknown> | null;
    findOrgByScimToken(token: string): {
        organisationId: string;
        config: Record<string, unknown>;
    } | null;
    upsertOrgSsoScim(organisationId: string, config: Record<string, unknown>): void;
    listScimGroups(organisationId: string): Array<{
        id: string;
        organisationId: string;
        displayName: string;
        role: string;
        memberUserIds: string[];
        createdAt: string;
    }>;
    upsertScimGroup(group: {
        id: string;
        organisationId: string;
        displayName: string;
        role: string;
        memberUserIds: string[];
        createdAt: string;
    }): {
        id: string;
        organisationId: string;
        displayName: string;
        role: string;
        memberUserIds: string[];
        createdAt: string;
    };
    deleteScimGroup(organisationId: string, id: string): boolean;
    listGitConnections(workspaceId: string): {
        id: string;
        workspaceId: string;
        collectionId: string;
        provider: "github" | "gitlab" | "bitbucket";
        repoUrl: string;
        branch: string;
        filePath: string;
        hasToken: boolean;
        token: string;
        lastSyncedAt: string | null;
        lastCommitSha: string | null;
        lastSyncedContent: string | null;
        createdAt: string;
    }[];
    getGitConnection(id: string): {
        id: string;
        workspaceId: string;
        collectionId: string;
        provider: "github" | "gitlab" | "bitbucket";
        repoUrl: string;
        branch: string;
        filePath: string;
        token: string;
        lastSyncedAt: string | null;
        lastCommitSha: string | null;
        lastSyncedContent: string | null;
        createdAt: string;
    } | null;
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
    }): {
        id: string;
        workspaceId: string;
        collectionId: string;
        provider: "github" | "gitlab" | "bitbucket";
        repoUrl: string;
        branch: string;
        filePath: string;
        token: string;
        lastSyncedAt?: string | null;
        lastCommitSha?: string | null;
        lastSyncedContent?: string | null;
        createdAt: string;
    };
    deleteGitConnection(id: string): boolean;
    listRunnerNodes(workspaceId: string): {
        id: string;
        workspaceId: string;
        name: string;
        region: string;
        endpointUrl: string;
        status: string;
        maxVUs: number;
        lastHeartbeatAt: string;
        capabilities: Record<string, unknown>;
        createdAt: string;
    }[];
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
    }): {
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
    };
    saveDocsDomain(host: string, collectionId: string, token: string): boolean;
    findDocsDomain(host: string): string | undefined;
    deleteRunnerNode(id: string): boolean;
    listClientCertificates(workspaceId: string): {
        id: string;
        workspaceId: string;
        hostPattern: string;
        certPem: string | undefined;
        keyPem: string | undefined;
        caPem: string | undefined;
        pfxBase64: string | undefined;
        passphrase: string | undefined;
        enabled: boolean;
        createdAt: string;
    }[];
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
    }): {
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
    };
    deleteClientCertificate(id: string): boolean;
    getOrgGovernancePolicy(organisationId: string): {
        requireAuth: boolean;
        requireDescriptions: boolean;
        requireHttps: boolean;
        namingConvention: 'any' | 'kebab-case' | 'Title Case';
        minScore: number;
        updatedAt?: string;
    };
    upsertOrgGovernancePolicy(organisationId: string, policy: {
        requireAuth: boolean;
        requireDescriptions: boolean;
        requireHttps: boolean;
        namingConvention: 'any' | 'kebab-case' | 'Title Case';
        minScore: number;
    }): {
        updatedAt: string;
        requireAuth: boolean;
        requireDescriptions: boolean;
        requireHttps: boolean;
        namingConvention: "any" | "kebab-case" | "Title Case";
        minScore: number;
    };
    findUserById(userId: string): {
        id: string;
        email: string;
        displayName: string;
        createdAt: string;
    } | null;
    setActiveSession(userId: string, sessionId: string, deviceLabel?: string): void;
    getActiveSession(userId: string): {
        sessionId: string;
        deviceLabel: string | null;
        updatedAt: string;
    } | null;
    clearActiveSession(userId: string): void;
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
    }): void;
    listPersonalAccessTokens(userId: string, organisationId: string): Array<{
        id: string;
        name: string;
        tokenPrefix: string;
        scopes: string[];
        expiresAt: string | null;
        lastUsedAt: string | null;
        createdAt: string;
        revokedAt: string | null;
    }>;
    findValidPersonalAccessTokenByHash(tokenHash: string, nowIso: string): {
        id: string;
        userId: string;
        organisationId: string;
        scopes: string[];
    } | null;
    touchPersonalAccessToken(id: string, nowIso: string): void;
    revokePersonalAccessToken(id: string, userId: string, nowIso: string): boolean;
}
