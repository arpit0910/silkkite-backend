import 'reflect-metadata';
import { createHash } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { seedPlatformAdmin } from './auth/seed-platform-admin.js';
import { verifyPassword } from './auth/password.js';
import { ControlPlaneStore } from './storage/control-plane-store.js';
import { IdentityController } from './modules/identity.controller.js';
const password = 'Seed-only-password-123';
const request = { headers: {} };
const digest = (value) => createHash('sha256').update(value).digest('hex');
describe('dedicated platform-admin seeder', () => {
    let store;
    beforeEach(() => {
        vi.stubEnv('NODE_ENV', 'production');
        vi.stubEnv('JWT_SIGNING_SECRET', 'admin-seed-test-only-signing-key-over-32-characters');
        vi.stubEnv('PLATFORM_ADMIN_EMAILS', 'admin@silkkite.com');
        vi.stubEnv('PLATFORM_ADMIN_SEED_EMAIL', ' Admin@silkkite.com ');
        vi.stubEnv('PLATFORM_ADMIN_SEED_PASSWORD', password);
        store = new ControlPlaneStore(':memory:');
    });
    afterEach(() => { store.onModuleDestroy(); vi.unstubAllEnvs(); });
    it('provisions a login-ready production admin without signup or email delivery and preserves credentials on reruns', async () => {
        const controller = new IdentityController(store);
        await expect(controller.register(request, { email: 'admin@silkkite.com', password })).rejects.toThrow('reserved');
        expect(store.sqlite.findUserByEmail('admin@silkkite.com')).toBeNull();
        expect(seedPlatformAdmin(store.sqlite)).toEqual({ email: 'admin@silkkite.com', status: 'created' });
        const user = store.sqlite.findUserByEmail('admin@silkkite.com');
        expect(user.passwordHash).not.toContain(password);
        expect(verifyPassword(password, user.passwordHash)).toBe(true);
        expect(store.sqlite.isEmailVerified(user.id)).toBe(true);
        expect(store.sqlite.isPlatformAdminSeeded(user.id)).toBe(true);
        expect(controller.platformAdminLogin(request, { email: user.email, password }).accessToken).toBeTruthy();
        const session = store.sqlite.getActiveSession(user.id);
        vi.stubEnv('PLATFORM_ADMIN_SEED_PASSWORD', 'Changed-seed-setting-456');
        expect(seedPlatformAdmin(store.sqlite).status).toBe('unchanged');
        expect(store.sqlite.findUserByEmail(user.email)?.passwordHash).toBe(user.passwordHash);
        expect(store.sqlite.getActiveSession(user.id)).toEqual(session);
        expect(controller.platformAdminLogin(request, { email: user.email, password }).accessToken).toBeTruthy();
    });
    it('explicitly provisions a matching existing account and revokes its old credentials without replacing its identity', () => {
        const now = new Date().toISOString(), expiry = new Date(Date.now() + 60_000).toISOString();
        store.sqlite.createUser({ id: 'existing', email: 'admin@silkkite.com', displayName: 'Existing', passwordHash: 'old-hash', createdAt: now });
        store.sqlite.setActiveSession('existing', 'old-session');
        store.sqlite.createPasswordReset({ id: 'old-reset', userId: 'existing', email: 'admin@silkkite.com', tokenHash: digest('old-reset'), expiresAt: expiry, createdAt: now });
        store.sqlite.createEmailVerification('existing', digest('old-verify'), expiry, now);
        store.sqlite.createPersonalAccessToken({ id: 'old-pat', userId: 'existing', organisationId: 'org-default', name: 'old', tokenPrefix: 'pp_pat_old', tokenHash: digest('pp_pat_old'), scopes: [], expiresAt: null, createdAt: now });
        expect(seedPlatformAdmin(store.sqlite).status).toBe('provisioned');
        expect(store.sqlite.findUserByEmail('admin@silkkite.com')?.id).toBe('existing');
        expect(store.sqlite.getActiveSession('existing')).toBeNull();
        expect(store.sqlite.findValidPasswordResetByTokenHash(digest('old-reset'), now)).toBeNull();
        expect(store.sqlite.verifyEmail(digest('old-verify'), now)).toBeNull();
        expect(store.sqlite.findValidPersonalAccessTokenByHash(digest('pp_pat_old'), now)).toBeNull();
    });
    it('requires a valid password and an explicitly allowlisted email before creating an account', () => {
        vi.stubEnv('PLATFORM_ADMIN_SEED_PASSWORD', 'weak');
        expect(() => seedPlatformAdmin(store.sqlite)).toThrow();
        expect(store.sqlite.findUserByEmail('admin@silkkite.com')).toBeNull();
        vi.stubEnv('PLATFORM_ADMIN_SEED_PASSWORD', password);
        vi.stubEnv('PLATFORM_ADMIN_EMAILS', '');
        expect(() => seedPlatformAdmin(store.sqlite)).toThrow('PLATFORM_ADMIN_EMAILS');
        expect(store.sqlite.findUserByEmail('admin@silkkite.com')).toBeNull();
    });
});
//# sourceMappingURL=admin-seed.test.js.map