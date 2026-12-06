import http from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { RequestDefinitionSchema } from './contracts/index.js';
import { AccessControlInputSchema, runAccessControlChecks } from './engines/security/access-control.js';
describe('bearer access-control checks (real HTTP)', () => {
    let server;
    let target;
    const seen = [];
    const identities = [
        { name: 'Owner', token: 'owner-secret', expected: 'allow' },
        { name: 'Other tenant', token: 'other-secret', expected: 'deny' },
        { name: 'Guest', token: '', expected: 'deny' },
    ];
    beforeAll(async () => {
        server = http.createServer((req, res) => {
            seen.push({ path: req.url ?? '', auth: req.headers.authorization, cookie: req.headers.cookie, custom: req.headers['x-api-key'] });
            res.setHeader('content-type', 'application/json');
            res.setHeader('set-cookie', 'session=owner-secret');
            if (req.url === '/redirect') {
                res.writeHead(302, { location: `${target}/leak` });
                res.end();
                return;
            }
            if (req.url === '/error') {
                res.writeHead(500);
                res.end('owner-secret');
                return;
            }
            if (req.url === '/missing') {
                res.writeHead(404);
                res.end();
                return;
            }
            const allowed = req.headers.authorization === 'Bearer owner-secret' || req.url === '/vulnerable';
            res.writeHead(allowed ? 200 : 403);
            res.end('{"private":"owner-secret"}');
        });
        await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
        target = `http://127.0.0.1:${server.address().port}`;
    });
    afterAll(async () => { if (server)
        await new Promise((resolve) => server.close(() => resolve())); });
    const run = (path, extra = {}) => runAccessControlChecks({
        request: RequestDefinitionSchema.parse({
            id: 'request', workspaceId: 'ws', collectionId: 'col', name: 'Invoice', urlTemplate: `${target}${path}`,
            auth: { type: 'bearer', token: 'saved-secret' },
            headers: [{ id: 'cookie', key: 'Cookie', value: 'session=saved-secret' }, { id: 'key', key: 'X-API-Key', value: 'saved-secret' }],
            scripts: { preRequest: { code: `pm.sendRequest('${target}/script-leak');` } },
            settings: { retryCount: 3 },
        }),
        identities, scopes: {}, signal: new AbortController().signal, allowUrlHost: () => { }, ...extra,
    });
    it('isolates identities, ignores saved credentials/scripts, and returns no credentials or bodies', async () => {
        seen.length = 0;
        const report = await run('/invoice');
        expect(report.results.map((r) => r.outcome)).toEqual(['passed', 'passed', 'passed']);
        expect(seen).toEqual([
            { path: '/invoice', auth: 'Bearer owner-secret', cookie: undefined, custom: undefined },
            { path: '/invoice', auth: 'Bearer other-secret', cookie: undefined, custom: undefined },
            { path: '/invoice', auth: undefined, cookie: undefined, custom: undefined },
        ]);
        expect(JSON.stringify(report)).not.toMatch(/owner-secret|other-secret|saved-secret|private/);
    });
    it('flags unexpected access after establishing an allowed baseline even when supplied last', async () => {
        const report = await run('/vulnerable', { identities: [...identities].reverse() });
        expect(report.results[0]).toMatchObject({ identity: 'Owner', outcome: 'passed' });
        expect(report.results.slice(1).map((r) => r.outcome)).toEqual(['failed', 'failed']);
    });
    it('keeps redirects, missing resources and server errors inconclusive without retries or redirect hops', async () => {
        for (const path of ['/redirect', '/missing', '/error']) {
            seen.length = 0;
            const report = await run(path);
            expect(report.results.every((r) => r.outcome === 'inconclusive')).toBe(true);
            expect(seen).toHaveLength(3);
            expect(seen.every((r) => r.path === path)).toBe(true);
        }
    });
    it('does not pass denials when the allowed baseline credentials are invalid', async () => {
        const report = await run('/invoice', { identities: identities.map((i) => i.expected === 'allow' ? { ...i, token: 'invalid' } : i) });
        expect(report.results.map((r) => r.outcome)).toEqual(['failed', 'inconclusive', 'inconclusive']);
    });
    it('enforces egress policy and rejects embedded credentials before sending a request', async () => {
        seen.length = 0;
        const blocked = await run('/invoice', { allowUrlHost: () => { throw new Error('blocked'); } });
        expect(blocked.results.every((r) => r.outcome === 'inconclusive')).toBe(true);
        const credentials = await run('/invoice?api_key=secret');
        expect(credentials.results[0]?.message).toContain('Remove URL credentials');
        expect(seen).toHaveLength(0);
    });
    it('honours pre-cancellation and validates bounded authorised input', async () => {
        const controller = new AbortController();
        controller.abort();
        expect((await run('/invoice', { signal: controller.signal })).results).toEqual([]);
        const input = { requestId: 'request', authorized: true, identities };
        expect(AccessControlInputSchema.safeParse(input).success).toBe(true);
        for (const invalid of [
            { ...input, authorized: false }, { ...input, identities: Array(7).fill(identities[0]) },
            { ...input, identities: identities.map((i) => ({ ...i, expected: 'deny' })) },
            { ...input, identities: identities.map((i) => ({ ...i, token: 'Bearer accidental-prefix' })) },
            { ...input, identities: [identities[0], identities[0]] },
        ])
            expect(AccessControlInputSchema.safeParse(invalid).success).toBe(false);
    });
});
//# sourceMappingURL=access-control.test.js.map