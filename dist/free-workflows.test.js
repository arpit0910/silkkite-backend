import 'reflect-metadata';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { ControlPlaneStore } from './storage/control-plane-store.js';
import { WorkspaceController } from './modules/workspace.controller.js';
import { CollectionSchema, RequestDefinitionSchema, WorkspaceSchema } from './contracts/index.js';
import { reviewSpecChanges } from './engines/enterprise-connectors/spec-review.js';
import { evaluateMonitorAlert, MonitorPolicySchema } from './services/monitor-policy.js';
import { createManagedSecretProvider } from './services/managed-vault.js';
import { buildNegativeCases } from './engines/security/negative-tests.js';
import { importPostmanCollection } from './engines/import-export/index.js';
import { runCli } from './cli-run.js';
const stores = [];
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); for (const store of stores.splice(0))
    store.onModuleDestroy(); });
const actor = (id, organisationId = 'org-a') => ({ authUser: { userId: id, email: `${id}@example.test`, displayName: id, organisationId, role: 'OWNER' }, headers: {} });
function fixture(path = ':memory:') {
    const store = new ControlPlaneStore(path);
    stores.push(store);
    const a = actor('a'), b = actor('b'), foreign = actor('c', 'org-other');
    store.ensureOrg({ id: 'org-a', name: 'A', slug: 'a', createdAt: new Date().toISOString() }, a.authUser);
    store.ensureOrg({ id: 'org-a', name: 'A', slug: 'a', createdAt: new Date().toISOString() }, b.authUser);
    store.sqlite.upsertWorkspace(WorkspaceSchema.parse({ id: 'ws-a', organisationId: 'org-a', projectId: 'project', name: 'A' }));
    for (const id of ['source', 'target'])
        store.sqlite.saveCollection(CollectionSchema.parse({ id, workspaceId: 'ws-a', name: id }));
    return { store, controller: new WorkspaceController(store), a, b, foreign };
}
const spec = (schema, extra = {}) => JSON.stringify({ openapi: '3.1.0', info: { title: 'Example', version: '1' }, paths: { '/items/{id}': { get: { operationId: 'getItem', summary: 'Get item', responses: { '200': { description: 'OK', content: { 'application/json': { schema: { $ref: '#/components/schemas/Item' } } } } } } } }, components: { schemas: { Item: schema } }, ...extra });
describe('free professional workflows', () => {
    it('reviews referenced nested schema changes, security requirements and design rules', () => {
        const before = spec({ type: 'object', required: ['id'], properties: { id: { type: 'string' }, state: { type: 'string', enum: ['open'] } } });
        const after = spec({ type: 'object', properties: { state: { type: 'string', enum: ['open', 'closed'] } } }, { security: [{ bearer: [] }] });
        const review = reviewSpecChanges(before, after);
        expect(review.gate.passed).toBe(false);
        expect(JSON.stringify(review.changes)).toMatch(/field removed|no longer guaranteed/);
        expect(JSON.stringify(review.changes)).toContain('Authentication');
        expect(reviewSpecChanges(before, before).gate.passed).toBe(true);
    });
    it('captures immutable approved baselines, rejects stale approvals and scopes reads', () => {
        const { store, controller, a, foreign } = fixture();
        const first = controller.createSpec(a, { workspaceId: 'ws-a', name: 'Release', content: spec({ type: 'object' }) });
        const baseline = controller.approveSpecBaseline(a, first.id, { expectedVersion: 1 });
        controller.updateSpec(a, first.id, { content: spec({ type: 'string' }), expectedVersion: 1 });
        expect(() => controller.approveSpecBaseline(a, first.id, { expectedVersion: 1 })).toThrow();
        expect(store.sqlite.getSpecBaseline(first.id)?.content).toBe(baseline.content);
        expect(controller.reviewSpec(a, first.id, { content: spec({ type: 'string' }) }).baseline.kind).toBe('approved');
        expect(() => controller.getSpecBaseline(foreign, first.id)).toThrow();
    });
    it('saves design rules and tracks updates to imported team APIs without overwriting copies', () => {
        const { store, controller, a } = fixture();
        controller.saveDesignRules(a, 'ws-a', { summarySeverity: 'off', operationIdSeverity: 'off', requireAuthentication: true, requiredResponses: ['401'] });
        expect(controller.getDesignRules(a, 'ws-a').rules.requireAuthentication).toBe(true);
        const review = reviewSpecChanges(spec({ type: 'object' }), spec({ type: 'object' }), store.sqlite.getDesignRules('ws-a'));
        expect(review.gate.passed).toBe(false);
        expect(review.governance.some(issue => issue.rule === 'authentication-required')).toBe(true);
        controller.publishToCatalog(a, 'source', { owner: 'Platform', lifecycle: 'active', version: '1.0.0', tags: ['internal'] });
        const imported = controller.importCatalogEntry(a, 'source', { workspaceId: 'ws-a' });
        expect(store.sqlite.listCatalogUpdates('org-a')[0]?.updateAvailable).toBe(false);
        controller.publishToCatalog(a, 'source', { owner: 'Platform', lifecycle: 'active', version: '2.0.0', tags: ['internal'] });
        expect(store.sqlite.listCatalogUpdates('org-a')[0]?.updateAvailable).toBe(true);
        expect(store.sqlite.getCollection(imported.id)?.name).toBe('source (Fork)');
    });
    it('confirms failures, groups repeats and emits recovery while respecting maintenance', () => {
        const policy = MonitorPolicySchema.parse({ failureThreshold: 2, cooldownMinutes: 60 });
        const initial = { failures: 0, incidentOpen: false, lastNotifiedAt: null };
        expect(evaluateMonitorAlert(policy, initial, true).event).toBeNull();
        const confirmed = evaluateMonitorAlert(policy, { ...initial, failures: 1 }, true);
        expect(confirmed.event).toBe('failure');
        const opened = { failures: 2, incidentOpen: true, lastNotifiedAt: new Date().toISOString() };
        expect(evaluateMonitorAlert(policy, opened, true).event).toBeNull();
        expect(evaluateMonitorAlert(policy, opened, false).event).toBe('recovery');
        expect(evaluateMonitorAlert({ ...policy, maintenanceUntil: new Date(Date.now() + 10000).toISOString() }, opened, false).event).toBeNull();
    });
    it('encrypts scoped secrets, restricts origins, rotates values and exposes only metadata', async () => {
        vi.stubEnv('MASTER_KEY_ENCRYPTION_KEY', 'test-master-key-long-enough');
        const { store, controller, a, b, foreign } = fixture();
        controller.saveManagedSecret(a, 'ws-a', { name: 'api', scope: 'personal', value: 'secret-sentinel', origins: ['https://api.example.test'] });
        expect(JSON.stringify(controller.listManagedSecrets(a, 'ws-a'))).not.toContain('secret-sentinel');
        expect(store.sqlite.listManagedSecrets('ws-a', 'a')[0]?.ciphertext).not.toContain('secret-sentinel');
        expect(controller.listManagedSecrets(b, 'ws-a').items).toEqual([]);
        expect(() => controller.resolveManagedSecrets(b, 'ws-a', { references: ['vault://personal/api'], targetUrl: 'https://api.example.test' })).toThrow();
        expect(() => controller.listManagedSecrets(foreign, 'ws-a')).toThrow();
        expect(() => controller.resolveManagedSecrets(a, 'ws-a', { references: ['vault://personal/api'], targetUrl: 'https://other.example.test' })).toThrow();
        const vault = createManagedSecretProvider(store.sqlite, 'ws-a', 'a');
        expect(await vault.provider.getSecret('vault://personal/api')).toBe('secret-sentinel');
        expect(() => vault.checkTarget(new URL('https://other.example.test'))).toThrow();
        controller.saveManagedSecret(a, 'ws-a', { name: 'api', scope: 'personal', value: 'rotated-sentinel', origins: ['https://api.example.test'] });
        expect(controller.listManagedSecrets(a, 'ws-a').items[0]?.version).toBe(2);
        expect(controller.resolveManagedSecrets(a, 'ws-a', { references: ['vault://personal/api'], targetUrl: 'https://api.example.test' }).values[0]?.value).toBe('rotated-sentinel');
    });
    it('persists review approvals and comments, blocks self approval and detects edits after approval', () => {
        const dir = mkdtempSync(join(tmpdir(), 'silkkite-review-'));
        try {
            const { store, controller, a, b } = fixture(join(dir, 'db'));
            store.sqlite.saveRequest(RequestDefinitionSchema.parse({ id: 'r', workspaceId: 'ws-a', collectionId: 'source', name: 'Changed', urlTemplate: 'https://example.test/items' }));
            const review = controller.createCollectionPr(a, 'source', { targetCollectionId: 'target', title: 'Review' });
            expect(() => controller.mergeCollectionPr(a, review.id)).toThrow();
            expect(() => controller.approveCollectionPr(a, review.id)).toThrow();
            controller.commentCollectionPr(b, review.id, { text: 'Looks good' });
            controller.approveCollectionPr(b, review.id);
            const reopened = new ControlPlaneStore(join(dir, 'db'));
            stores.push(reopened);
            expect(reopened.sqlite.getCollectionReview(review.id)?.approvals).toHaveLength(1);
            expect(reopened.sqlite.getCollectionReview(review.id)?.comments[0]?.text).toBe('Looks good');
            const request = store.sqlite.getRequest('r');
            store.sqlite.saveRequest({ ...request, name: 'Edited after approval', version: request.version + 1 });
            expect(() => controller.mergeCollectionPr(a, review.id)).toThrow(/source or target changed/);
            expect(store.sqlite.listRequests('target')).toEqual([]);
            const next = controller.createCollectionPr(a, 'source', { targetCollectionId: 'target', title: 'Current changes' });
            controller.approveCollectionPr(b, next.id);
            controller.recordCollectionPrCi(b, next.id, { status: 'failed', url: 'https://ci.example.test/run/1' });
            expect(() => controller.mergeCollectionPr(a, next.id)).toThrow(/CI result/);
            controller.recordCollectionPrCi(b, next.id, { status: 'passed', url: 'https://ci.example.test/run/2' });
            expect(controller.mergeCollectionPr(a, next.id).status).toBe('merged');
            expect(store.sqlite.listRequests('target')[0]?.name).toBe('Edited after approval');
            expect(store.sqlite.getCollectionReview(next.id)?.status).toBe('merged');
        }
        finally {
            for (const store of stores.splice(0))
                store.onModuleDestroy();
            rmSync(dir, { recursive: true, force: true });
        }
    });
    it('generates bounded negative inputs and reports unsupported Postman script/file features', () => {
        const request = RequestDefinitionSchema.parse({ id: 'r', workspaceId: 'w', collectionId: 'c', name: 'List', urlTemplate: 'https://example.test/items?limit=1', queryParams: [{ id: 'q', key: 'limit', value: '1', enabled: true }] });
        const content = JSON.stringify({ openapi: '3.1.0', paths: { '/items': { get: { parameters: [{ name: 'limit', in: 'query', required: true, schema: { type: 'integer' } }] } } } });
        expect(buildNegativeCases(request, content)).toHaveLength(2);
        const imported = importPostmanCollection({ info: { name: 'Migration' }, event: [{ script: { exec: ['pm.vault.get("secret-sentinel")'] } }], item: [{ name: 'Files', request: { method: 'POST', url: 'https://example.test/upload', body: { mode: 'formdata', formdata: [{ key: 'file', type: 'file', src: ['a.txt', 'b.txt'] }] } } }] }, 'w');
        expect(imported.requests[0]?.body).toMatchObject({ mode: 'multipart', entries: [{ fileName: 'a.txt' }, { fileName: 'b.txt' }] });
        expect(imported.unsupportedFeatures).toContain('scripts.pm.vault');
        expect(JSON.stringify(imported.warnings)).not.toContain('secret-sentinel');
    });
    it('returns a failing CI exit code when a draft breaks an approved schema', async () => {
        const dir = mkdtempSync(join(tmpdir(), 'silkkite-spec-ci-'));
        try {
            writeFileSync(join(dir, 'before.json'), spec({ type: 'object', required: ['id'], properties: { id: { type: 'string' } } }));
            writeFileSync(join(dir, 'after.json'), spec({ type: 'object' }));
            vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
            expect(await runCli(['node', 'postpecker', 'check-spec', join(dir, 'after.json'), '--baseline', join(dir, 'before.json')])).toBe(1);
        }
        finally {
            rmSync(dir, { recursive: true, force: true });
        }
    });
});
//# sourceMappingURL=free-workflows.test.js.map