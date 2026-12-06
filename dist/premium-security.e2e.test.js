import 'reflect-metadata';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import http from 'node:http';
import { NestFactory } from '@nestjs/core';
import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import { prepareAndExecuteHttpRequest } from './engines/request-engine/index.js';
import { AppModule } from './app.module.js';
import { ControlPlaneStore } from './storage/control-plane-store.js';
import { signSessionToken } from './auth/session.js';
import { CollectionSchema, EnvironmentSchema, RequestDefinitionSchema, WorkspaceSchema } from './contracts/index.js';
describe('Premium feature security and data integrity (real HTTP)', () => {
    let api;
    let target;
    let close;
    let server;
    let store;
    let dir;
    let hits = 0;
    const paths = [];
    let lastAuth;
    const tokens = {};
    const originalEnv = { ...process.env };
    const request = (user, path, body, method = body === undefined ? 'GET' : 'POST') => fetch(`${api}${path}`, {
        method, headers: { 'Content-Type': 'application/json', ...(tokens[user] ? { Authorization: `Bearer ${tokens[user]}` } : {}) },
        body: body === undefined ? undefined : JSON.stringify(body),
    });
    beforeAll(async () => {
        dir = mkdtempSync(join(tmpdir(), 'silkkite-security-'));
        process.env.SQLITE_DB_PATH = join(dir, 'db.sqlite');
        process.env.AUTH_MODE = 'dev-oidc';
        process.env.REQUIRE_AUTH = 'true';
        process.env.ALLOW_LOCALHOST_EXECUTION = 'true';
        server = http.createServer((req, res) => { paths.push(req.url ?? ''); if (req.url === '/redirect-private') {
            res.writeHead(302, { location: `${target}/private` });
            res.end();
            return;
        } hits++; lastAuth = req.headers.authorization; res.setHeader('content-type', 'application/json'); res.end('{"ok":true}'); });
        await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
        target = `http://127.0.0.1:${server.address().port}`;
        const app = await NestFactory.create(AppModule, { logger: false });
        app.setGlobalPrefix('api/v1');
        await app.listen(0, '127.0.0.1');
        close = () => app.close();
        api = `${await app.getUrl()}/api/v1`;
        store = app.get(ControlPlaneStore);
        for (const [user, org, role] of [['a', 'org-a', 'OWNER'], ['b', 'org-b', 'OWNER'], ['viewer', 'org-a', 'VIEWER']]) {
            const session = { userId: `usr-${user}`, email: `${user}@security.test`, displayName: user, organisationId: org, role };
            store.ensureOrg({ id: org, name: org, slug: org, createdAt: new Date().toISOString() }, session);
            tokens[user] = signSessionToken(session);
        }
        for (const user of ['a', 'b']) {
            store.sqlite.upsertWorkspace(WorkspaceSchema.parse({ id: `ws-${user}`, organisationId: `org-${user}`, projectId: `project-${user}`, name: user }));
            store.sqlite.saveCollection(CollectionSchema.parse({ id: `col-${user}`, workspaceId: `ws-${user}`, name: user, auth: { type: 'bearer', token: `private-${user}`, prefix: 'Bearer' } }));
            store.sqlite.saveEnvironment(EnvironmentSchema.parse({ id: `env-${user}`, workspaceId: `ws-${user}`, name: user, variables: [{ id: 'host', key: 'host', value: target, enabled: true, isSecret: false }] }));
            store.sqlite.saveRequest(RequestDefinitionSchema.parse({ id: `req-${user}`, collectionId: `col-${user}`, workspaceId: `ws-${user}`, name: user, urlTemplate: target }));
        }
    });
    afterAll(async () => { await close?.(); if (server)
        await new Promise((resolve) => server.close(() => resolve())); if (dir)
        rmSync(dir, { recursive: true, force: true }); process.env = originalEnv; });
    it('denies anonymous, read-only and cross-tenant access to dashboard and execution data', async () => {
        for (const path of ['/runs/history?workspaceId=ws-a', '/monitors?workspaceId=ws-a']) {
            expect((await request('', path)).status).toBe(401);
            expect((await request('b', path)).status).toBe(404);
            expect((await request('viewer', path)).status).toBe(200);
        }
        expect((await request('viewer', '/runs/multi-env', { workspaceId: 'ws-a', request: store.sqlite.getRequest('req-a'), environmentIds: ['env-a'] })).status).toBe(403);
    });
    it.each(['/runs/multi-env', '/runs/execute'])('rejects foreign collection credentials before dispatch at %s', async (path) => {
        const start = hits;
        const foreign = { ...store.sqlite.getRequest('req-a'), collectionId: 'col-b' };
        const response = await request('a', path, path.endsWith('multi-env') ? { workspaceId: 'ws-a', request: foreign, environmentIds: ['env-a'] } : { request: foreign });
        expect(response.status).toBe(404);
        expect(hits).toBe(start);
        expect(lastAuth).not.toBe('Bearer private-b');
    });
    it('rejects mismatched workspace and unknown environments without partially running a comparison', async () => {
        const start = hits;
        const payload = { workspaceId: 'ws-a', request: { ...store.sqlite.getRequest('req-a'), workspaceId: 'ws-b' }, environmentIds: ['env-a'] };
        expect((await request('a', '/runs/multi-env', payload)).status).toBe(400);
        expect((await request('a', '/runs/multi-env', { ...payload, request: store.sqlite.getRequest('req-a'), environmentIds: ['env-a', 'env-b'] })).status).toBe(404);
        expect(hits).toBe(start);
    });
    it('prevents cross-tenant environment overwrites and rejects stale variable edits', async () => {
        const victim = store.sqlite.listEnvironments('ws-b')[0];
        expect((await request('a', '/environments', { ...victim, workspaceId: 'ws-a', name: 'overwritten' })).status).toBe(404);
        expect(store.sqlite.listEnvironments('ws-b')[0]?.name).toBe('b');
        const own = store.sqlite.listEnvironments('ws-a')[0];
        expect((await request('a', '/environments', { ...own, name: 'newer', expectedVersion: own.version })).status).toBe(201);
        expect((await request('a', '/environments', { ...own, name: 'stale', expectedVersion: own.version })).status).toBe(409);
        expect(store.sqlite.listEnvironments('ws-a')[0]?.name).toBe('newer');
    });
    it('preserves request ownership and rejects conflicting visual-test saves', async () => {
        const original = store.sqlite.getRequest('req-a');
        expect((await request('a', '/requests/req-a', { collectionId: 'col-b' }, 'PATCH')).status).toBe(404);
        expect((await request('a', '/requests/req-a', { workspaceId: 'ws-b' }, 'PATCH')).status).toBe(400);
        expect((await request('a', '/requests/req-a', { name: 'saved', expectedVersion: original.version }, 'PATCH')).status).toBe(200);
        expect((await request('a', '/requests/req-a', { name: 'lost update', expectedVersion: original.version }, 'PATCH')).status).toBe(409);
        expect(store.sqlite.getRequest('req-a')?.name).toBe('saved');
    });
    it('rejects monitor bindings to foreign collections and runs valid comparisons', async () => {
        expect((await request('a', '/monitors', { workspaceId: 'ws-a', collectionId: 'col-b', name: 'foreign' })).status).toBe(404);
        const response = await request('a', '/runs/multi-env', { workspaceId: 'ws-a', request: store.sqlite.getRequest('req-a'), environmentIds: ['env-a'] });
        expect(response.status).toBe(201);
        const body = await response.json();
        expect(body.results).toHaveLength(1);
        expect(body.results[0]).toMatchObject({ environmentId: 'env-a', statusCode: 200, truncated: false });
        expect(lastAuth).toBe('Bearer private-a');
    });
    it('validates script-subrequest redirects instead of bypassing the host policy', async () => {
        paths.length = 0;
        const definition = RequestDefinitionSchema.parse({ id: 'script-ssrf', workspaceId: 'ws-a', collectionId: 'col-a', name: 'Script policy', urlTemplate: target,
            scripts: { preRequest: { approved: true, code: `pm.sendRequest("${target}/redirect-private");` }, postResponse: { code: '', approved: true } },
        });
        await prepareAndExecuteHttpRequest({ runId: 'script-policy', request: definition, executionMode: 'backend-runner', allowUrlHost: (url) => { if (url.pathname === '/private')
                throw new Error('Private target denied'); } });
        expect(paths.includes('/redirect-private')).toBe(true);
        expect(paths.includes('/private')).toBe(false);
    });
    it('rejects create-with-existing-ID attempts without changing victim records', async () => {
        expect((await request('a', '/collections', { id: 'col-b', workspaceId: 'ws-a', name: 'overwritten' })).status).toBe(404);
        expect((await request('a', '/requests', { id: 'req-b', workspaceId: 'ws-a', collectionId: 'col-a', name: 'overwritten' })).status).toBe(404);
        expect(store.sqlite.getCollection('col-b')?.name).toBe('b');
        expect(store.sqlite.getRequest('req-b')?.name).toBe('b');
    });
    it('scopes access-control tests to authorised users, saved requests and owned environments', async () => {
        const path = '/collections/col-a/security/access-control';
        const payload = { requestId: 'req-a', authorized: true, identities: [
                { name: 'Owner', token: 'owner-secret', expected: 'allow' },
                { name: 'Guest', token: '', expected: 'deny' },
            ] };
        const start = hits;
        expect((await request('', path, payload)).status).toBe(401);
        expect((await request('viewer', path, payload)).status).toBe(403);
        expect((await request('b', path, payload)).status).toBe(404);
        expect((await request('a', path, { ...payload, requestId: 'req-b' })).status).toBe(404);
        expect((await request('a', path, { ...payload, environmentId: 'env-b' })).status).toBe(404);
        expect((await request('a', path, { ...payload, authorized: false })).status).toBe(400);
        const saved = store.sqlite.getRequest('req-a');
        store.sqlite.saveRequest({ ...saved, method: 'POST' }, saved.version);
        expect((await request('a', path, payload)).status).toBe(400);
        const updated = store.sqlite.getRequest('req-a');
        store.sqlite.saveRequest({ ...updated, method: 'GET' }, updated.version);
        expect(hits).toBe(start);
        const response = await request('a', path, payload);
        expect(response.status).toBe(201);
        const report = await response.json();
        expect(report.results).toMatchObject([{ outcome: 'passed', statusCode: 200 }, { outcome: 'failed', statusCode: 200 }]);
        expect(hits).toBe(start + 2);
        expect(JSON.stringify(report)).not.toContain('owner-secret');
        expect(lastAuth).toBeUndefined();
    });
});
//# sourceMappingURL=premium-security.e2e.test.js.map