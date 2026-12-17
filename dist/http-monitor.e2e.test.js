import 'reflect-metadata';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import http from 'node:http';
import { NestFactory } from '@nestjs/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from './app.module.js';
import { ControlPlaneStore } from './storage/control-plane-store.js';
import { signSessionToken } from './auth/session.js';
import { WorkspaceSchema } from './contracts/index.js';
import { HttpMonitorSchema, evaluateHttpMonitor } from './services/http-monitor.js';
describe('website and endpoint monitors over real HTTP', () => {
    let api, target, dir, store;
    let close, server;
    let hits = 0;
    let status = 200;
    let lastAuth;
    let lastMethod;
    let lastBody = '';
    let lastApiKey;
    const notifications = [];
    let webhookStatus = 200;
    let monitorId;
    const tokens = {};
    const original = { ...process.env };
    const request = (user, path, body, method = body === undefined ? 'GET' : 'POST') => fetch(api + path, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokens[user]}` }, body: body === undefined ? undefined : JSON.stringify(body) });
    beforeAll(async () => {
        dir = mkdtempSync(join(tmpdir(), 'silkkite-http-monitors-'));
        Object.assign(process.env, { SQLITE_DB_PATH: join(dir, 'db.sqlite'), AUTH_MODE: 'dev-oidc', REQUIRE_AUTH: 'true', ALLOW_LOCALHOST_EXECUTION: 'true', MONITOR_SCHEDULER_ENABLED: 'false', MASTER_KEY_ENCRYPTION_KEY: 'http-monitor-test-only-key' });
        delete process.env.SMTP_PASSWORD;
        server = http.createServer((req, res) => {
            if (req.url === '/hook') {
                let body = '';
                req.on('data', chunk => body += chunk);
                req.on('end', () => { if (webhookStatus === 200)
                    notifications.push(JSON.parse(body).event); res.writeHead(webhookStatus); res.end(); });
                return;
            }
            hits++;
            lastAuth = req.headers.authorization;
            lastMethod = req.method;
            lastApiKey = req.headers['x-api-key'];
            lastBody = '';
            req.on('data', chunk => lastBody += chunk);
            req.on('end', () => {
                if (req.url === '/redirect') {
                    res.writeHead(302, { location: `${target}/health` });
                    res.end();
                    return;
                }
                res.writeHead(status, { 'content-type': 'application/json' });
                res.end('{"status":"healthy","ok":true}');
            });
        });
        await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
        target = `http://127.0.0.1:${server.address().port}`;
        const app = await NestFactory.create(AppModule, { logger: false });
        app.setGlobalPrefix('api/v1');
        await app.listen(0, '127.0.0.1');
        close = () => app.close();
        api = `${await app.getUrl()}/api/v1`;
        store = app.get(ControlPlaneStore);
        for (const [user, org, role] of [['owner', 'org-a', 'OWNER'], ['other', 'org-b', 'OWNER'], ['viewer', 'org-a', 'VIEWER'], ['tester', 'org-a', 'TESTER']]) {
            const session = { userId: `usr-${user}`, email: `${user}@monitor.test`, displayName: user, organisationId: org, role };
            store.ensureOrg({ id: org, name: org, slug: org, createdAt: new Date().toISOString() }, session);
            tokens[user] = signSessionToken(session);
        }
        store.sqlite.upsertWorkspace(WorkspaceSchema.parse({ id: 'ws-a', organisationId: 'org-a', projectId: 'p-a', name: 'A' }));
        store.sqlite.upsertWorkspace(WorkspaceSchema.parse({ id: 'ws-b', organisationId: 'org-b', projectId: 'p-b', name: 'B' }));
    });
    afterAll(async () => { await close?.(); if (server)
        await new Promise(resolve => server.close(() => resolve())); if (dir)
        rmSync(dir, { recursive: true, force: true }); process.env = original; });
    const payload = () => ({ workspaceId: 'ws-a', name: 'API health', intervalMinutes: 5, target: { kind: 'api', url: target + '/health', bearerToken: 'secret-token-must-stay-encrypted', jsonPointer: '/status', expectedJson: '"healthy"', expectedHeader: 'content-type', expectedHeaderValue: 'application/json' } });
    it('requires editor permissions and tenant ownership before creating', async () => {
        expect((await request('viewer', '/monitors/http', payload())).status).toBe(403);
        expect((await request('other', '/monitors/http', payload())).status).toBe(404);
        expect(hits).toBe(0);
    });
    it('creates an encrypted durable endpoint without sending a request', async () => {
        const response = await request('owner', '/monitors/http', payload());
        expect(response.status).toBe(201);
        monitorId = (await response.json()).id;
        expect(hits).toBe(0);
        expect(store.sqlite.getHttpMonitor(monitorId)?.bearerToken).toBe('secret-token-must-stay-encrypted');
        const raw = Buffer.concat([readFileSync(join(dir, 'db.sqlite')), readFileSync(join(dir, 'db.sqlite-wal'))]).toString('utf8');
        expect(raw).not.toContain('secret-token-must-stay-encrypted');
        const listed = await (await request('owner', '/monitors?workspaceId=ws-a')).json();
        expect(listed.items[0]).toMatchObject({ id: monitorId, kind: 'api', displayUrl: target + '/health', version: 1 });
        expect(JSON.stringify(listed)).not.toContain('secret-token');
    });
    it('denies cross-tenant reads, runs, edits and deletion', async () => {
        const before = hits;
        for (const [path, body] of [[`/monitors/${monitorId}/trigger?workspaceId=ws-a`, {}], [`/monitors/${monitorId}/update?workspaceId=ws-a`, { name: 'stolen', enabled: false, intervalMinutes: 5, expectedVersion: 1 }], [`/monitors/${monitorId}/remove?workspaceId=ws-a`, {}]])
            expect((await request('other', path, body)).status).toBe(404);
        expect((await request('other', `/monitors/${monitorId}/history?workspaceId=ws-a`)).status).toBe(404);
        expect(hits).toBe(before);
    });
    it('runs authenticated checks and stores body-free success/failure reasons', async () => {
        expect((await request('viewer', `/monitors/${monitorId}/trigger?workspaceId=ws-a`, {})).status).toBe(403);
        const result = await (await request('tester', `/monitors/${monitorId}/trigger?workspaceId=ws-a`, {})).json();
        expect(result.summary.failedRequests).toBe(0);
        expect(result.summary.items).toEqual([]);
        expect(lastAuth).toBe('Bearer secret-token-must-stay-encrypted');
        status = 503;
        await request('owner', `/monitors/${monitorId}/trigger?workspaceId=ws-a`, {});
        status = 200;
        const history = await (await request('owner', `/monitors/${monitorId}/history?workspaceId=ws-a`)).json();
        expect(history.items[0]).toMatchObject({ status: 'failed', statusCode: 503 });
        expect(history.items[0].reason).toContain('Expected HTTP 200');
        expect(JSON.stringify(history)).not.toContain('secret-token');
    });
    it('pauses/resumes with optimistic concurrency and rejects a paused run', async () => {
        const patch = { name: 'Renamed', enabled: false, intervalMinutes: 15, expectedVersion: 1 };
        expect((await request('owner', `/monitors/${monitorId}/update?workspaceId=ws-a`, patch)).status).toBe(201);
        expect((await request('owner', `/monitors/${monitorId}/update?workspaceId=ws-a`, patch)).status).toBe(409);
        expect((await request('owner', `/monitors/${monitorId}/trigger?workspaceId=ws-a`, {})).status).toBe(409);
        expect((await request('owner', `/monitors/${monitorId}/update?workspaceId=ws-a`, { ...patch, enabled: true, expectedVersion: 2 })).status).toBe(201);
    });
    it('supports hosting-safe policy and removal aliases', async () => {
        expect((await request('owner', `/monitors/${monitorId}/policy/update?workspaceId=ws-a`, { failureThreshold: 3, maintenanceUntil: new Date(Date.now() + 3600000).toISOString() })).status).toBe(201);
        expect((await request('owner', `/monitors/${monitorId}/remove?workspaceId=ws-a`, {})).status).toBe(201);
        expect(store.sqlite.getHttpMonitor(monitorId)).toBeNull();
        expect(store.sqlite.listMonitorSamples(monitorId)).toEqual([]);
    });
    it('checks redirect targets through the request engine and rejects private targets in production policy', async () => {
        const response = await request('owner', '/monitors/http', { ...payload(), target: { kind: 'website', url: target + '/redirect', keyword: 'healthy' } });
        const id = (await response.json()).id;
        expect((await (await request('owner', `/monitors/${id}/trigger?workspaceId=ws-a`, {})).json()).summary.failedRequests).toBe(0);
        process.env.ALLOW_LOCALHOST_EXECUTION = 'false';
        const before = hits;
        expect((await (await request('owner', `/monitors/${id}/trigger?workspaceId=ws-a`, {})).json()).summary.failedRequests).toBe(1);
        expect(hits).toBe(before);
        process.env.ALLOW_LOCALHOST_EXECUTION = 'true';
    });
    it('confirms failures, groups repeat alerts and sends recovery through a real webhook', async () => {
        const response = await request('owner', '/monitors/http', { ...payload(), alertWebhookUrl: target + '/hook', policy: { failureThreshold: 2, cooldownMinutes: 60, notifyRecovery: true } });
        const id = (await response.json()).id;
        const run = () => request('owner', `/monitors/${id}/trigger?workspaceId=ws-a`, {});
        status = 503;
        await run();
        expect(notifications).toEqual([]);
        await run();
        expect(notifications).toEqual(['failure']);
        await run();
        expect(notifications).toEqual(['failure']);
        status = 200;
        await run();
        expect(notifications).toEqual(['failure', 'recovery']);
        await request('owner', `/monitors/${id}/policy/update?workspaceId=ws-a`, { failureThreshold: 1, maintenanceUntil: new Date(Date.now() + 3600000).toISOString() });
        status = 503;
        await run();
        expect(notifications).toEqual(['failure', 'recovery']);
        await request('owner', `/monitors/${id}/policy/update?workspaceId=ws-a`, { failureThreshold: 1 });
        webhookStatus = 500;
        await run();
        let history = await (await request('owner', `/monitors/${id}/history?workspaceId=ws-a`)).json();
        expect(history.incidentOpen).toBe(false);
        webhookStatus = 200;
        await run();
        expect(notifications).toEqual(['failure', 'recovery', 'failure']);
        status = 200;
        history = await (await request('owner', `/monitors/${id}/history?workspaceId=ws-a`)).json();
        expect(history.incidentOpen).toBe(true);
    });
    it('sends acknowledged API bodies and custom headers, and rejects incorrect JSON values', async () => {
        const response = await request('owner', '/monitors/http', { ...payload(), target: { ...payload().target, method: 'POST', acknowledgeSideEffects: true, headers: [{ key: 'X-Api-Key', value: 'private-key' }], body: '{"probe":true}' } });
        const id = (await response.json()).id;
        expect((await (await request('owner', `/monitors/${id}/trigger?workspaceId=ws-a`, {})).json()).summary.failedRequests).toBe(0);
        expect(lastMethod).toBe('POST');
        expect(lastApiKey).toBe('private-key');
        expect(lastBody).toBe('{"probe":true}');
        const mismatch = await request('owner', '/monitors/http', { ...payload(), target: { ...payload().target, expectedJson: '"unhealthy"' } });
        const badId = (await mismatch.json()).id;
        expect((await (await request('owner', `/monitors/${badId}/trigger?workspaceId=ws-a`, {})).json()).summary.failedRequests).toBe(1);
    });
    it('saves notification channels only for editors with a matching version and account recipient', async () => {
        const response = await request('owner', '/monitors/http', payload());
        const id = (await response.json()).id;
        const path = `/monitors/${id}/notifications/update?workspaceId=ws-a`;
        const patch = { expectedVersion: 1, notifyEmail: true, email: 'spoofed@example.test' };
        expect((await request('viewer', path, patch)).status).toBe(403);
        expect((await request('other', path, patch)).status).toBe(404);
        expect((await request('owner', path, patch)).status).toBe(201);
        expect(store.sqlite.monitorExecution(id)?.notifyEmail).toBe('owner@monitor.test');
        expect((await request('owner', path, patch)).status).toBe(409);
        expect((await request('owner', path, { expectedVersion: 2, notifyEmail: false, alertWebhookUrl: null })).status).toBe(201);
        expect(store.sqlite.monitorExecution(id)?.notifyEmail).toBeNull();
    });
    it('rejects unsafe schemes, embedded credentials and unacknowledged writes', () => {
        for (const url of ['file:///etc/passwd', 'http://user:pass@example.com'])
            expect(HttpMonitorSchema.safeParse({ kind: 'api', url }).success).toBe(false);
        expect(HttpMonitorSchema.safeParse({ kind: 'api', url: target, method: 'POST' }).success).toBe(false);
    });
    it('evaluates latency, keyword, header and JSON checks without echoing expected secrets', () => {
        const config = HttpMonitorSchema.parse({ kind: 'api', url: target, jsonPointer: '/missing', expectedJson: '"sensitive"', keyword: 'sensitive', maxResponseMs: 100 });
        const failures = evaluateHttpMonitor(config, { statusCode: 200, totalMs: 200, bodyText: '{}', headers: [], truncated: false });
        expect(failures).toHaveLength(3);
        expect(failures.join(' ')).not.toContain('sensitive');
    });
});
//# sourceMappingURL=http-monitor.e2e.test.js.map