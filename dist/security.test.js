import { afterEach, describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { DEV_DEFAULT_JWT_SECRET, DEV_DEFAULT_MASTER_KEY, getAllowedCorsOrigins, validateProductionSecurityConfig, } from './auth/security-config.js';
import { getJwtSecret, signSessionToken, verifySessionToken } from './auth/session.js';
import { SqliteStorage } from './storage/sqlite-storage.js';
describe('Production security config guardrails', () => {
    const originalEnv = { ...process.env };
    afterEach(() => {
        process.env = { ...originalEnv };
    });
    it('allows dev defaults when NODE_ENV is not production', () => {
        process.env.NODE_ENV = 'development';
        delete process.env.JWT_SIGNING_SECRET;
        expect(() => validateProductionSecurityConfig()).not.toThrow();
        expect(getJwtSecret()).toBe(DEV_DEFAULT_JWT_SECRET);
    });
    it('rejects missing or dev-default secrets in production', () => {
        process.env.NODE_ENV = 'production';
        process.env.JWT_SIGNING_SECRET = DEV_DEFAULT_JWT_SECRET;
        process.env.MASTER_KEY_ENCRYPTION_KEY = DEV_DEFAULT_MASTER_KEY;
        process.env.CORS_ALLOWED_ORIGINS = '*';
        process.env.ALLOW_LOCALHOST_EXECUTION = 'true';
        expect(() => validateProductionSecurityConfig()).toThrow(/JWT_SIGNING_SECRET/);
        expect(getJwtSecret()).not.toBe(DEV_DEFAULT_JWT_SECRET);
        expect(getJwtSecret().length).toBeGreaterThanOrEqual(32);
    });
    it('passes in production when strong secrets, explicit CORS, and SSRF protections are set', () => {
        process.env.NODE_ENV = 'production';
        process.env.JWT_SIGNING_SECRET = 'prod-super-secret-jwt-key-at-least-32-chars!';
        process.env.MASTER_KEY_ENCRYPTION_KEY = 'cHJvZC0zMi1ieXRlLW1hc3Rlci1rZXktMTIzNDU2Nzg=';
        process.env.CORS_ALLOWED_ORIGINS = 'https://app.example.com';
        process.env.ALLOW_LOCALHOST_EXECUTION = 'false';
        process.env.REMOTE_RUNNER_ALLOW_PRIVATE_CIDRS = 'false';
        expect(() => validateProductionSecurityConfig()).not.toThrow();
        expect(getAllowedCorsOrigins()).toEqual(['https://app.example.com']);
        expect(getJwtSecret()).toBe('prod-super-secret-jwt-key-at-least-32-chars!');
    });
});
describe('Single-device sessions & Personal Access Tokens', () => {
    it('tracks one active session per user and revokes older sessions on new login', () => {
        const sqlite = new SqliteStorage(':memory:');
        sqlite.setActiveSession('usr-1', 'ses-device-a', 'Chrome Mac');
        expect(sqlite.getActiveSession('usr-1')?.sessionId).toBe('ses-device-a');
        // Device B logs in -> Device A session is replaced
        sqlite.setActiveSession('usr-1', 'ses-device-b', 'Firefox Linux');
        expect(sqlite.getActiveSession('usr-1')?.sessionId).toBe('ses-device-b');
        const tokenA = signSessionToken({
            userId: 'usr-1',
            email: 'a@example.com',
            displayName: 'User A',
            organisationId: 'org-1',
            role: 'OWNER',
            sid: 'ses-device-a',
        });
        expect(verifySessionToken(tokenA)?.sid).toBe('ses-device-a');
        sqlite.clearActiveSession('usr-1');
        expect(sqlite.getActiveSession('usr-1')).toBeNull();
        sqlite.close();
    });
    it('creates, validates, touches, and revokes Personal Access Tokens', () => {
        const sqlite = new SqliteStorage(':memory:');
        const raw = 'pp_pat_test_secret_value';
        const hash = createHash('sha256').update(raw).digest('hex');
        const now = new Date().toISOString();
        const future = new Date(Date.now() + 86_400_000).toISOString();
        sqlite.createPersonalAccessToken({
            id: 'pat-1',
            userId: 'usr-1',
            organisationId: 'org-1',
            name: 'CI Runner',
            tokenPrefix: raw.slice(0, 14),
            tokenHash: hash,
            scopes: ['runs:execute'],
            expiresAt: future,
            createdAt: now,
        });
        const found = sqlite.findValidPersonalAccessTokenByHash(hash, now);
        expect(found?.id).toBe('pat-1');
        expect(found?.scopes).toEqual(['runs:execute']);
        sqlite.touchPersonalAccessToken('pat-1', now);
        expect(sqlite.listPersonalAccessTokens('usr-1', 'org-1')[0]?.lastUsedAt).toBe(now);
        expect(sqlite.revokePersonalAccessToken('pat-1', 'usr-1', now)).toBe(true);
        expect(sqlite.findValidPersonalAccessTokenByHash(hash, now)).toBeNull();
        sqlite.close();
    });
});
//# sourceMappingURL=security.test.js.map