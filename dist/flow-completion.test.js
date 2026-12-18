import 'reflect-metadata';
import { EventEmitter } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ControlPlaneStore } from './storage/control-plane-store.js';
import { SqliteStorage } from './storage/sqlite-storage.js';
import { WorkspaceController } from './modules/workspace.controller.js';
import { ExecutionAndSyncController } from './modules/execution-sync.controller.js';
import { MonitorService } from './services/monitor.service.js';
import { CollectionSchema, RequestDefinitionSchema, WorkspaceSchema } from './contracts/index.js';
import { allocateLoadWorkers, aggregateLoadResults, validateWorkerResult } from './engines/collection-runner/distributed.js';
import * as runs from './engines/collection-runner/index.js';
const stores = [];
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); for (const store of stores.splice(0))
    store.onModuleDestroy(); });
function fixture() {
    const store = new ControlPlaneStore(':memory:');
    stores.push(store);
    const requests = ['a', 'b'].map(id => ({ authUser: { userId: id, email: `${id}@example.com`, organisationId: `org-${id}`, role: 'OWNER', displayName: id }, headers: {} }));
    for (const [index, id] of ['a', 'b'].entries()) {
        store.ensureOrg({ id: `org-${id}`, name: id, slug: id, createdAt: new Date().toISOString() }, requests[index].authUser);
        store.sqlite.upsertWorkspace(WorkspaceSchema.parse({ id: `ws-${id}`, organisationId: `org-${id}`, projectId: id, name: id }));
        store.sqlite.saveCollection(CollectionSchema.parse({ id: `col-${id}`, workspaceId: `ws-${id}`, name: id }));
    }
    return { store, a: requests[0], b: requests[1], workspace: new WorkspaceController(store), execution: new ExecutionAndSyncController(store, new MonitorService(store)) };
}
const sample = (virtualUsers, values) => ({ runId: 'test', virtualUsers, profile: 'steady', totalRequests: values.length, passedRequests: values.length, failedRequests: 0, rateLimitedCount: 0, statusBreakdown: { '200': values.length }, durationMs: 20, rps: 100, latencyMs: { min: 1, max: 1, avg: 1, p50: 1, p95: 1, p99: 1 }, latencySamplesMs: values, slaPassed: true, slaFailures: [] });
it('limits overlapping load jobs by organisation and releases capacity after completion and failure', async () => {
    const { execution, a } = fixture();
    let finish;
    const run = vi.spyOn(runs, 'runLoadTest').mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const response = () => Object.assign(new EventEmitter(), { writableEnded: true });
    const first = execution.loadTestCollection(a, 'col-a', { virtualUsers: 1, iterationsPerVu: 1 }, response());
    await expect(execution.loadTestCollection(a, 'col-a', {}, response())).rejects.toMatchObject({ status: 429 });
    finish(sample(1, [1]));
    await first;
    run.mockRejectedValueOnce(new Error('fixture failure'));
    await expect(execution.loadTestCollection(a, 'col-a', {}, response())).rejects.toThrow('fixture failure');
    run.mockResolvedValueOnce(sample(1, [1]));
    await expect(execution.loadTestCollection(a, 'col-a', {}, response())).resolves.toMatchObject({ totalRequests: 1 });
});
describe('completed flows', () => {
    it('rejects foreign runner heartbeat/delete and capture stop without modifying the resource', async () => {
        const { execution, a, b, store } = fixture();
        const runner = execution.registerRunner(a, { workspaceId: 'ws-a', name: 'A' });
        expect(() => execution.heartbeatRunner(b, runner.id, 'ws-a')).toThrow();
        expect(() => execution.deleteRunner(b, runner.id, 'ws-b')).toThrow();
        expect(store.sqlite.listRunnerNodes('ws-a')).toHaveLength(1);
        const capture = await execution.startCaptureSession(a, { workspaceId: 'ws-a' });
        try {
            await expect(execution.stopCaptureSession(b, capture.id)).rejects.toThrow();
        }
        finally {
            expect((await execution.stopCaptureSession(a, capture.id)).running).toBe(false);
        }
        expect(() => execution.registerTunnel(a, { workspaceId: 'ws-a' })).toThrow(/pair/i);
    });
    it('persists domain mappings through restart and prevents collection/domain/share takeover', () => {
        const { execution, a, b } = fixture();
        const share = execution.createShareLink(a, 'col-a', {}), foreign = execution.createShareLink(b, 'col-b', {});
        expect(() => execution.registerDocsDomain(a, 'col-a', { customDomain: 'docs.example.com', token: foreign.token })).toThrow();
        expect(() => execution.createShareLink(b, 'col-b', { token: share.token })).toThrow();
        expect(() => execution.createShareLink(a, 'col-a', { hubCollectionIds: ['col-b'] })).toThrow();
        execution.registerDocsDomain(a, 'col-a', { customDomain: 'docs.example.com', token: share.token });
        expect(() => execution.registerDocsDomain(b, 'col-b', { customDomain: 'docs.example.com', token: foreign.token })).toThrow();
        expect(execution.resolveSharedByDomain('docs.example.com').collection?.id).toBe('col-a');
        const dir = mkdtempSync(join(tmpdir(), 'domain-restart-'));
        try {
            const db = new SqliteStorage(join(dir, 'db'));
            db.saveDocsDomain('docs.example.com', 'col-a', share.token);
            db.close();
            const reopened = new SqliteStorage(join(dir, 'db'));
            expect(reopened.findDocsDomain('docs.example.com')).toBe(share.token);
            reopened.close();
        }
        finally {
            rmSync(dir, { recursive: true, force: true });
        }
    });
    it('pushes real Bitbucket multipart commits and merges remote folders repeatedly without foreign-ID collisions', async () => {
        const { workspace, store, a, b } = fixture();
        const connect = (req, id) => workspace.connectGitSync(req, { workspaceId: `ws-${id}`, collectionId: `col-${id}`, provider: 'bitbucket', repoUrl: 'https://bitbucket.org/team/repo', branch: 'feature/api', filePath: 'collection.json', token: 'private-test-token' });
        const one = connect(a, 'a'), two = connect(b, 'b');
        const remote = { info: { name: 'Remote', _postman_id: 'shared-remote-id' }, item: [{ name: 'Folder', item: [{ name: 'Get item', request: { method: 'GET', url: 'https://example.com/items' } }] }] };
        const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 201, headers: { 'content-type': 'application/json' } }));
        expect(await workspace.pushGitSync(a, one.id, {})).toMatchObject({ remoteStatus: 'pushed-to-bitbucket' });
        const init = fetch.mock.calls[0][1];
        expect(init.body).toBeInstanceOf(FormData);
        const form = init.body;
        expect(form.get('branch')).toBe('feature/api');
        expect(await form.get('/collection.json').text()).toContain('postman');
        fetch.mockImplementation(async () => new Response(JSON.stringify(remote)));
        await workspace.pullGitSync(a, one.id);
        await workspace.pullGitSync(a, one.id);
        await workspace.pullGitSync(b, two.id);
        expect(store.sqlite.listRequests('col-a')).toHaveLength(1);
        expect(store.sqlite.listFolders('col-a')).toHaveLength(1);
        expect(store.sqlite.listRequests('col-b')).toHaveLength(1);
        expect(store.sqlite.listRequests('col-a')[0].id).not.toBe(store.sqlite.listRequests('col-b')[0].id);
        expect(fetch.mock.calls.at(-1)[0]).toContain('/src/feature%2Fapi/collection.json');
        const before = store.sqlite.getGitConnection(one.id).lastSyncedAt;
        fetch.mockResolvedValueOnce(new Response('invalid json'));
        await expect(workspace.pullGitSync(a, one.id)).rejects.toThrow(/valid Postman/);
        expect(store.sqlite.getGitConnection(one.id).lastSyncedAt).toBe(before);
        store.sqlite.upsertGitConnection({ ...store.sqlite.getGitConnection(one.id), token: '' });
        await expect(workspace.pushGitSync(a, one.id, {})).rejects.toThrow(/token/i);
        await expect(workspace.pullGitSync(a, one.id)).rejects.toThrow(/token/i);
    });
    it('preserves local credentials on round trips and rolls a failed multi-item merge back completely', async () => {
        const { workspace, store, a } = fixture();
        store.sqlite.saveRequest(RequestDefinitionSchema.parse({ id: 'local', workspaceId: 'ws-a', collectionId: 'col-a', name: 'Existing', urlTemplate: 'https://example.com', auth: { type: 'bearer', token: 'private-local', prefix: 'Bearer' } }));
        const connection = workspace.connectGitSync(a, { workspaceId: 'ws-a', collectionId: 'col-a', provider: 'bitbucket', repoUrl: 'https://bitbucket.org/team/repo', branch: 'main', filePath: 'collection.json', token: 'test-token' });
        const redacted = { name: 'Existing', request: { method: 'GET', url: 'https://example.com', auth: { type: 'bearer', bearer: [{ key: 'token', value: '***REDACTED***', type: 'string' }] } } };
        const document = { info: { name: 'Remote' }, item: [redacted] };
        const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(JSON.stringify(document)));
        await workspace.pullGitSync(a, connection.id);
        expect(store.sqlite.getRequest('local')?.auth).toMatchObject({ type: 'bearer', token: 'private-local' });
        const version = store.sqlite.getCollection('col-a').version, lastSync = store.sqlite.getGitConnection(connection.id).lastSyncedAt;
        fetch.mockResolvedValueOnce(new Response(JSON.stringify({ ...document, item: [{ name: 'New', request: { method: 'GET', url: 'https://example.com/new' } }, { ...redacted, name: 'No local credential' }] })));
        await expect(workspace.pullGitSync(a, connection.id)).rejects.toThrow(/redacted/);
        expect(store.sqlite.listRequests('col-a')).toHaveLength(1);
        expect(store.sqlite.getCollection('col-a').version).toBe(version);
        expect(store.sqlite.getGitConnection(connection.id).lastSyncedAt).toBe(lastSync);
    });
    it('rejects malformed worker counts, exceeded budgets and incomplete samples', () => {
        expect(() => validateWorkerResult({ ...sample(1, [1]), totalRequests: 100 }, 1, 5)).toThrow();
        expect(() => validateWorkerResult({ ...sample(1, [1]), passedRequests: -1 }, 1, 5)).toThrow();
        expect(() => validateWorkerResult({ ...sample(1, [1]), latencySamplesMs: [] }, 1, 5)).toThrow();
    });
    it('expires stale remote capacity and validates every destination before dispatching any pool', async () => {
        const { execution, a, store } = fixture();
        expect(() => execution.registerRunner(a, { workspaceId: 'ws-a', name: 'Bad', endpointUrl: 'ftp://host' })).toThrow();
        const stale = execution.registerRunner(a, { workspaceId: 'ws-a', name: 'Remote', endpointUrl: 'https://worker.example.com' });
        store.sqlite.upsertRunnerNode({ ...stale, lastHeartbeatAt: new Date(Date.now() - 180_000).toISOString() });
        expect(execution.listRunners(a, 'ws-a').items[0].status).toBe('offline');
        const response = new EventEmitter();
        await expect(execution.loadTestCollection(a, 'col-a', { virtualUsers: 1, distributed: true }, response)).rejects.toThrow(/capacity/);
        execution.heartbeatRunner(a, stale.id, 'ws-a');
        execution.registerRunner(a, { workspaceId: 'ws-a', name: 'Local' });
        const run = vi.spyOn(runs, 'runLoadTest');
        await expect(execution.loadTestCollection(a, 'col-a', { virtualUsers: 2, distributed: true }, response)).rejects.toThrow(/REMOTE_RUNNER_ALLOWED_ORIGINS/);
        expect(run).not.toHaveBeenCalled();
    });
    it('allocates exact capacity, runs workers concurrently and calculates merged percentiles', async () => {
        expect(() => allocateLoadWorkers([{ id: 'one', maxVUs: 100 }], 51)).toThrow(/capacity/);
        const allocation = allocateLoadWorkers([{ id: 'one', maxVUs: 10 }, { id: 'two', maxVUs: 50 }], 60);
        expect(allocation.map(item => item.virtualUsers)).toEqual([10, 50]);
        const aggregate = aggregateLoadResults([sample(1, Array(19).fill(1)), sample(1, [1000])], 50, 500, 100);
        expect(aggregate.latencyMs.p95).toBe(1);
        expect(aggregate.totalRequests).toBe(20);
        const { execution, store, a } = fixture();
        execution.registerRunner(a, { workspaceId: 'ws-a', name: 'One', maxVUs: 10 });
        execution.registerRunner(a, { workspaceId: 'ws-a', name: 'Two', maxVUs: 10 });
        store.sqlite.saveRequest(RequestDefinitionSchema.parse({ id: 'r', workspaceId: 'ws-a', collectionId: 'col-a', name: 'R', urlTemplate: 'https://example.com' }));
        let active = 0, peak = 0;
        vi.spyOn(runs, 'runLoadTest').mockImplementation(async (params) => { active++; peak = Math.max(peak, active); await new Promise(resolve => setTimeout(resolve, 20)); active--; return sample(params.virtualUsers, [5]); });
        const response = new EventEmitter();
        expect(await execution.loadTestCollection(a, 'col-a', { virtualUsers: 20, iterationsPerVu: 1, distributed: true }, response)).toMatchObject({ virtualUsers: 20, totalRequests: 2 });
        expect(peak).toBe(2);
        await expect(execution.loadTestCollection(a, 'col-a', { virtualUsers: 21, iterationsPerVu: 1, distributed: true }, response)).rejects.toThrow(/capacity/);
    });
});
//# sourceMappingURL=flow-completion.test.js.map