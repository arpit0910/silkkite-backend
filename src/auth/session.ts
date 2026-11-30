import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import type { Role } from '../contracts/index.js';
import { DEV_DEFAULT_JWT_SECRET, isProductionEnv } from './security-config.js';

export interface AuthSessionUser {
  userId: string;
  email: string;
  displayName: string;
  organisationId: string;
  role: Role;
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

const ROLE_RANK: Record<Role, number> = {
  VIEWER: 1,
  TESTER: 2,
  EDITOR: 3,
  ADMIN: 4,
  OWNER: 5,
};

export function hasMinimumRole(actual: Role, required: Role): boolean {
  return ROLE_RANK[actual] >= ROLE_RANK[required];
}

export function getJwtSecret(): string {
  const configured = process.env.JWT_SIGNING_SECRET?.trim();
  if (isProductionEnv()) {
    if (!configured || configured.length < 32 || configured === DEV_DEFAULT_JWT_SECRET) {
      throw new Error('JWT_SIGNING_SECRET must be configured with a strong secret in production');
    }
    return configured;
  }
  return configured || DEV_DEFAULT_JWT_SECRET;
}

export function signSessionToken(payload: AuthSessionUser): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const exp = Math.floor(Date.now() / 1000) + 60 * 60 * 8;
  const body = Buffer.from(JSON.stringify({ ...payload, exp })).toString('base64url');
  const sig = createHmac('sha256', getJwtSecret()).update(`${header}.${body}`).digest('base64url');
  return `${header}.${body}.${sig}`;
}

export function verifySessionToken(token: string): AuthSessionUser | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, body, sig] = parts;
  if (!header || !body || !sig) return null;
  const expected = createHmac('sha256', getJwtSecret()).update(`${header}.${body}`).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as AuthSessionUser & {
      exp?: number;
    };
    if (parsed.exp && parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return {
      userId: parsed.userId,
      email: parsed.email,
      displayName: parsed.displayName,
      organisationId: parsed.organisationId,
      role: parsed.role,
    };
  } catch {
    return null;
  }
}

export function newId(prefix: string): string {
  return `${prefix}-${randomUUID().slice(0, 12)}`;
}
