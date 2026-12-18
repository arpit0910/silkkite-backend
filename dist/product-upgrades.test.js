import 'reflect-metadata';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { ControlPlaneStore } from './storage/control-plane-store.js';
import { WorkspaceController } from './modules/workspace.controller.js';
import { CollectionSchema, RequestDefinitionSchema, WorkspaceSchema } from './contracts/index.js';
import { reviewSpecChanges } from './engines/enterprise-connectors/spec-review.js';
import { AiDiagnosticsSchema, diagnoseRequest } from './engines/p9-enterprise/ai-diagnostics.js';
import { generateAiArtifact } from './engines/p9-enterprise/index.js';
const stores = [];
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); for (const store of stores.splice(0))
    store.onModuleDestroy(); });
const spec = (paths) => JSON.stringify({ openapi: '3.1.0', info: { title: 'Orders', version: '1.0.0' }, servers: [{ url: 'http://localhost:3000' }], paths });
const operation = { responses: { '200': { description: 'Success' } } };
function fixture(path = ':memory:') {
    const store = new ControlPlaneStore(path);
    stores.push(store);
    const users = ['a', 'b'].map(id => ({ authUser: { userId: id, email: `${id}@example.com`, organisationId: `org-${id}`, role: 'OWNER', displayName: id }, headers: {} }));
    for (const [index, id] of ['a', 'b'].entries()) {
        store.ensureOrg({ id: `org-${id}`, name: id, slug: id, createdAt: new Date().toISOString() }, users[index].authUser);
        store.sqlite.upsertWorkspace(WorkspaceSchema.parse({ id: `ws-${id}`, organisationId: `org-${id}`, projectId: id, name: id }));
        store.sqlite.saveCollection(CollectionSchema.parse({ id: `col-${id}`, workspaceId: `ws-${id}`, name: id, variables: [{ id: 'secret', key: 'apiToken', value: 'secret-sentinel', isSecret: true, enabled: true }] }));
    }
    return { store, a: users[0], b: users[1], controller: new WorkspaceController(store) };
}
describe('spec design review, diagnostics and catalog templates', () => {
    it('flags removed endpoints and required shared parameters while distinguishing additions', () => {
        const before = spec({ '/items': { get: operation }, '/old': { get: operation } });
        const after = spec({ '/items': { parameters: [{ name: 'tenant', in: 'header', required: true, schema: { type: 'string' } }], get: operation }, '/new': { post: operation } });
        const review = reviewSpecChanges(before, after);
        expect(review.comparable).toBe(true);
        expect(review.changes).toEqual(expect.arrayContaining([
            expect.objectContaining({ endpoint: 'GET /old', kind: 'removed', attention: true }),
            expect.objectContaining({ endpoint: 'GET /items', kind: 'changed', attention: true, details: expect.arrayContaining([expect.stringContaining('tenant')]) }),
            expect.objectContaining({ endpoint: 'POST /new', kind: 'added', attention: false }),
        ]));
        expect(reviewSpecChanges(before, before).changes).toEqual([]);
        expect(reviewSpecChanges(before, 'not a valid spec').comparable).toBe(false);
    });
    it('scopes reviews and rejects stale saves and invalid collection creation', () => {
        const { controller, a, b, store } = fixture();
        const saved = controller.createSpec(a, { workspaceId: 'ws-a', name: 'Design', content: spec({ '/items': { get: operation } }) });
        expect(() => controller.reviewSpec(b, saved.id, { content: saved.content })).toThrow();
        controller.updateSpec(a, saved.id, { content: saved.content, expectedVersion: 1 });
        expect(() => controller.updateSpec(a, saved.id, { content: 'stale', expectedVersion: 1 })).toThrow(/changed on the server/);
        expect(store.sqlite.getApiSpec(saved.id)?.version).toBe(2);
        controller.updateSpec(a, saved.id, { content: 'invalid document', expectedVersion: 2 });
        expect(() => controller.syncSpecToCollection(a, saved.id)).toThrow(/validation/);
    });
    it('persists publications across restart, updates request counts and hides values in tenant-scoped previews', () => {
        const dir = mkdtempSync(join(tmpdir(), 'silkkite-catalog-'));
        try {
            const path = join(dir, 'db.sqlite');
            const { controller, a, b, store } = fixture(path);
            controller.publishToCatalog(a, 'col-a');
            controller.publishToCatalog(a, 'col-a');
            store.sqlite.saveRequest(RequestDefinitionSchema.parse({ id: 'r', workspaceId: 'ws-a', collectionId: 'col-a', name: 'Health', urlTemplate: 'http://localhost:3000/health', headers: [{ id: 'h', key: 'Authorization', value: 'secret-sentinel', enabled: true }] }));
            expect(controller.listCatalog(a).items).toHaveLength(1);
            expect(controller.listCatalog(a).items[0]?.requestCount).toBe(1);
            expect(controller.listCatalog(b).items).toEqual([]);
            expect(() => controller.previewCatalog(b, 'col-a')).toThrow();
            expect(JSON.stringify(controller.previewCatalog(a, 'col-a'))).not.toContain('secret-sentinel');
            store.onModuleDestroy();
            stores.splice(stores.indexOf(store), 1);
            const reopened = new ControlPlaneStore(path);
            stores.push(reopened);
            const next = new WorkspaceController(reopened);
            expect(next.listCatalog(a).items).toHaveLength(1);
            expect(() => next.unpublishCatalog(b, 'col-a')).toThrow();
            expect(next.unpublishCatalog(a, 'col-a').deleted).toBe(true);
            expect(next.listCatalog(a).items).toEqual([]);
            // Additive migration remains readable by the previous schema's queries.
            const legacy = new DatabaseSync(path);
            expect(legacy.prepare('SELECT name FROM collections WHERE id = ?').get('col-a')).toBeTruthy();
            legacy.close();
        }
        finally {
            for (const store of stores.splice(0))
                store.onModuleDestroy();
            rmSync(dir, { recursive: true, force: true });
        }
    });
    it('upgrades a version-15 database without changing collections and remains restart-safe', () => {
        const dir = mkdtempSync(join(tmpdir(), 'silkkite-catalog-upgrade-'));
        try {
            const path = join(dir, 'db.sqlite');
            const { store } = fixture(path);
            store.onModuleDestroy();
            stores.splice(stores.indexOf(store), 1);
            const old = new DatabaseSync(path);
            old.exec('DROP TABLE captured_email_attachments; DROP TABLE captured_emails; DROP TABLE email_inboxes; DROP TABLE monitor_targets; ALTER TABLE monitors DROP COLUMN version; ALTER TABLE monitors DROP COLUMN notify_email; DROP TABLE user_sidebar_preferences; DROP TABLE catalog_publications; DROP TABLE design_rules; DROP TABLE catalog_imports; DROP TABLE managed_secrets; DROP TABLE organisation_audit; DROP TABLE spec_baselines; DROP TABLE collection_reviews; DROP TABLE monitor_policies; DROP TABLE monitor_samples; DELETE FROM schema_migrations WHERE version >= 16');
            old.close();
            for (let index = 0; index < 2; index++) {
                const next = new ControlPlaneStore(path);
                expect(next.sqlite.getCollection('col-a')?.variables[0]?.value).toBe('secret-sentinel');
                expect(next.sqlite.listCatalogEntries('org-a')).toEqual([]);
                next.onModuleDestroy();
            }
        }
        finally {
            rmSync(dir, { recursive: true, force: true });
        }
    });
    it('converts document formats without changing the API design', () => {
        const { controller } = fixture();
        const content = spec({ '/items': { get: operation } });
        const yaml = controller.formatSpec({ content, format: 'yaml' });
        expect(yaml.content).toContain('openapi: 3.1.0');
        expect(JSON.parse(controller.formatSpec({ content: yaml.content, format: 'json' }).content)).toEqual(JSON.parse(content));
    });
    it.each([
        [{ errorCode: 'SSRF_BLOCKED_IP', errorCategory: 'policy_blocked', localTarget: true }, 'Local Agent'],
        [{ errorCode: 'CERT_HAS_EXPIRED', errorCategory: 'tls' }, 'certificate'],
        [{ statusCode: 401, hasAuth: false }, 'Configure authentication'],
        [{ statusCode: 429 }, 'Retry-After'],
        [{ failedAssertions: 2, statusCode: 200 }, '2 response assertions'],
    ])('gives an evidence-based recovery path for %j', (patch, expected) => {
        const context = AiDiagnosticsSchema.parse({ method: 'GET', executionMode: 'backend-runner', statusCode: null, localTarget: false, hasAuth: true, verifyTls: true, timeoutMs: 30000, totalMs: 10, failedAssertions: 0, ...patch, headers: 'secret-sentinel', body: 'secret-sentinel' });
        expect(diagnoseRequest(context)).toContain(expected);
        expect(JSON.stringify(context)).not.toContain('secret-sentinel');
    });
    it('discloses model failure and uses diagnostic rules without exposing provider bodies or keys', async () => {
        vi.stubEnv('AI_API_KEY', '');
        const send = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('secret-provider-body', { status: 503 }));
        const result = await generateAiArtifact({ mode: 'debug', prompt: 'Help diagnose', apiKey: 'secret-api-key', diagnostics: AiDiagnosticsSchema.parse({ method: 'GET', executionMode: 'local-agent', statusCode: 404, localTarget: true, hasAuth: false, verifyTls: true, timeoutMs: 30000, totalMs: 8, failedAssertions: 0 }) });
        expect(result).toMatchObject({ provider: 'builtin', warning: expect.stringContaining('did not return a usable result') });
        expect(result.output).toContain('requested route');
        expect(JSON.stringify(result)).not.toContain('secret-');
        expect(send.mock.calls[0]?.[1]).toMatchObject({ signal: expect.any(AbortSignal), redirect: 'error' });
    });
});
//# sourceMappingURL=product-upgrades.test.js.map