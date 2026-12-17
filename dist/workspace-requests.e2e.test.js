import 'reflect-metadata';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import http from 'node:http';
import { NestFactory } from '@nestjs/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from './app.module.js';
import { ControlPlaneStore } from './storage/control-plane-store.js';
import { SqliteStorage } from './storage/sqlite-storage.js';
import { CollectionSchema, EnvironmentSchema, FolderSchema, RequestDefinitionSchema, SavedExampleSchema, WorkspaceSchema } from './contracts/index.js';
import { signSessionToken } from './auth/session.js';
describe('standalone workspace request lifecycle and access', () => {
    let dir, api, target, store, server;
    let close;
    let root;
    let hits = 0;
    let authorization;
    const original = { ...process.env };
    const tokens = {};
    const call = (user, path, body, method = body === undefined ? 'GET' : 'POST') => fetch(api + path, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokens[user]}` }, body: body === undefined ? undefined : JSON.stringify(body) });
    beforeAll(async () => {
        dir = mkdtempSync(join(tmpdir(), 'silkkite-root-requests-'));
        Object.assign(process.env, { SQLITE_DB_PATH: join(dir, 'db.sqlite'), AUTH_MODE: 'dev-oidc', REQUIRE_AUTH: 'true', ALLOW_LOCALHOST_EXECUTION: 'true', MONITOR_SCHEDULER_ENABLED: 'false', BACKUP_ENABLED: 'false' });
        server = http.createServer((req, res) => { hits++; authorization = req.headers.authorization; res.setHeader('content-type', 'application/json'); res.end('{"healthy":true}'); });
        await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
        target = `http://127.0.0.1:${server.address().port}`;
        const app = await NestFactory.create(AppModule, { logger: false });
        app.setGlobalPrefix('api/v1');
        await app.listen(0, '127.0.0.1');
        api = `${await app.getUrl()}/api/v1`;
        close = () => app.close();
        store = app.get(ControlPlaneStore);
        for (const [user, org, role] of [['owner', 'org-a', 'OWNER'], ['other', 'org-b', 'OWNER'], ['viewer', 'org-a', 'VIEWER'], ['tester', 'org-a', 'TESTER']]) {
            const session = { userId: `usr-${user}`, email: `${user}@requests.test`, displayName: user, organisationId: org, role };
            store.ensureOrg({ id: org, name: org, slug: org, createdAt: new Date().toISOString() }, session);
            tokens[user] = signSessionToken(session);
        }
        for (const key of ['a', 'b']) {
            store.sqlite.upsertWorkspace(WorkspaceSchema.parse({ id: `ws-${key}`, organisationId: `org-${key}`, projectId: `p-${key}`, name: key, defaultAuth: { type: 'bearer', token: `workspace-${key}`, prefix: 'Bearer' } }));
            store.sqlite.saveCollection(CollectionSchema.parse({ id: `col-${key}`, workspaceId: `ws-${key}`, name: key, auth: { type: 'bearer', token: `collection-${key}`, prefix: 'Bearer' } }));
            store.sqlite.saveFolder(FolderSchema.parse({ id: `folder-${key}`, workspaceId: `ws-${key}`, collectionId: `col-${key}`, name: 'Folder' }));
            store.sqlite.saveEnvironment(EnvironmentSchema.parse({ id: `env-${key}`, workspaceId: `ws-${key}`, name: key, variables: [] }));
        }
    });
    afterAll(async () => { await close?.(); if (server)
        await new Promise(resolve => server.close(() => resolve())); if (dir)
        rmSync(dir, { recursive: true, force: true }); process.env = original; });
    it('creates without a collection and includes it in the tree and backup', async () => {
        const response = await call('owner', '/requests', { workspaceId: 'ws-a', name: 'Root request', urlTemplate: target });
        expect(response.status).toBe(201);
        root = await response.json();
        expect(root.collectionId).toBeNull();
        expect(root.folderId).toBeNull();
        expect((await (await call('owner', '/collections?workspaceId=ws-a')).json()).requests.map(r => r.id)).toContain(root.id);
        expect((await (await call('owner', '/workspaces/ws-a/backup')).json()).requests.map(r => r.id)).toContain(root.id);
    });
    it('saves, duplicates and keeps examples with a standalone request', async () => {
        const updated = await call('owner', `/requests/${root.id}/update`, { name: 'Renamed root', expectedVersion: root.version });
        expect(updated.status).toBe(200);
        root = await updated.json();
        const example = await call('owner', '/examples', { workspaceId: 'ws-a', requestId: root.id, name: 'Healthy', statusCode: 200, statusText: 'OK', headers: [], body: '{"healthy":true}' });
        expect(example.status).toBe(201);
        expect((await (await call('owner', `/requests/${root.id}/examples`)).json()).items).toHaveLength(1);
        const copy = await call('owner', '/requests', { ...root, id: undefined, name: 'Copy', version: 1 });
        expect(copy.status).toBe(201);
        expect((await copy.json()).collectionId).toBeNull();
    });
    it('inherits workspace auth and records request history', async () => {
        const result = await (await call('tester', '/runs/execute', { request: root })).json();
        expect(result.statusCode).toBe(200);
        expect(authorization).toBe('Bearer workspace-a');
        expect((await (await call('owner', '/runs/history?workspaceId=ws-a')).json()).items.some(r => r.requestId === root.id)).toBe(true);
    });
    it('runs standalone comparisons across owned environments', async () => {
        const response = await call('tester', '/runs/multi-env', { workspaceId: 'ws-a', request: root, environmentIds: ['env-a'] });
        expect(response.status).toBe(201);
        expect((await response.json()).results[0]?.statusCode).toBe(200);
    });
    it('moves into a folder and back without changing identity, examples or history', async () => {
        const id = root.id;
        const moved = await call('owner', `/requests/${id}/update`, { collectionId: 'col-a', folderId: 'folder-a', expectedVersion: root.version });
        expect(moved.status).toBe(200);
        root = await moved.json();
        await call('tester', '/runs/execute', { request: root });
        expect(authorization).toBe('Bearer collection-a');
        expect((await call('owner', `/requests/${id}/update`, { collectionId: null, expectedVersion: 1 })).status).toBe(409);
        const returned = await call('owner', `/requests/${id}/update`, { collectionId: null, expectedVersion: root.version });
        expect(returned.status).toBe(200);
        root = await returned.json();
        expect(root.id).toBe(id);
        expect(root.collectionId).toBeNull();
        expect(root.folderId).toBeNull();
        expect((await (await call('owner', `/requests/${id}/examples`)).json()).items).toHaveLength(1);
        expect((await (await call('owner', '/runs/history?workspaceId=ws-a')).json()).items.some(r => r.requestId === id)).toBe(true);
        await call('tester', '/runs/execute', { request: root });
        expect(authorization).toBe('Bearer workspace-a');
    });
    it('rejects foreign IDs and mismatched folders before executing or changing data', async () => {
        const before = hits;
        expect((await call('other', '/requests', { workspaceId: 'ws-a', name: 'Foreign' })).status).toBe(404);
        expect((await call('owner', '/requests', { workspaceId: 'ws-a', name: 'Bad', collectionId: 'col-b' })).status).toBe(404);
        expect((await call('owner', '/requests', { workspaceId: 'ws-a', name: 'Bad', folderId: 'folder-a' })).status).toBe(404);
        expect((await call('other', `/requests/${root.id}/update`, { name: 'Stolen' })).status).toBe(404);
        expect((await call('owner', `/requests/${root.id}/update`, { collectionId: 'col-b', expectedVersion: root.version })).status).toBe(404);
        expect((await call('owner', `/requests/${root.id}/update`, { folderId: 'folder-a' })).status).toBe(404);
        expect((await call('other', '/runs/execute', { request: root })).status).toBe(404);
        expect((await call('other', '/runs/execute', { request: { ...root, workspaceId: 'ws-b' } })).status).toBe(404);
        expect(hits).toBe(before);
        expect(store.sqlite.getRequest(root.id)?.name).toBe('Renamed root');
    });
    it("prevents attaching another request's saved example ID to a standalone request", async () => {
        const source = store.sqlite.listExamples(root.id)[0];
        const response = await call('other', '/requests', { workspaceId: 'ws-b', name: 'Other root' });
        const other = await response.json();
        expect((await call('other', '/examples', { id: source.id, workspaceId: 'ws-b', requestId: other.id, name: 'Stolen', statusCode: 200, body: 'Replaced' })).status).toBe(404);
        expect(store.sqlite.getExample(source.id)?.body).toBe('{"healthy":true}');
        expect(store.sqlite.getExample(source.id)?.requestId).toBe(root.id);
    });
    it('keeps viewers read-only and requires a revision when moving', async () => {
        expect((await call('viewer', '/requests', { workspaceId: 'ws-a', name: 'Denied' })).status).toBe(403);
        expect((await call('viewer', `/requests/${root.id}/update`, { collectionId: 'col-a', expectedVersion: root.version })).status).toBe(403);
        expect((await call('owner', `/requests/${root.id}/update`, { collectionId: 'col-a' })).status).toBe(400);
        expect((await call('viewer', '/runs/execute', { request: root })).status).toBe(403);
    });
    it('enforces ownership and target collection checks during offline sync', async () => {
        const operation = (payload) => ({ workspaceId: 'ws-a', operations: [{ operationId: 'op', entityType: 'request', entityId: root.id, action: 'update', baseRevision: root.version, payload, idempotencyKey: 'root-sync', timestamp: new Date().toISOString() }] });
        expect((await call('other', '/sync/push', operation({ name: 'Stolen' }))).status).toBe(404);
        expect((await call('owner', '/sync/push', operation({ collectionId: 'col-b' }))).status).toBe(404);
        expect((await call('owner', '/sync/push', operation({ name: 'Offline root' }))).status).toBe(201);
        expect(store.sqlite.getRequest(root.id)?.name).toBe('Offline root');
    });
    it('collection deletion leaves root requests and their examples intact', async () => {
        expect((await call('owner', '/collections/col-a', undefined, 'DELETE')).status).toBe(200);
        expect(store.sqlite.getRequest(root.id)?.collectionId).toBeNull();
        expect(store.sqlite.listExamples(root.id)).toHaveLength(1);
    });
});
it('upgrades a version-20 request table, preserving examples and restart behavior', () => {
    const dir = mkdtempSync(join(tmpdir(), 'silkkite-root-upgrade-'));
    const path = join(dir, 'db.sqlite');
    let storage;
    try {
        storage = new SqliteStorage(path);
        storage.upsertWorkspace(WorkspaceSchema.parse({ id: 'w', organisationId: 'o', projectId: 'p', name: 'W' }));
        storage.saveCollection(CollectionSchema.parse({ id: 'c', workspaceId: 'w', name: 'C' }));
        storage.saveRequest(RequestDefinitionSchema.parse({ id: 'r', workspaceId: 'w', collectionId: 'c', name: 'Keep me', body: { mode: 'raw', raw: '{"large":9007199254740993}', language: 'json' } }));
        storage.saveExample(SavedExampleSchema.parse({ id: 'e', workspaceId: 'w', requestId: 'r', name: 'Example', statusCode: 200, body: 'Preserved' }));
        storage.close();
        storage = undefined;
        const db = new DatabaseSync(path);
        db.exec(`PRAGMA foreign_keys=OFF; BEGIN; CREATE TABLE requests_legacy (id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, collection_id TEXT NOT NULL, folder_id TEXT, name TEXT NOT NULL, protocol TEXT NOT NULL DEFAULT 'http', method TEXT NOT NULL DEFAULT 'GET', url_template TEXT NOT NULL DEFAULT '', config_json TEXT NOT NULL, sort_order INTEGER NOT NULL DEFAULT 0, version INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, FOREIGN KEY(collection_id) REFERENCES collections(id) ON DELETE CASCADE); INSERT INTO requests_legacy SELECT * FROM requests; DROP TABLE requests; ALTER TABLE requests_legacy RENAME TO requests; DELETE FROM schema_migrations WHERE version=21; COMMIT;`);
        db.close();
        storage = new SqliteStorage(path);
        expect(storage.listExamples('r')[0]?.body).toBe('Preserved');
        expect(storage.getRequest('r')?.collectionId).toBe('c');
        expect(storage.getRequest('r')?.body).toMatchObject({ raw: '{"large":9007199254740993}' });
        storage.saveRequest(RequestDefinitionSchema.parse({ id: 'root', workspaceId: 'w', name: 'Root' }));
        storage.close();
        storage = new SqliteStorage(path);
        expect(storage.getRequest('root')?.collectionId).toBeNull();
        expect(storage.listExamples('r')).toHaveLength(1);
        storage.deleteCollection('c');
        expect(storage.getRequest('r')).toBeNull();
        expect(storage.listExamples('r')).toHaveLength(0);
        expect(storage.getRequest('root')).not.toBeNull();
    }
    finally {
        storage?.close();
        rmSync(dir, { recursive: true, force: true });
    }
});
//# sourceMappingURL=workspace-requests.e2e.test.js.map