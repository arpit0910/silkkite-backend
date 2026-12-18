import 'reflect-metadata';
import { expect, it, vi } from 'vitest';
import * as httpEngine from './engines/request-engine/index.js';
import { runLoadTest } from './engines/collection-runner/index.js';
import { WebhookCaptures } from './services/webhook-capture.js';
import { ControlPlaneStore } from './storage/control-plane-store.js';
import { CollectionSchema, RequestDefinitionSchema, WorkspaceSchema } from './contracts/index.js';
import { MonitorService } from './services/monitor.service.js';
import { evaluateHttpMonitor, HttpMonitorSchema } from './services/http-monitor.js';
it('a deleted collection is recorded as a failed monitor check instead of throwing', async () => {
    const store = new ControlPlaneStore(':memory:');
    try {
        store.sqlite.upsertWorkspace(WorkspaceSchema.parse({ id: 'audit-w', organisationId: 'audit-o', projectId: 'audit-p', name: 'Audit' }));
        store.sqlite.saveCollection(CollectionSchema.parse({ id: 'audit-c', workspaceId: 'audit-w', name: 'Audit' }));
        store.sqlite.saveMonitor({ id: 'audit-m', workspaceId: 'audit-w', collectionId: 'audit-c', name: 'Audit', intervalMinutes: 60, enabled: true, createdAt: new Date().toISOString() });
        store.sqlite.configureMonitor('audit-m', null);
        store.sqlite.deleteCollection('audit-c');
        let error;
        try {
            await new MonitorService(store).execute('audit-m', false);
        }
        catch (cause) {
            error = cause;
        }
        expect(error).toBeUndefined();
        expect(store.sqlite.listMonitorSamples('audit-m')).toHaveLength(1);
    }
    finally {
        store.onModuleDestroy();
    }
});
it('JSON monitor checks distinguish adjacent large numeric identifiers', () => {
    const config = HttpMonitorSchema.parse({ kind: 'api', url: 'https://example.test', jsonPointer: '/id', expectedJson: '9007199254740993' });
    const failures = evaluateHttpMonitor(config, { statusCode: 200, totalMs: 1, bodyText: '{"id":9007199254740992}', headers: [], truncated: false });
    expect(failures.length).toBeGreaterThan(0);
});
for (const [actual, expected, equal] of [
    ['{"id":9007199254740993}', '9007199254740993', true],
    ['{"id":1.2500e2}', '125', true],
    ['{"id":0.10000000000000001}', '0.1', false],
    ['{"id":-0}', '0.0', true],
    ['{"id":{"x":[1e3,9007199254740993]}}', '{"x":[1000.0,9007199254740993]}', true],
])
    it(`compares JSON numeric values without rounding: ${actual}`, () => {
        const config = HttpMonitorSchema.parse({ kind: 'api', url: 'https://example.test', jsonPointer: '/id', expectedJson: expected });
        const failures = evaluateHttpMonitor(config, { statusCode: 200, totalMs: 1, bodyText: actual, headers: [], truncated: false });
        expect(failures.length === 0).toBe(equal);
    });
it('does not expose numeric comparison internals as JSON Pointer properties', () => {
    const config = HttpMonitorSchema.parse({ kind: 'api', url: 'https://example.test', jsonPointer: '/id/coefficient', expectedJson: '"12"' });
    expect(evaluateHttpMonitor(config, { statusCode: 200, totalMs: 1, bodyText: '{"id":12}', headers: [], truncated: false })).not.toEqual([]);
});
it('caps a load job at 5000 dispatches even when maxRequests is omitted', async () => {
    const send = vi.spyOn(httpEngine, 'prepareAndExecuteHttpRequest').mockResolvedValue({ timings: { totalMs: 1 }, statusCode: 200, status: 'completed', assertions: [] });
    try {
        const request = RequestDefinitionSchema.parse({ id: 'budget', workspaceId: 'ws', name: 'Mock transport only', urlTemplate: 'https://never-contacted.example.test' });
        const result = await runLoadTest({ runId: 'budget', requests: [request, request], scopes: {}, virtualUsers: 50, iterationsPerVu: 100 });
        expect(result.totalRequests).toBe(5000);
        expect(send).toHaveBeenCalledTimes(5000);
    }
    finally {
        send.mockRestore();
    }
});
it('bounds webhook sessions and retained events, rejects oversized payloads and expires captures', () => {
    const store = new ControlPlaneStore(':memory:');
    try {
        const captures = new WebhookCaptures(store);
        const { token } = captures.create('org-default', 'ws-default');
        for (let i = 0; i < 25; i++)
            captures.capture(token, { headers: {}, body: { index: i }, query: {}, method: 'POST' });
        expect(captures.events(token, 'org-default').items).toHaveLength(20);
        expect(captures.events(token, 'org-default').items[0].body).toContain('24');
        expect(() => captures.capture(token, { headers: {}, body: 'x'.repeat(70_000), query: {}, method: 'POST' })).toThrow(/64 KB/);
        for (let i = 0; i < 4; i++)
            captures.create('org-default', 'ws-default');
        expect(() => captures.create('org-default', 'ws-default')).toThrow(/limit/);
        const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 3_600_001);
        try {
            expect(() => captures.events(token, 'org-default')).toThrow(/not found/);
            expect(captures.create('org-default', 'ws-default').token).not.toBe(token);
        }
        finally {
            clock.mockRestore();
        }
    }
    finally {
        store.onModuleDestroy();
    }
});
//# sourceMappingURL=audit-regression.test.js.map