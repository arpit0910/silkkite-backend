import 'reflect-metadata';
import { runCollection as runFunctionalCollection } from './engines/collection-runner/index.js';
import { runCli } from './cli-run.js';
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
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
    const authHeaders = [];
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
        server = http.createServer((req, res) => { paths.push(req.url ?? ''); authHeaders.push(req.headers.authorization); if (req.url === '/redirect-private') {
            res.writeHead(302, { location: `${target}/private` });
            res.end();
            return;
        } hits++; lastAuth = req.headers.authorization; if (req.url === '/lifecycle-failure') {
            res.writeHead(500);
            res.end();
            return;
        } res.setHeader('content-type', 'application/json'); res.end('{"ok":true}'); });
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
    it('protects spec review and catalog lifecycle with tenant and role checks', async () => {
        const content = JSON.stringify({ openapi: '3.1.0', info: { title: 'Review', version: '1.0.0' }, paths: { '/health': { get: { responses: { '200': { description: 'OK' } } } } } });
        const created = await request('a', '/specs', { workspaceId: 'ws-a', name: 'Review fixture', content });
        expect(created.status).toBe(201);
        const saved = await created.json();
        expect((await request('b', `/specs/${saved.id}/review`, { content })).status).toBe(404);
        expect((await request('viewer', `/specs/${saved.id}/review`, { content })).status).toBe(201);
        expect((await request('viewer', `/specs/${saved.id}`, { content }, 'PATCH')).status).toBe(403);
        expect((await request('a', `/specs/${saved.id}`, { content, expectedVersion: 1 }, 'PATCH')).status).toBe(200);
        expect((await request('a', `/specs/${saved.id}`, { content, expectedVersion: 1 }, 'PATCH')).status).toBe(409);
        expect((await request('a', '/collections/col-a/publish-catalog', {})).status).toBe(201);
        expect((await request('b', '/catalog/col-a')).status).toBe(404);
        expect((await request('viewer', '/catalog/col-a')).status).toBe(200);
        expect((await request('viewer', '/catalog/col-a', undefined, 'DELETE')).status).toBe(403);
        expect((await request('b', '/catalog/col-a', undefined, 'DELETE')).status).toBe(404);
        expect((await request('a', '/catalog/col-a', undefined, 'DELETE')).status).toBe(200);
    });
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
    it('configures imported variables atomically and rejects unknown names or foreign targets', async () => {
        const content = JSON.stringify({ info: { name: 'Guided import', schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json' }, auth: { type: 'bearer', bearer: [{ key: 'token', value: '{{ownerToken}}', type: 'string' }] }, item: [{ name: 'Orders', request: { method: 'GET', url: '{{baseUrl}}/orders' } }] });
        const body = { workspaceId: 'ws-a', format: 'postman-v2.1', content, setupVariables: [{ key: 'baseUrl', value: target, isSecret: false }, { key: 'ownerToken', value: 'import-secret', isSecret: true }] };
        const before = store.sqlite.listCollections('ws-a').length;
        expect((await request('a', '/imports/commit', { ...body, setupVariables: [{ key: 'unreferenced', value: 'bad', isSecret: false }] })).status).toBe(400);
        expect(store.sqlite.listCollections('ws-a')).toHaveLength(before);
        expect((await request('b', '/imports/commit', body)).status).toBe(404);
        expect((await request('viewer', '/imports/commit', body)).status).toBe(403);
        expect((await request('a', '/imports/commit', { ...body, collectionId: 'col-b', setupVariables: [] })).status).toBe(404);
        const response = await request('a', '/imports/commit', body);
        expect(response.status).toBe(201);
        const result = await response.json();
        const imported = store.sqlite.getCollection(result.collectionId);
        expect(imported.variables.find((v) => v.key === 'baseUrl')?.value).toBe(target);
        expect(imported.variables.find((v) => v.key === 'ownerToken')).toMatchObject({ value: 'import-secret', isSecret: true });
    });
    it('resolves access-profile variables on the server and rejects missing or foreign environment values before dispatch', async () => {
        const body = { requestId: 'req-a', environmentId: 'env-a', authorized: true, identities: [{ name: 'Owner', tokenVariable: 'missing', expected: 'allow' }, { name: 'Guest', expected: 'deny' }] };
        const before = hits;
        expect((await request('a', '/collections/col-a/security/access-control', body)).status).toBe(400);
        expect((await request('a', '/collections/col-a/security/access-control', { ...body, environmentId: 'env-b' })).status).toBe(404);
        expect(hits).toBe(before);
        const environment = store.sqlite.getEnvironment('env-a');
        store.sqlite.saveEnvironment({ ...environment, variables: [...environment.variables, { id: 'profile-token', key: 'ownerToken', value: 'profile-secret', enabled: true, isSecret: true }] });
        const authStart = authHeaders.length;
        const response = await request('a', '/collections/col-a/security/access-control', { ...body, identities: [{ name: 'Owner', tokenVariable: 'ownerToken', expected: 'allow' }, { name: 'Guest', expected: 'deny' }] });
        expect(response.status).toBe(201);
        expect(authHeaders.slice(authStart)).toEqual(['Bearer profile-secret', undefined]);
        expect(await response.text()).not.toContain('profile-secret');
    });
    it('runs cleanup after failure, carries setup variables within each iteration, and stops traffic on cancellation', async () => {
        const make = (id, path, script = '') => RequestDefinitionSchema.parse({ id, workspaceId: 'ws-a', collectionId: 'col-a', name: id, urlTemplate: `${target}${path}`, auth: { type: 'none' }, scripts: { postResponse: { code: script, approved: true } } });
        const setup = make('setup', '/setup', 'pm.environment.set("fixture", "created-id");');
        const test = make('test', '/test/{{fixture}}', 'pm.test("Regression remains visible", () => { pm.expect(false).to.be.true; });');
        const cleanup = make('cleanup', '/cleanup/{{fixture}}');
        const before = paths.length;
        const result = await runFunctionalCollection({ runId: 'lifecycle', requests: [test], setupRequest: setup, cleanupRequest: cleanup, stopOnError: true });
        expect(result.status).toBe('failed');
        expect(paths.slice(before)).toEqual(['/setup', '/test/created-id', '/cleanup/created-id']);
        expect(result.items.map((item) => item.requestName)).toEqual(['[setup] setup', 'test', '[cleanup] cleanup']);
        const failedSetup = await runFunctionalCollection({ runId: 'setup-failed', requests: [test], setupRequest: make('setup-fails', '/lifecycle-failure'), cleanupRequest: make('cleanup-fixed', '/cleanup/no-fixture'), stopOnError: true });
        expect(failedSetup.status).toBe('failed');
        expect(failedSetup.failedRequests).toBe(1);
        expect(failedSetup.items.map((item) => item.requestId)).toEqual(['setup-fails', 'cleanup-fixed']);
        const seed = [{ id: 'fixture', key: 'fixture', value: 'original', enabled: true, isSecret: false }];
        const two = await runFunctionalCollection({ runId: 'isolated', requests: [make('use', '/use/{{fixture}}')], setupRequest: setup, cleanupRequest: cleanup, iterations: [{}, {}], scopes: { environment: seed } });
        expect(two.totalIterations).toBe(2);
        expect(seed[0]?.value).toBe('original');
        const controller = new AbortController();
        const cancelledBefore = paths.length;
        await runFunctionalCollection({ runId: 'cancelled', requests: [test], cleanupRequest: cleanup, signal: controller.signal, allowUrlHost: () => { controller.abort(); } });
        expect(paths.slice(cancelledBefore)).not.toContain('/cleanup/created-id');
        const foreign = await request('a', '/collections/col-a/run', { setupRequestId: 'req-b' });
        expect(foreign.status).toBe(404);
        expect((await request('a', '/collections/col-a/run', { requestIds: [] })).status).toBe(400);
    });
    it('runs exported collections through CLI with collection variables and inherited auth', async () => {
        const collection = CollectionSchema.parse({ id: 'cli-col', workspaceId: 'ws-a', name: 'CI collection', variables: [{ id: 'host', key: 'host', value: target, enabled: true, isSecret: false }, { id: 'token', key: 'token', value: 'ci-token', enabled: true, isSecret: true }], auth: { type: 'bearer', token: '{{token}}' } });
        const file = join(dir, 'cli-collection.json');
        const req = RequestDefinitionSchema.parse({ id: 'cli-req', workspaceId: 'ws-a', collectionId: 'cli-col', name: 'CI request', urlTemplate: '{{host}}/ci', scripts: { postResponse: { approved: true, code: 'pm.test("Status", () => pm.response.to.have.status(200));' } } });
        writeFileSync(file, JSON.stringify({ collection, requests: [req] }));
        const output = join(dir, 'cli-results.json');
        expect(await runCli(['node', 'postpecker', 'run', file, '--out-json', output])).toBe(0);
        expect(lastAuth).toBe('Bearer ci-token');
        expect(readFileSync(output, 'utf8')).not.toContain('ci-token');
    });
    it('previews OpenAPI request changes with test coverage and preserves authentication and scripts when applying', async () => {
        const spec = { openapi: '3.0.3', info: { title: 'Impact', version: '1' }, servers: [{ url: target }], paths: { '/impact': { get: { summary: 'Before', responses: { '200': { description: 'OK' } } } } } };
        const imported = await request('a', '/imports/commit', { workspaceId: 'ws-a', format: 'openapi-3', content: JSON.stringify(spec) });
        expect(imported.status).toBe(201);
        const { collectionId } = await imported.json();
        const saved = store.sqlite.listRequests(collectionId)[0];
        store.sqlite.saveRequest({ ...saved, auth: { type: 'bearer', token: 'keep-auth', prefix: 'Bearer' }, scripts: { ...saved.scripts, postResponse: { code: 'pm.test("preserved", () => pm.expect(true).to.be.true);', approved: false } } });
        const unchanged = await request('a', `/collections/${collectionId}/refresh`, { content: JSON.stringify(spec), apply: false });
        expect((await unchanged.json()).updated).toEqual([]);
        spec.paths['/impact'].get.summary = 'After';
        const body = { content: JSON.stringify(spec), apply: false };
        const preview = await request('a', `/collections/${collectionId}/refresh`, body);
        const data = await preview.json();
        expect(data.updated[0]).toMatchObject({ id: saved.id, hasPostResponseScript: true });
        expect(data.updated[0]?.changes).toContain('name');
        expect((await request('a', `/collections/${collectionId}/refresh`, { ...body, apply: true })).status).toBe(201);
        expect(store.sqlite.getRequest(saved.id)?.auth).toMatchObject({ type: 'bearer', token: 'keep-auth' });
        expect(store.sqlite.getRequest(saved.id)?.scripts.postResponse).toMatchObject({ approved: false });
    });
});
//# sourceMappingURL=premium-security.e2e.test.js.map