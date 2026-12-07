import type { Role } from '../contracts/index.js';
export interface AuthSessionUser {
    userId: string;
    email: string;
    displayName: string;
    organisationId: string;
    role: Role;
    sid?: string;
    platformMfa?: boolean;
}
export interface OrganisationRecord {
    id: string;
    name: string;
    slug: string;
    createdAt: string;
}
export interface OrganisationMemberRecord {
    id: string;
    organisationId: string;
    userId: string;
    email: string;
    displayName: string;
    role: Role;
    createdAt: string;
}
export interface AuditLogRecord {
    id: string;
    organisationId: string;
    actorId: string;
    action: string;
    resourceType: string;
    resourceId: string;
    metadata: Record<string, unknown>;
    createdAt: string;
}
export interface SyncEventRecord {
    sequence: number;
    organisationId: string;
    workspaceId: string;
    entityType: string;
    entityId: string;
    action: 'create' | 'update' | 'delete';
    revision: number;
    payload: Record<string, unknown>;
    idempotencyKey: string;
    actorId: string;
    createdAt: string;
}
export declare function hasMinimumRole(actual: Role, required: Role): boolean;
export declare function getJwtSecret(): string;
export declare function signSessionToken(payload: AuthSessionUser): string;
export declare function verifySessionToken(token: string): AuthSessionUser | null;
export declare function newId(prefix: string): string;
