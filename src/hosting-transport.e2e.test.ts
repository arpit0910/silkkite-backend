import 'reflect-metadata';
import { randomBytes } from 'node:crypto';
import { NestFactory } from '@nestjs/core';
import type { NextFunction, Request, Response } from 'express';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { AppModule } from './app.module.js';
import { browserMethodOverride } from './common/browser-method-override.js';
import { ControlPlaneStore } from './storage/control-plane-store.js';
import { signSessionToken } from './auth/session.js';
import { CollectionSchema, FolderSchema, RequestDefinitionSchema, WorkspaceSchema } from './contracts/index.js';

let api: string, close: () => Promise<void>, store: ControlPlaneStore, sequence = 0;
const tokens: Record<string, string> = {};
const origin = 'https://frontend.example.test';
const call = (actor: string, path: string, init: RequestInit = {}) => fetch(api + path, {
  ...init, signal: AbortSignal.timeout(5000),
  headers: { Origin: origin, ...(actor ? { Authorization: `Bearer ${tokens[actor] ?? actor}` } : {}), ...init.headers },
});
const mutation = (actor: string, method: string, path: string, body?: unknown) => call(actor, path, {
  method: 'POST', headers: { 'X-HTTP-Method-Override': method, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
  ...(body === undefined ? {} : { body: JSON.stringify(body) }),
});
function collection() {
  const value = CollectionSchema.parse({ id: `transport-${++sequence}`, workspaceId: 'transport-ws-a', name: 'Transport fixture' });
  store.sqlite.saveCollection(value); return value;
}
beforeAll(async () => {
  vi.stubEnv('SQLITE_DB_PATH', ':memory:'); vi.stubEnv('NODE_ENV', 'test'); vi.stubEnv('REQUIRE_AUTH', 'true');
  vi.stubEnv('AUTH_MODE', 'dev-oidc'); vi.stubEnv('MONITOR_SCHEDULER_ENABLED', 'false'); vi.stubEnv('BACKUP_ENABLED', 'false');
  vi.stubEnv('JWT_SIGNING_SECRET', randomBytes(48).toString('base64'));
  const app = await NestFactory.create(AppModule, { logger: false });
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (['DELETE', 'PATCH', 'PUT'].includes(req.method)) { res.status(403).type('html').send('Hosting fixture: method blocked'); return; }
    next();
  });
  app.enableCors({ origin }); app.use(browserMethodOverride); app.setGlobalPrefix('api/v1');
  await app.listen(0, '127.0.0.1'); api = `${await app.getUrl()}/api/v1`; close = () => app.close(); store = app.get(ControlPlaneStore);
  for (const [actor, organisation, role] of [['owner', 'a', 'OWNER'], ['admin', 'a', 'ADMIN'], ['editor', 'a', 'EDITOR'], ['tester', 'a', 'TESTER'], ['viewer', 'a', 'VIEWER'], ['other', 'b', 'OWNER']] as const) {
    const user = { userId: `transport-${actor}`, email: `${actor}@transport.example.test`, displayName: actor, organisationId: `transport-${organisation}`, role };
    store.sqlite.createUser({ id: user.userId, email: user.email, displayName: actor, passwordHash: 'unused-synthetic-hash', createdAt: new Date().toISOString() });
    store.ensureOrg({ id: user.organisationId, name: organisation, slug: user.organisationId, createdAt: new Date().toISOString() }, user);
    tokens[actor] = signSessionToken(user);
  }
  for (const id of ['a', 'b']) store.sqlite.upsertWorkspace(WorkspaceSchema.parse({ id: `transport-ws-${id}`, organisationId: `transport-${id}`, projectId: 'transport', name: id }));
});
afterAll(async () => { await close?.(); vi.unstubAllEnvs(); });

it('reproduces a host-blocked DELETE without changing the stored collection', async () => {
  const col = collection(); const response = await call('owner', `/collections/${col.id}`, { method: 'DELETE' });
  expect(response.status).toBe(403); expect(response.headers.has('access-control-allow-origin')).toBe(false);
  expect(store.sqlite.getCollection(col.id)).not.toBeNull();
});
it.each([['owner', 200], ['admin', 200], ['editor', 200], ['tester', 403], ['viewer', 403], ['other', 404], ['', 401]] as const)('preserves collection DELETE authorization through POST: %s', async (actor, status) => {
  const col = collection(); const response = await mutation(actor, 'DELETE', `/collections/${col.id}`);
  expect(response.status).toBe(status); expect(response.headers.get('access-control-allow-origin')).toBe(origin);
  expect(store.sqlite.getCollection(col.id) === null).toBe(status === 200);
});
it('deletes nested resources and keeps the same session/API usable through repeated collection removal', async () => {
  const root = RequestDefinitionSchema.parse({ id: 'transport-root', workspaceId: 'transport-ws-a', name: 'Keep standalone request' }); store.sqlite.saveRequest(root);
  for (let index = 0; index < 4; index++) {
    const col = collection();
    const folder = FolderSchema.parse({ id: `${col.id}-folder`, workspaceId: col.workspaceId, collectionId: col.id, name: 'Nested' }); store.sqlite.saveFolder(folder);
    const request = RequestDefinitionSchema.parse({ id: `${col.id}-request`, workspaceId: col.workspaceId, collectionId: col.id, folderId: folder.id, name: 'Nested request' }); store.sqlite.saveRequest(request);
    expect((await mutation('owner', 'DELETE', `/collections/${col.id}`)).status).toBe(200);
    expect(store.sqlite.getRequest(request.id)).toBeNull(); expect(store.sqlite.getFolder(folder.id)).toBeNull(); expect(store.sqlite.getRequest(root.id)).not.toBeNull();
    for (const path of ['/me', '/workspaces', '/health/ready', '/collections?workspaceId=transport-ws-a']) expect((await call('owner', path)).status).toBe(200);
  }
});
it('preserves PATCH validation and version conflicts, and PUT role checks', async () => {
  const col = collection(); const folder = FolderSchema.parse({ id: `${col.id}-folder`, workspaceId: col.workspaceId, collectionId: col.id, name: 'Original' }); store.sqlite.saveFolder(folder);
  const update = await mutation('editor', 'PATCH', `/folders/${folder.id}`, { name: 'Updated', expectedVersion: folder.version }); expect(update.status).toBe(200);
  expect((await update.json() as { name: string }).name).toBe('Updated');
  expect((await mutation('editor', 'PATCH', `/folders/${folder.id}`, { name: 'Stale', expectedVersion: folder.version })).status).toBe(409);
  const rules = { summarySeverity: 'warning', operationIdSeverity: 'warning', requireAuthentication: true, requireTags: false, requireHttps: true, requiredResponses: ['200'] };
  expect((await mutation('editor', 'PUT', '/workspaces/transport-ws-a/design-rules', rules)).status).toBe(403);
  expect((await mutation('admin', 'PUT', '/workspaces/transport-ws-a/design-rules', rules)).status).toBe(200);
});
it('does not expand personal access token scopes through a POST envelope', async () => {
  const created = await call('owner', '/auth/tokens', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Transport read only', scopes: ['collections:read'], expiresInDays: 1 }) });
  expect(created.ok).toBe(true); const { token } = await created.json() as { token: string };
  const col = collection(); expect((await call(token, '/collections?workspaceId=transport-ws-a')).status).toBe(200);
  expect((await mutation(token, 'DELETE', `/collections/${col.id}`)).status).toBe(403); expect(store.sqlite.getCollection(col.id)).not.toBeNull();
});
it.each(['GET', 'HEAD', 'POST', 'OPTIONS', 'TRACE', 'CONNECT', 'DELETE,PUT'])('rejects unsupported or ambiguous override %s', async method => {
  expect((await mutation('owner', method, '/collections')).status).toBe(400);
});
it('accepts preflight and refuses overrides on non-POST requests or outside the API', async () => {
  const preflight = await call('', '/collections/fixture', { method: 'OPTIONS', headers: { 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'authorization,x-http-method-override' } });
  expect(preflight.status).toBe(204); expect(preflight.headers.get('access-control-allow-headers')).toContain('x-http-method-override');
  expect((await call('owner', '/collections', { headers: { 'X-HTTP-Method-Override': 'DELETE' } })).status).toBe(400);
  const outside = await fetch(api.replace('/api/v1', '') + '/not-an-api-route', { method: 'POST', headers: { 'X-HTTP-Method-Override': 'DELETE' } }); expect(outside.status).toBe(400);
});
