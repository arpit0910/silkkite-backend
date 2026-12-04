import { type Collection, type RequestDefinition, type Workspace } from '../contracts/index.js';
export interface PgQueryResult<R = Record<string, unknown>> {
    rows: R[];
    rowCount: number | null;
}
export interface PgClientLike {
    query<R = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<PgQueryResult<R>>;
}
export declare const POSTGRES_MIGRATIONS: Array<{
    version: number;
    name: string;
    sql: string;
}>;
/**
 * PostgreSQL runtime storage adapter matching ControlPlaneStore semantics.
 * Accepts any node-postgres (`pg`) Pool or Client implementing PgClientLike.
 */
export declare class PostgresStorage {
    private readonly client;
    constructor(client: PgClientLike);
    migrate(): Promise<number[]>;
    upsertWorkspace(ws: Workspace): Promise<Workspace>;
    listWorkspacesForOrg(organisationId: string): Promise<Workspace[]>;
    saveCollection(organisationId: string, col: Collection, expectedVersion?: number): Promise<Collection>;
    saveRequest(organisationId: string, req: RequestDefinition, expectedVersion?: number): Promise<RequestDefinition>;
    recordAudit(entry: {
        id: string;
        organisationId: string;
        actorId: string;
        action: string;
        resourceType: string;
        resourceId: string;
        metadata: Record<string, unknown>;
    }): Promise<void>;
}
