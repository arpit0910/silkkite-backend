import 'reflect-metadata';
import { createServer } from 'node:http';
import { afterEach, expect, it, vi } from 'vitest';
import { ControlPlaneStore } from './storage/control-plane-store.js';
import { CollectionSchema, RequestDefinitionSchema, WorkspaceSchema } from './contracts/index.js';
import { createLocalAgentServer } from './engines/local-agent/server.js';
import { runAccessControlChecks } from './engines/security/access-control.js';
import { runNegativeChecks } from './engines/security/negative-tests.js';
import { runRemoteMonitor } from './services/remote-monitor.js';
import { MonitorPolicySchema } from './services/monitor-policy.js';
import { MonitorService } from './services/monitor.service.js';
const servers = [], stores = [];
afterEach(async () => { vi.restoreAllMocks(); vi.unstubAllEnvs(); for (const server of servers.splice(0)) {
    server.closeAllConnections();
    await new Promise(resolve => server.close(() => resolve()));
} for (const store of stores.splice(0))
    store.onModuleDestroy(); });
async function listen(server) { servers.push(server); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); return `http://127.0.0.1:${server.address().port}`; }
const request = (urlTemplate) => RequestDefinitionSchema.parse({ id: 'r', workspaceId: 'w', collectionId: 'c', name: 'Resource', urlTemplate });
it('probes with HEAD, strips query credentials and returns metadata only', async () => {
    const seen = [];
    const target = await listen(createServer((req, res) => { seen.push({ method: req.method, url: req.url, authorization: req.headers.authorization }); res.writeHead(403).end('private-body-sentinel'); }));
    const token = 'a'.repeat(48), origin = 'https://app.example.test';
    const agent = await listen(createLocalAgentServer({ token, origins: [origin], targets: ['127.0.0.1'] }));
    const headers = { Origin: origin, 'X-SilkKite-Agent-Token': token, 'Content-Type': 'application/json' };
    const result = await fetch(`${agent}/diagnostics`, { method: 'POST', headers, body: JSON.stringify({ url: `${target}/health?token=secret-sentinel` }) }).then(response => response.json());
    expect(result).toMatchObject({ reached: true, statusCode: 403, agentVersion: '0.2.0' });
    expect(seen).toEqual([{ method: 'HEAD', url: '/health', authorization: undefined }]);
    expect(JSON.stringify(result)).not.toMatch(/secret-sentinel|private-body/);
    expect((await fetch(`${agent}/diagnostics`, { method: 'POST', headers, body: JSON.stringify({ url: 'http://169.254.169.254/latest/meta-data/' }) })).status).toBe(403);
});
it('checks resource variants and ownership without returning private bodies', async () => {
    const target = await listen(createServer((req, res) => { res.setHeader('Content-Type', 'application/json'); if (req.headers.authorization !== 'Bearer owner-token') {
        res.writeHead(403).end();
        return;
    } res.end(JSON.stringify({ data: { ownerId: req.url === '/items/own' ? 'owner' : 'another-user' }, private: 'do-not-report' })); }));
    const result = await runAccessControlChecks({ request: request(`${target}/items/{id}`), identities: [{ name: 'Owner', token: 'owner-token', expected: 'allow', pathVariables: { id: 'own' }, expectedJson: { path: 'data.ownerId', equals: 'owner' } }, { name: 'Wrong resource', token: 'owner-token', expected: 'allow', pathVariables: { id: 'other' }, expectedJson: { path: 'data.ownerId', equals: 'owner' } }, { name: 'Guest', token: '', expected: 'deny', pathVariables: { id: 'own' } }], scopes: {}, signal: new AbortController().signal, allowUrlHost: () => { } });
    expect(result.results.map(item => item.outcome)).toEqual(['passed', 'failed', 'passed']);
    expect(JSON.stringify(result)).not.toMatch(/owner-token|do-not-report|another-user/);
});
it('establishes a GET baseline and rejects generated invalid query values', async () => {
    const seen = [];
    const target = await listen(createServer((req, res) => { seen.push(req.url); const limit = new URL(req.url, 'http://localhost').searchParams.get('limit'); res.writeHead(limit && /^\d+$/.test(limit) ? 200 : 400).end('{}'); }));
    const input = request(`${target}/items`);
    input.queryParams = [{ id: 'q', key: 'limit', value: '1', enabled: true }];
    const content = JSON.stringify({ openapi: '3.1.0', paths: { '/items': { get: { parameters: [{ name: 'limit', in: 'query', required: true, schema: { type: 'integer' } }] } } } });
    const result = await runNegativeChecks({ request: input, content, environment: [], collectionVariables: [], collectionAuth: { type: 'none' }, workspaceAuth: { type: 'none' }, signal: new AbortController().signal, allowUrlHost: () => { } });
    expect(result.baselinePassed).toBe(true);
    expect(result.results.map(item => item.outcome)).toEqual(['passed', 'passed']);
    expect(seen).toHaveLength(3);
    input.headers = [{ id: 'auth', key: 'Authorization', value: 'Bearer {{token}}', enabled: true }];
    const provider = { getSecret: vi.fn(async () => 'runtime-secret'), setSecret: async () => { }, deleteSecret: async () => { } };
    const checkTarget = vi.fn(() => { throw new Error('Origin blocked'); });
    const blocked = await runNegativeChecks({ request: input, content, environment: [], collectionVariables: [{ id: 'v', key: 'token', value: '', enabled: true, isSecret: true, secretRef: 'vault://team/token' }], collectionAuth: { type: 'none' }, workspaceAuth: { type: 'none' }, signal: new AbortController().signal, allowUrlHost: () => { }, secretRuntime: () => ({ provider, checkTarget }) });
    expect(provider.getSecret).toHaveBeenCalled();
    expect(checkTarget).toHaveBeenCalled();
    expect(blocked.baselinePassed).toBe(false);
    expect(seen).toHaveLength(3);
});
it('authenticates trusted monitor workers and rejects incomplete summaries', async () => {
    vi.stubEnv('ALLOW_LOCALHOST_EXECUTION', 'true');
    vi.stubEnv('REMOTE_RUNNER_SERVICE_TOKEN', 'service-token-sentinel');
    const store = new ControlPlaneStore(':memory:');
    stores.push(store);
    let invalid = false;
    const received = [];
    const target = await listen(createServer(async (req, res) => {
        received.push(req.headers.authorization || '');
        let body = '';
        for await (const part of req)
            body += part.toString();
        expect(JSON.parse(body)).toMatchObject({ requestIds: ['r'], summaryOnly: true });
        const now = new Date().toISOString();
        const result = { runId: 'worker-run', requestId: 'r', executionMode: 'backend-runner', status: 'completed', statusCode: 200, statusText: 'OK', headers: [], cookies: [], bodyText: null, bodyBase64: null, contentType: null, byteCount: 0, truncated: false, timings: { totalMs: 2, dnsMs: null, connectMs: null, tlsMs: null, ttfbMs: null, downloadMs: null }, assertions: [], consoleOutput: [], error: null, startedAt: now, finishedAt: now };
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ runId: 'worker-run', status: 'completed', totalIterations: 1, totalRequests: 1, passedRequests: 1, failedRequests: 0, totalAssertions: 0, passedAssertions: 0, failedAssertions: 0, items: invalid ? [] : [{ iteration: 1, requestId: 'r', requestName: 'Resource', method: 'GET', result }], startedAt: now, finishedAt: now }));
    }));
    vi.stubEnv('REMOTE_RUNNER_ALLOWED_ORIGINS', target);
    store.sqlite.upsertRunnerNode({ id: 'worker', workspaceId: 'w', name: 'Private worker', region: 'local', endpointUrl: target, status: 'online', maxVUs: 50, lastHeartbeatAt: new Date().toISOString(), capabilities: { monitor: true }, createdAt: new Date().toISOString() });
    const policy = MonitorPolicySchema.parse({ runnerId: 'worker' });
    expect((await runRemoteMonitor(store.sqlite, 'w', 'c', ['r'], policy, new AbortController().signal)).passedRequests).toBe(1);
    expect(received).toEqual(['Bearer service-token-sentinel']);
    invalid = true;
    await expect(runRemoteMonitor(store.sqlite, 'w', 'c', ['r'], policy, new AbortController().signal)).rejects.toThrow(/incomplete|unexpected/);
});
it('fails an unasserted HTTP 500 monitor and retains a sample', async () => {
    vi.stubEnv('ALLOW_LOCALHOST_EXECUTION', 'true');
    const target = await listen(createServer((_req, res) => res.writeHead(500).end('not healthy')));
    const store = new ControlPlaneStore(':memory:');
    stores.push(store);
    store.sqlite.upsertWorkspace(WorkspaceSchema.parse({ id: 'w', organisationId: 'org-default', projectId: 'p', name: 'Test' }));
    store.sqlite.saveCollection(CollectionSchema.parse({ id: 'c', workspaceId: 'w', name: 'Health' }));
    store.sqlite.saveRequest(request(target));
    store.sqlite.saveMonitor({ id: 'm', workspaceId: 'w', collectionId: 'c', name: 'Health', enabled: true, intervalMinutes: 60, createdAt: new Date().toISOString() });
    await new MonitorService(store).execute('m', false);
    expect(store.sqlite.listMonitors('w')[0]?.lastStatus).toBe('failed');
    expect(store.sqlite.listMonitorSamples('m')[0]?.failedRequests).toBe(1);
});
it('syncs external vault values as encrypted references and rejects redirects before leaking credentials', async () => {
    vi.stubEnv('ALLOW_LOCALHOST_EXECUTION', 'true');
    vi.stubEnv('MASTER_KEY_ENCRYPTION_KEY', 'integration-key-only');
    let destinationHits = 0;
    const other = await listen(createServer((_req, res) => { destinationHits++; res.end('{}'); }));
    const vault = await listen(createServer((req, res) => { if (req.url === '/redirect') {
        res.writeHead(302, { Location: other });
        res.end();
        return;
    } res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ API_TOKEN: 'external-secret-sentinel' })); }));
    const { WorkspaceController } = await import('./modules/workspace.controller.js');
    const store = new ControlPlaneStore(':memory:');
    stores.push(store);
    store.sqlite.upsertWorkspace(WorkspaceSchema.parse({ id: 'vault-w', organisationId: 'org-default', projectId: 'p', name: 'Vault' }));
    const controller = new WorkspaceController(store);
    const actor = { authUser: { userId: 'owner', email: 'owner@example.test', displayName: 'Owner', organisationId: 'org-default', role: 'OWNER' }, headers: {} };
    const result = await controller.syncExternalVault(actor, 'vault-w', { provider: 'custom-json', url: vault, token: 'vault-token-sentinel', storeAsReferences: true, targetOrigins: ['https://api.example.test'] });
    expect(result.storedAsReferences).toBe(true);
    const environment = store.sqlite.listEnvironments('vault-w')[0];
    expect(environment.variables[0]).toMatchObject({ key: 'API_TOKEN', value: '', isSecret: true, secretRef: expect.stringMatching(/^vault:\/\/team\//) });
    expect(JSON.stringify(environment)).not.toContain('external-secret-sentinel');
    expect(JSON.stringify(store.sqlite.listManagedSecrets('vault-w', 'owner'))).not.toContain('external-secret-sentinel');
    await expect(controller.syncExternalVault(actor, 'vault-w', { provider: 'custom-json', url: vault + '/redirect', token: 'vault-token-sentinel' })).rejects.toThrow();
    expect(destinationHits).toBe(0);
});
//# sourceMappingURL=free-workflows.integration.test.js.map