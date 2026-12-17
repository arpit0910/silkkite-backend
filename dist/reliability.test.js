import * as requestEngine from './engines/request-engine/index.js';
import 'reflect-metadata';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ControlPlaneStore } from './storage/control-plane-store.js';
import { SqliteStorage } from './storage/sqlite-storage.js';
import { BackupService } from './services/backup.service.js';
import { MonitorService } from './services/monitor.service.js';
import { CollectionSchema } from './contracts/index.js';
import * as runner from './engines/collection-runner/index.js';
import { totp, matchTotpStep, sealMfa, openMfa } from './auth/mfa.js';
const workspace = { id: 'ws', organisationId: 'org-default', projectId: 'proj', name: 'Test', visibility: 'team', defaultAuth: { type: 'none' }, version: 1 };
const monitor = { id: 'mon', workspaceId: 'ws', collectionId: 'col', name: 'Scheduled', intervalMinutes: 1, enabled: true, createdAt: new Date(Date.now() - 120_000).toISOString() };
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });
describe('durable monitors and backups', () => {
    it('persists schedules and alerts, enforces leases across database connections and recovers expired leases', () => {
        const dir = mkdtempSync(join(tmpdir(), 'monitor-lease-'));
        let one, two;
        try {
            one = new SqliteStorage(join(dir, 'db'));
            one.saveMonitor(monitor);
            one.configureMonitor('mon', 'https://hooks.example.com/private-token');
            two = new SqliteStorage(join(dir, 'db'));
            const now = new Date().toISOString();
            expect(two.dueMonitorIds(now)).toEqual(['mon']);
            expect(one.claimMonitor('mon', 'worker-one', now, true)).toBe(true);
            expect(two.claimMonitor('mon', 'worker-two', now, true)).toBe(false);
            expect(two.monitorExecution('mon')?.alertWebhookUrl).toContain('private-token');
            expect(JSON.stringify(two.listMonitors('ws'))).not.toContain('private-token');
            const later = new Date(Date.now() + 160_000).toISOString();
            expect(two.claimMonitor('mon', 'worker-two', later, true)).toBe(true);
            one.finishMonitor('mon', 'worker-one', 'completed', null);
            expect(two.listMonitors('ws')[0]?.lastRunAt).toBeNull();
            two.finishMonitor('mon', 'worker-two', 'failed', 'failed');
            expect(two.listMonitors('ws')[0]).toMatchObject({ lastStatus: 'failed', lastAlertStatus: 'failed' });
        }
        finally {
            one?.close();
            two?.close();
            rmSync(dir, { recursive: true, force: true });
        }
    });
    it('runs due jobs with inherited auth and records unsuccessful alerts without treating HTTP 500 as delivery', async () => {
        vi.stubEnv('ALLOW_LOCALHOST_EXECUTION', 'true');
        const store = new ControlPlaneStore(':memory:');
        try {
            store.sqlite.upsertWorkspace(workspace);
            store.sqlite.saveCollection(CollectionSchema.parse({ id: 'col', workspaceId: 'ws', name: 'Test' }));
            store.sqlite.saveMonitor(monitor);
            store.sqlite.configureMonitor('mon', 'http://127.0.0.1:9999/alert');
            const run = vi.spyOn(runner, 'runCollection').mockResolvedValue({ runId: 'mrun', status: 'completed', totalIterations: 1, totalRequests: 1, passedRequests: 0, failedRequests: 1, totalAssertions: 0, passedAssertions: 0, failedAssertions: 0, items: [], startedAt: '', finishedAt: '' });
            const send = vi.spyOn(requestEngine, 'prepareAndExecuteHttpRequest').mockResolvedValue({ statusCode: 500, error: null });
            await new MonitorService(store).tick();
            expect(run).toHaveBeenCalledTimes(1);
            expect(send).toHaveBeenCalledWith(expect.objectContaining({ allowUrlHost: expect.any(Function), request: expect.objectContaining({ settings: expect.objectContaining({ followRedirects: false, verifyTls: true }) }) }));
            expect(store.sqlite.listMonitors('ws')[0]).toMatchObject({ lastStatus: 'failed', lastAlertStatus: 'failed (HTTP 500)', running: false });
            await new MonitorService(store).tick();
            expect(run).toHaveBeenCalledTimes(1);
        }
        finally {
            store.onModuleDestroy();
        }
    });
    it('creates consistent verified backups and restores them with SQLite’s backup mechanism', async () => {
        const dir = mkdtempSync(join(tmpdir(), 'backup-check-'));
        vi.stubEnv('BACKUP_DIR', join(dir, 'backups'));
        const store = new ControlPlaneStore(join(dir, 'live.sqlite'));
        try {
            store.sqlite.createUser({ id: 'backup-user', email: 'backup@example.com', displayName: 'Preserved', passwordHash: 'preserved-hash', createdAt: new Date().toISOString() });
            const service = new BackupService(store);
            const name = await service.create();
            const copy = new SqliteStorage(join(dir, 'backups', name));
            expect(copy.findUserByEmail('backup@example.com')?.passwordHash).toBe('preserved-hash');
            await copy.backupTo(join(dir, 'restored.sqlite'));
            copy.close();
            const restored = new SqliteStorage(join(dir, 'restored.sqlite'));
            expect(restored.findUserByEmail('backup@example.com')?.id).toBe('backup-user');
            restored.close();
            expect(service.lastSuccess).toBeTruthy();
            expect(await service.list()).toHaveLength(1);
        }
        finally {
            store.onModuleDestroy();
            rmSync(dir, { recursive: true, force: true });
        }
    });
    it('groups recurring incidents by release, resolves them and reopens on recurrence', () => {
        const store = new SqliteStorage(':memory:');
        try {
            const crash = { source: 'browser', errorName: 'TypeError', location: '/home', frames: ['App.js:4:2'], releaseId: 'v1' };
            store.recordApplicationCrash({ ...crash, id: 'first' });
            store.recordApplicationCrash({ ...crash, id: 'second' });
            const incidents = store.listIncidents(0).items;
            expect(incidents[0]?.occurrences).toBe(2);
            store.resolveIncident(incidents[0].fingerprint);
            expect(store.listIncidents(0).items[0].status).toBe('resolved');
            store.recordApplicationCrash({ ...crash, id: 'again' });
            expect(store.listIncidents(0).items[0].status).toBe('open');
            store.recordApplicationCrash({ ...crash, id: 'new-release', releaseId: 'v2' });
            expect(store.listIncidents(0).total).toBe(2);
        }
        finally {
            store.close();
        }
    });
});
describe('administrator MFA', () => {
    it('matches RFC 6238 SHA-1 vectors and authenticates encrypted secrets with their user identity', () => {
        const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
        expect(totp(secret, 59_000, 8)).toBe('94287082');
        expect(totp(secret, 1111111109_000, 8)).toBe('07081804');
        expect(matchTotpStep(secret, totp(secret, 59_000), 59_000)).toBe(1);
        expect(matchTotpStep(secret, 'not-a-code')).toBeNull();
        vi.stubEnv('MASTER_KEY_ENCRYPTION_KEY', 'test-only-encryption-key');
        const sealed = sealMfa(secret, 'admin');
        expect(sealed).not.toContain(secret);
        expect(openMfa(sealed, 'admin')).toBe(secret);
        expect(() => openMfa(sealed, 'other')).toThrow();
    });
});
//# sourceMappingURL=reliability.test.js.map