import 'reflect-metadata';
import { createHash } from 'node:crypto';
import { NestFactory } from '@nestjs/core';
import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from './app.module.js';
import { ControlPlaneStore } from './storage/control-plane-store.js';
import { hashPassword } from './auth/password.js';
import { type AuthSessionUser, signSessionToken } from './auth/session.js';
import { safeErrorFrames, safeErrorName } from './common/crash-report.js';
import { ApiExceptionFilter } from './common/api-exception.filter.js';
import type { ArgumentsHost } from '@nestjs/common';

describe('platform administration access and diagnostics', () => {
  let app: INestApplication;
  let store: ControlPlaneStore;
  let base: string;
  let adminToken: string;
  let customerToken: string;
  const password = 'Platform-test-password-123';
  const call = (path: string, token?: string, body?: unknown) => fetch(base + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = async <T>(response: Promise<Response>): Promise<T> => await (await response).json() as T;
  const verify = (id: string) => {
    const digest = createHash('sha256').update(id).digest('hex');
    store.sqlite.createEmailVerification(id, digest, new Date(Date.now() + 60_000).toISOString(), new Date().toISOString());
    store.sqlite.verifyEmail(digest, new Date().toISOString());
  };
  beforeAll(async () => {
    vi.stubEnv('SQLITE_DB_PATH', ':memory:');
    vi.stubEnv('REQUIRE_AUTH', 'true');
    vi.stubEnv('AUTH_MODE', 'dev-oidc');
    vi.stubEnv('PLATFORM_ADMIN_EMAILS', ' Admin@example.com ');
    vi.stubEnv('MASTER_KEY_ENCRYPTION_KEY', 'test-only-mfa-encryption-key');
    app = await NestFactory.create(AppModule, { logger: false });
    app.setGlobalPrefix('api/v1');
    await app.listen(0, '127.0.0.1');
    base = `${await app.getUrl()}/api/v1`;
    store = app.get(ControlPlaneStore);
    for (const id of ['admin', 'customer']) store.sqlite.createUser({ id, email: `${id}@example.com`, displayName: id, passwordHash: hashPassword(password), createdAt: new Date().toISOString() });
    const unverified = await call('/platform-admin/login', undefined, { email: 'admin@example.com', password });
    expect(unverified.status).toBe(401);
    verify('admin'); verify('customer');
    const notSeeded = await call('/platform-admin/login', undefined, { email: 'admin@example.com', password });
    expect(notSeeded.status).toBe(401);
    const publicSession = await data<{ accessToken: string }>(call('/auth/login', undefined, { email: 'admin@example.com', password }));
    expect((await call('/platform-admin/overview', publicSession.accessToken)).status).toBe(403);
    store.sqlite.seedPlatformAdmin({ id: 'admin', email: 'admin@example.com', displayName: 'Admin', passwordHash: hashPassword(password) });
    adminToken = (await data<{ accessToken: string }>(call('/platform-admin/login', undefined, { email: 'admin@example.com', password }))).accessToken;
    expect((await call('/platform-admin/overview', adminToken)).status).toBe(200);
    // Existing enrollment must not lock password-only admins out or require decryption.
    store.sqlite.setMfaPending('admin', 'previous-encrypted-enrollment');
    expect(store.sqlite.confirmMfa('admin', 'previous-encrypted-enrollment', [], 0)).toBe(true);
    adminToken = (await data<{ accessToken: string }>(call('/platform-admin/login', undefined, { email: 'admin@example.com', password }))).accessToken;
    expect((await call('/platform-admin/overview', adminToken)).status).toBe(200);
    expect(store.sqlite.getAdminMfa('admin')?.secret).toBe('previous-encrypted-enrollment');
    expect((await call('/platform-admin/mfa/setup', adminToken, {})).status).toBe(410);
    expect((await call('/platform-admin/mfa/confirm', adminToken, { code: '123456' })).status).toBe(410);
    customerToken = (await data<{ accessToken: string }>(call('/auth/login', undefined, { email: 'customer@example.com', password }))).accessToken;
  });
  afterAll(async () => { await app?.close(); vi.unstubAllEnvs(); });

  it('requires a seeded allowlisted password session, independently of team ownership', async () => {
    for (const path of ['/platform-admin/me', '/platform-admin/users', '/platform-admin/overview', '/platform-admin/crashes']) {
      expect((await call(path)).status).toBe(401);
      expect((await call(path, customerToken)).status).toBe(403);
      expect((await call(path, adminToken)).status).toBe(200);
    }
    expect((await call('/platform-admin/login', undefined, { email: 'customer@example.com', password })).status).toBe(401);
    expect((await call('/auth/register', undefined, { email: 'ADMIN@example.com', password })).status).toBe(403);
    expect((await call('/platform-admin/login', undefined, { email: 'admin@example.com', password: 'incorrect' })).status).toBe(401);
    const customer = (await data<{ user: AuthSessionUser }>(call('/me', customerToken))).user;
    const forgedIdentity = signSessionToken({ ...customer, email: 'admin@example.com', sid: store.sqlite.getActiveSession('customer')!.sessionId });
    expect((await call('/platform-admin/overview', forgedIdentity)).status).toBe(403);
    store.sqlite.createPersonalAccessToken({ id: 'pat-test', userId: 'admin', organisationId: (await data<{ user: AuthSessionUser }>(call('/me', adminToken))).user.organisationId, name: 'Admin PAT', expiresAt: null, tokenPrefix: 'pp_pat_test', tokenHash: createHash('sha256').update('pp_pat_test').digest('hex'), scopes: [], createdAt: new Date().toISOString() });
    expect((await call('/platform-admin/overview', 'pp_pat_test')).status).toBe(403);
  });

  it('lists and searches users without exposing credentials and paginates results', async () => {
    for (let i = 0; i < 55; i++) store.sqlite.createUser({ id: `user-${i}`, email: `person${i}@example.com`, displayName: `Person ${i}`, passwordHash: 'never-expose-this-hash', createdAt: new Date().toISOString() });
    const first = await data<ReturnType<typeof store.sqlite.listPlatformUsers>>(call('/platform-admin/users', adminToken));
    expect(first.items).toHaveLength(50);
    expect(first.total).toBe(57);
    expect(JSON.stringify(first)).not.toMatch(/password|hash|token|session/i);
    expect((await data<ReturnType<typeof store.sqlite.listPlatformUsers>>(call('/platform-admin/users?offset=50', adminToken))).items).toHaveLength(7);
    const found = await data<ReturnType<typeof store.sqlite.listPlatformUsers>>(call('/platform-admin/users?search=customer%40example.com', adminToken));
    expect(found.items).toHaveLength(1);
    expect(found.items[0]!.verifiedAt).toBeTruthy();
    expect((await call('/platform-admin/users?offset=-1', adminToken)).status).toBe(400);
    const overview = await data<ReturnType<typeof store.sqlite.getPlatformOverview>>(call('/platform-admin/overview', adminToken));
    expect(overview.users).toBe(57);
    expect(overview.verifiedUsers).toBe(2);
  });

  it('accepts only limited browser diagnostics, rate limits ingestion and makes reports visible to admins', async () => {
    const report = { errorName: 'TypeError', location: '/home', frames: ['App-abc.js:123:45'] };
    expect((await call('/crash-reports', undefined, { ...report, password: 'secret' })).status).toBe(400);
    expect((await call('/crash-reports', undefined, { ...report, location: '/docs/private-token' })).status).toBe(400);
    for (let i = 0; i < 10; i++) expect((await call('/crash-reports', undefined, report)).status).toBe(201);
    expect((await call('/crash-reports', undefined, report)).status).toBe(429);
    const crashes = await data<ReturnType<typeof store.sqlite.listApplicationCrashes>>(call('/platform-admin/crashes', adminToken));
    expect(crashes.total).toBe(10);
    expect(crashes.items[0]).toMatchObject({ source: 'browser', location: '/home', errorName: 'TypeError', frames: report.frames });
    expect((await data<ReturnType<typeof store.sqlite.getPlatformOverview>>(call('/platform-admin/overview', adminToken))).crashes24h).toBe(10);
  });

  it('captures unexpected backend errors without exposing raw messages or secrets', () => {
    const error = new TypeError('password=secret token=private');
    error.stack = 'TypeError: password=secret\n at handler (/app/src/modules/example.controller.ts:42:9)\n at secret (https://user:pass@example.com/path/token.js?token=secret:8:9)';
    expect(safeErrorName(error)).toBe('TypeError');
    expect(safeErrorFrames(error)).toEqual(['example.controller.ts:42:9']);
    const json = vi.fn(); const status = vi.fn(() => ({ json }));
    new ApiExceptionFilter(store).catch(error, { switchToHttp: () => ({ getResponse: () => ({ status }), getRequest: () => ({ route: { path: '/runs/:id' }, requestId: 'test' }) }) } as unknown as ArgumentsHost);
    expect(status).toHaveBeenCalledWith(500);
    expect(JSON.stringify(json.mock.calls)).not.toContain('secret');
    expect(store.sqlite.listApplicationCrashes(0).items[0]).toMatchObject({ source: 'backend', errorName: 'TypeError', frames: ['example.controller.ts:42:9'], location: '/runs/:id' });
  });

  it('enforces removal from the allowlist and session revocation on subsequent requests', async () => {
    vi.stubEnv('PLATFORM_ADMIN_EMAILS', '');
    expect((await call('/platform-admin/overview', adminToken)).status).toBe(403);
    vi.stubEnv('PLATFORM_ADMIN_EMAILS', 'admin@example.com');
    store.sqlite.clearActiveSession('admin');
    expect((await call('/platform-admin/overview', adminToken)).status).toBe(401);
  });
});
