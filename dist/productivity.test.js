import { mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { RequestDefinitionSchema } from './contracts/index.js';
import { applyImportSetup, ImportSetupSchema } from './engines/import-export/setup.js';
import { getRequestChanges } from './engines/import-export/change-impact.js';
import { resolveAccessIdentities } from './engines/security/access-control.js';
import { watchCollectionFiles } from './engines/collection-runner/watch.js';
const variable = (key, value) => ({ id: key, key, value, enabled: true, isSecret: true });
describe('developer productivity invariants', () => {
    it('validates import variable names and removes stale secret references without mutating source values', () => {
        const source = [{ ...variable('token', ''), secretRef: 'stale-reference' }];
        const result = applyImportSetup(source, [{ key: 'token', value: 'new-secret', isSecret: true }]);
        expect(result[0]).toMatchObject({ value: 'new-secret', isSecret: true, enabled: true });
        expect(result[0]).not.toHaveProperty('secretRef');
        expect(source[0]?.value).toBe('');
        expect(() => applyImportSetup(source, [{ key: 'other', value: 'bad', isSecret: false }])).toThrow('not referenced');
        expect(ImportSetupSchema.safeParse([{ key: 'token', value: 'a' }, { key: 'token', value: 'b' }]).success).toBe(false);
    });
    it('ignores regenerated field identifiers in OpenAPI comparisons while detecting changed values', () => {
        const before = RequestDefinitionSchema.parse({ id: 'req', workspaceId: 'ws', collectionId: 'col', name: 'Request', headers: [{ id: 'a', key: 'Accept', value: 'application/json' }] });
        const after = { ...before, headers: before.headers.map((header) => ({ ...header, id: 'regenerated' })) };
        expect(getRequestChanges(before, after)).toEqual([]);
        expect(getRequestChanges(before, { ...after, headers: after.headers.map((header) => ({ ...header, value: 'text/plain' })) })).toEqual(['headers']);
    });
    it('resolves identity references using enabled environment values and fails closed for missing credentials', () => {
        const identity = { name: 'Owner', token: '', tokenVariable: 'token', expected: 'allow' };
        expect(resolveAccessIdentities([identity], { collection: [variable('token', 'collection-secret')], environment: [variable('token', 'environment-secret')] })[0]?.token).toBe('environment-secret');
        expect(() => resolveAccessIdentities([identity], {})).toThrow('Configure a valid bearer');
        expect(() => resolveAccessIdentities([identity], { environment: [variable('token', 'Bearer accidental-prefix')] })).toThrow();
    });
    it('watches atomic replacements, coalesces edits and stops without overlapping runs', async () => {
        const directory = mkdtempSync(join(tmpdir(), 'silkkite-watch-'));
        const file = join(directory, 'collection.json');
        writeFileSync(file, '{}');
        const controller = new AbortController();
        let active = 0;
        let maxActive = 0;
        let runs = 0;
        const waitFor = async (predicate) => { for (let i = 0; i < 100; i++) {
            if (predicate())
                return;
            await new Promise((resolve) => setTimeout(resolve, 20));
        } throw new Error('Watch did not react'); };
        const watching = watchCollectionFiles([file], async () => { active++; maxActive = Math.max(active, maxActive); runs++; await new Promise((resolve) => setTimeout(resolve, 300)); active--; }, controller.signal);
        try {
            await waitFor(() => runs === 1);
            writeFileSync(join(directory, 'replacement'), '{"changed":true}');
            renameSync(join(directory, 'replacement'), file);
            await waitFor(() => runs >= 2);
            controller.abort();
            await watching;
            expect(maxActive).toBe(1);
            expect(active).toBe(0);
        }
        finally {
            controller.abort();
            await watching;
            rmSync(directory, { recursive: true, force: true });
        }
    });
});
//# sourceMappingURL=productivity.test.js.map