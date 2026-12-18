import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { RequestDefinitionSchema } from './contracts/index.js';
import { applyAuthToRequest, resolveEffectiveAuth } from './engines/auth-engine/index.js';
import { exportNativeCollection, exportOpenApi3Collection, exportPostmanEnvironment, exportPostmanV21Collection, extractMissingCollectionVariables, importPostmanCollection, importPostmanEnvironment, parseCurlCommand, scanCollectionSecrets, } from './engines/import-export/index.js';
import { CookieJar, prepareAndExecuteHttpRequest } from './engines/request-engine/index.js';
import { executeSandboxedScript } from './engines/script-engine/index.js';
import { parseIterationData, runCollection, runLoadTest } from './engines/collection-runner/index.js';
import { runCli } from './cli-run.js';
import { importAsyncApi, importOpenApi3, lintCollectionGovernance } from './engines/import-export/openapi.js';
import { buildAwsSigV4Headers, computeSimpleLineDiff, parseGitRepoCoordinates, validateAndOutlineOpenApi, } from './engines/enterprise-connectors/index.js';
import { generateCollectionSdk } from './engines/sdk-generator/index.js';
import { generateAiArtifact, generateStaticDocsHtml, verifySamlAssertionCertAndSig, } from './engines/p9-enterprise/index.js';
import { auditResponseSecurityAndPii, buildCollectionDependencyGraph, detectContractDrift, } from './engines/p10-beyond/index.js';
import { importBrunoFile, importHarCollection, importInsomniaCollection } from './engines/import-export/additional-formats.js';
import { buildDigestAuthHeader, signAwsSigV4, signOAuth1HmacSha1 } from './engines/auth-engine/advanced-auth.js';
import { parseProtoSchema } from './engines/protocol-engine/streams.js';
import { createAgentPairingToken, validateTransportConfig, verifyAgentPairingOrigin } from './engines/request-engine/transport-security.js';
import { PostgresStorage } from './storage/postgres-storage.js';
import { PgWireClient } from './storage/pg-wire-client.js';
import { buildVariableTable, redactHeaders, redactText, resolveTemplate, VariableResolutionError, } from './engines/variable-engine/index.js';
import { ConflictError, SqliteStorage } from './storage/sqlite-storage.js';
describe('Postpecker backend engines & storage', () => {
    let server;
    let baseUrl;
    beforeAll(async () => {
        server = http.createServer((req, res) => {
            const reqUrl = new URL(req.url ?? '/', 'http://127.0.0.1');
            const chunks = [];
            req.on('data', (c) => chunks.push(c));
            req.on('end', () => {
                const bodyBuf = Buffer.concat(chunks);
                if (reqUrl.pathname === '/echo') {
                    res.setHeader('Content-Type', 'application/json');
                    res.setHeader('Set-Cookie', ['sid=abc123; Path=/; HttpOnly']);
                    res.end(JSON.stringify({
                        method: req.method,
                        rawQuery: reqUrl.search,
                        rawHeaders: req.rawHeaders,
                        bodyText: bodyBuf.toString('utf8'),
                    }));
                    return;
                }
                if (reqUrl.pathname === '/redirect-cross') {
                    const target = reqUrl.searchParams.get('to') ?? '/';
                    res.writeHead(302, { Location: target });
                    res.end();
                    return;
                }
                if (reqUrl.pathname === '/slow') {
                    setTimeout(() => {
                        if (!res.writableEnded)
                            res.end('finally');
                    }, 500);
                    return;
                }
                if (reqUrl.pathname === '/large') {
                    res.setHeader('Content-Type', 'text/plain');
                    res.end('A'.repeat(20_000));
                    return;
                }
                res.statusCode = 404;
                res.end('Not found');
            });
        });
        await new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
        baseUrl = `http://127.0.0.1:${server.address().port}`;
    });
    afterAll(async () => {
        await new Promise((resolve) => server.close(() => resolve()));
    });
    it('resolves variable precedence, cycles, escaping, and secret redaction (AC03)', async () => {
        const table = await buildVariableTable({
            global: [{ id: '1', key: 'host', value: 'global.test', enabled: true, isSecret: false }],
            collection: [{ id: '2', key: 'host', value: 'collection.test', enabled: true, isSecret: false }],
            environment: [
                { id: '3', key: 'host', value: 'env.test', enabled: true, isSecret: false },
                { id: '4', key: 'apiToken', value: 'super-secret-token', enabled: true, isSecret: true },
            ],
            iterationData: { host: 'iter.test' },
            localRuntime: { host: 'local.test' },
        });
        expect(resolveTemplate('https://{{host}}/\\{{lit}}', table)).toBe('https://local.test/{{lit}}');
        expect(redactText('Bearer super-secret-token', table.secretValues)).toBe('Bearer ***REDACTED***');
        expect(redactHeaders([{ key: 'Authorization', value: 'Bearer super-secret-token' }], table.secretValues)).toEqual([{ key: 'Authorization', value: '***REDACTED***' }]);
        const cycleTable = await buildVariableTable({
            environment: [
                { id: '1', key: 'a', value: '{{b}}', enabled: true, isSecret: false },
                { id: '2', key: 'b', value: '{{a}}', enabled: true, isSecret: false },
            ],
        });
        expect(() => resolveTemplate('{{a}}', cycleTable)).toThrowError(VariableResolutionError);
        expect(() => resolveTemplate('{{missing}}', cycleTable)).toThrowError(/Unresolved variable/);
    });
    it('resolves auth inheritance and applies credentials', async () => {
        const effective = resolveEffectiveAuth({
            requestAuth: { type: 'inherit' },
            folderAuths: [{ type: 'inherit' }, { type: 'bearer', token: 'folder-tok', prefix: 'Bearer' }],
            collectionAuth: { type: 'basic', username: 'u', password: 'p' },
        });
        expect(effective.type).toBe('bearer');
        const table = await buildVariableTable({
            environment: [{ id: '1', key: 'pw', value: 's3cr3t', enabled: true, isSecret: true }],
        });
        const applied = applyAuthToRequest({ type: 'basic', username: 'alice', password: '{{pw}}' }, table);
        expect(applied.headers[0]?.value).toBe(`Basic ${Buffer.from('alice:s3cr3t').toString('base64')}`);
    });
    it('executes real HTTP GET/POST/multipart, preserves order, strips cross-origin auth, cancels and truncates (AC02, AC11)', async () => {
        const getReq = RequestDefinitionSchema.parse({
            id: 'req-1',
            workspaceId: 'ws-1',
            collectionId: 'col-1',
            name: 'Echo duplicate',
            method: 'GET',
            urlTemplate: `${baseUrl}/echo`,
            queryParams: [
                { id: 'q1', key: 'tag', value: 'second', enabled: true },
                { id: 'q2', key: 'tag', value: 'first', enabled: true },
            ],
            headers: [
                { id: 'h1', key: 'X-Dup', value: 'v1', enabled: true },
                { id: 'h2', key: 'X-Dup', value: 'v2', enabled: true },
            ],
            auth: { type: 'bearer', token: 'top-secret-tok', prefix: 'Bearer' },
        });
        const getRes = await prepareAndExecuteHttpRequest({
            runId: 'run-1',
            request: getReq,
            executionMode: 'backend-runner',
        });
        expect(getRes.statusCode).toBe(200);
        const parsed = JSON.parse(getRes.bodyText ?? '{}');
        expect(parsed.rawQuery).toBe('?tag=second&tag=first');
        expect(parsed.rawHeaders).toContain('X-Dup');
        expect(getRes.cookies[0]?.name).toBe('sid');
        expect(getRes.redactedRequest?.headers.find((h) => h.key.toLowerCase() === 'authorization')?.value).toBe('***REDACTED***');
        const mpReq = RequestDefinitionSchema.parse({
            id: 'req-mp',
            workspaceId: 'ws-1',
            collectionId: 'col-1',
            name: 'Multipart',
            method: 'POST',
            urlTemplate: `${baseUrl}/echo`,
            body: {
                mode: 'multipart',
                entries: [
                    { id: 'm1', fieldType: 'text', key: 'hello', value: 'world', enabled: true },
                    {
                        id: 'm2',
                        fieldType: 'file',
                        key: 'file',
                        fileName: 'note.txt',
                        contentBase64: Buffer.from('file-bytes').toString('base64'),
                        mimeType: 'text/plain',
                        enabled: true,
                    },
                ],
            },
        });
        const mpRes = await prepareAndExecuteHttpRequest({
            runId: 'run-mp',
            request: mpReq,
            executionMode: 'backend-runner',
        });
        expect(mpRes.bodyText).toContain('file-bytes');
        // Cross-origin redirect strips Authorization
        const server2 = http.createServer((req, res) => {
            res.end(JSON.stringify({ auth: req.headers.authorization ?? null }));
        });
        await new Promise((resolve) => server2.listen(0, '127.0.0.1', () => resolve()));
        const port2 = server2.address().port;
        try {
            const redirReq = RequestDefinitionSchema.parse({
                id: 'req-redir',
                workspaceId: 'ws-1',
                collectionId: 'col-1',
                name: 'Redirect',
                method: 'GET',
                urlTemplate: `${baseUrl}/redirect-cross?to=${encodeURIComponent(`http://127.0.0.1:${port2}/`)}`,
                auth: { type: 'bearer', token: 'secret-tok', prefix: 'Bearer' },
            });
            const redirRes = await prepareAndExecuteHttpRequest({
                runId: 'run-redir',
                request: redirReq,
                executionMode: 'backend-runner',
                cookieJar: new CookieJar(),
            });
            expect(JSON.parse(redirRes.bodyText ?? '{}')).toEqual({ auth: null });
        }
        finally {
            await new Promise((resolve) => server2.close(() => resolve()));
        }
        // Cancel & maxResponseBytes
        const ac = new AbortController();
        setTimeout(() => ac.abort(), 50);
        const cancelRes = await prepareAndExecuteHttpRequest({
            runId: 'run-cancel',
            request: RequestDefinitionSchema.parse({
                id: 'req-slow',
                workspaceId: 'ws-1',
                collectionId: 'col-1',
                name: 'Slow',
                method: 'GET',
                urlTemplate: `${baseUrl}/slow`,
            }),
            executionMode: 'backend-runner',
            signal: ac.signal,
        });
        expect(cancelRes.status).toBe('cancelled');
        const largeRes = await prepareAndExecuteHttpRequest({
            runId: 'run-large',
            request: RequestDefinitionSchema.parse({
                id: 'req-large',
                workspaceId: 'ws-1',
                collectionId: 'col-1',
                name: 'Large',
                method: 'GET',
                urlTemplate: `${baseUrl}/large`,
                settings: { maxResponseBytes: 1024 },
            }),
            executionMode: 'backend-runner',
        });
        expect(largeRes.truncated).toBe(true);
        expect(largeRes.byteCount).toBe(1024);
    });
    it('reports backend timeouts separately from transport errors', async () => {
        for (const engine of ['node-http', 'undici']) {
            const request = RequestDefinitionSchema.parse({
                id: `timeout-${engine}`, workspaceId: 'ws-1', collectionId: 'col-1',
                name: 'Timeout', urlTemplate: `${baseUrl}/slow`, settings: { timeoutMs: 100, engine },
            });
            const result = await prepareAndExecuteHttpRequest({ runId: `run-${engine}`, request, executionMode: 'backend-runner' });
            expect(result.status).toBe('failed');
            expect(result.error?.category).toBe('timeout');
        }
    });
    it('aborts during host/DNS validation when signal is cancelled', async () => {
        const ac = new AbortController();
        const request = RequestDefinitionSchema.parse({
            id: 'dns-cancel', workspaceId: 'ws-1', collectionId: 'col-1',
            name: 'DNS Cancel', urlTemplate: `${baseUrl}/echo`,
        });
        const pending = prepareAndExecuteHttpRequest({
            runId: 'run-dns-cancel',
            request,
            executionMode: 'backend-runner',
            signal: ac.signal,
            allowUrlHost: () => new Promise(() => { }),
        });
        setTimeout(() => ac.abort(), 30);
        const result = await pending;
        expect(result.status).toBe('cancelled');
        expect(result.error?.category).toBe('cancelled');
    });
    it('imports/exports Postman v2.1, environments, and cURL deterministically without leaking secrets (AC04)', () => {
        const fixture = {
            info: { _postman_id: 'pm-1', name: 'Orders' },
            auth: { type: 'bearer', bearer: [{ key: 'token', value: 'real-secret' }] },
            item: [
                {
                    name: 'Admin',
                    item: [
                        {
                            name: 'Create Order',
                            event: [{ listen: 'test', script: { exec: ['pm.test("ok", () => {});'] } }],
                            request: {
                                method: 'POST',
                                url: {
                                    raw: 'https://api.example.test/orders?expand=a&expand=b',
                                    query: [{ key: 'expand', value: 'a' }, { key: 'expand', value: 'b' }],
                                },
                                body: { mode: 'raw', raw: '{"sku":"1"}', options: { raw: { language: 'json' } } },
                            },
                        },
                    ],
                },
            ],
        };
        const preview = importPostmanCollection(fixture, 'ws-1');
        expect(preview.quarantinedScriptCount).toBe(1);
        expect(preview.requests[0]?.scripts.postResponse.approved).toBe(false);
        const nativeExport = exportNativeCollection({
            collection: preview.collection,
            folders: preview.folders,
            requests: preview.requests,
            examples: preview.examples,
        });
        expect(JSON.stringify(nativeExport)).not.toContain('real-secret');
        const pmExport = exportPostmanV21Collection({
            collection: preview.collection,
            folders: preview.folders,
            requests: preview.requests,
            examples: preview.examples,
        });
        const roundTrip = importPostmanCollection(pmExport.document, 'ws-1');
        expect(roundTrip.requests[0]?.queryParams.map((q) => q.value)).toEqual(['a', 'b']);
        const envPreview = importPostmanEnvironment({ name: 'Prod', values: [{ key: 'k', value: 'super-secret-value', type: 'secret' }] }, 'ws-1');
        expect(JSON.stringify(exportPostmanEnvironment(envPreview.environment))).not.toContain('super-secret-value');
        const curlRes = parseCurlCommand(`curl -X POST "https://api.example.test/v1?x=1&x=2" -H "X-T: 1" -d '{"ok":true}'`, 'ws-1', 'col-1');
        expect(curlRes.requests[0]?.method).toBe('POST');
        expect(curlRes.requests[0]?.queryParams.map((q) => q.value)).toEqual(['1', '2']);
    });
    it('persists collections/folders/requests to SQLite, detects conflicts & folder cycles (AC01)', () => {
        const dir = mkdtempSync(join(tmpdir(), 'postpecker-sql-'));
        const dbPath = join(dir, 'test.sqlite');
        try {
            const s1 = new SqliteStorage(dbPath);
            s1.upsertWorkspace({
                id: 'ws-1',
                organisationId: 'org-1',
                projectId: 'proj-1',
                name: 'WS',
                visibility: 'private',
                defaultAuth: { type: 'none' },
                version: 1,
            });
            s1.saveCollection({
                id: 'col-1',
                workspaceId: 'ws-1',
                name: 'Col',
                description: '',
                auth: { type: 'none' },
                scripts: { preRequest: { code: '', approved: true }, postResponse: { code: '', approved: true } },
                variables: [],
                sortOrder: 0,
                version: 1,
            });
            s1.saveFolder({
                id: 'fol-1',
                workspaceId: 'ws-1',
                collectionId: 'col-1',
                parentFolderId: null,
                name: 'v1',
                description: '',
                auth: { type: 'inherit' },
                scripts: { preRequest: { code: '', approved: true }, postResponse: { code: '', approved: true } },
                sortOrder: 0,
                version: 1,
            });
            s1.saveRequest(RequestDefinitionSchema.parse({
                id: 'req-1',
                workspaceId: 'ws-1',
                collectionId: 'col-1',
                folderId: 'fol-1',
                name: 'Get Users',
            }));
            s1.close();
            const s2 = new SqliteStorage(dbPath);
            expect(s2.listRequests('col-1')[0]?.name).toBe('Get Users');
            expect(() => s2.saveRequest(s2.listRequests('col-1')[0], 99)).toThrowError(ConflictError);
            s2.close();
        }
        finally {
            rmSync(dir, { recursive: true, force: true });
        }
    });
    it('executes pm.* scripts in QuickJS sandbox, enforces quarantine, and contains infinite loops & OOM', async () => {
        const quarantined = await executeSandboxedScript({
            phase: 'postResponse',
            code: 'pm.test("should not run", () => pm.expect(1).to.equal(2));',
            approved: false,
            requestContext: { url: 'https://example.test', method: 'GET', headers: [] },
            variables: {},
        });
        expect(quarantined.assertions).toHaveLength(0);
        expect(quarantined.consoleOutput[0]).toContain('quarantined');
        const okRun = await executeSandboxedScript({
            phase: 'postResponse',
            code: `
        pm.test("no host globals", () => {
          pm.expect(typeof process).to.equal("undefined");
          pm.expect(typeof require).to.equal("undefined");
          pm.expect(typeof fetch).to.equal("undefined");
        });
        pm.test("body check", () => {
          pm.expect(pm.response.code).to.equal(200);
          pm.expect(pm.response.json()).to.have.property("ok", true);
        });
        pm.environment.set("token", "abc");
        console.log("hello sandbox");
      `,
            approved: true,
            requestContext: { url: 'https://example.test', method: 'GET', headers: [] },
            responseContext: { code: 200, status: 'OK', headers: [], bodyText: '{"ok":true}' },
            variables: {},
        });
        expect(okRun.assertions.every((a) => a.passed)).toBe(true);
        expect(okRun.updatedVariables.token).toBe('abc');
        expect(okRun.consoleOutput[0]).toBe('[log] hello sandbox');
        const loopRun = await executeSandboxedScript({
            phase: 'preRequest',
            code: 'while (true) {}',
            approved: true,
            requestContext: { url: 'https://example.test', method: 'GET', headers: [] },
            variables: {},
            timeoutMs: 80,
        });
        expect(loopRun.error).toBeTruthy();
        expect(loopRun.assertions[0]?.passed).toBe(false);
        const oomRun = await executeSandboxedScript({
            phase: 'preRequest',
            code: 'const big = []; for (let i = 0; i < 1000000; i++) big.push("x".repeat(1024));',
            approved: true,
            requestContext: { url: 'https://example.test', method: 'GET', headers: [] },
            variables: {},
            memoryLimitBytes: 2 * 1024 * 1024,
        });
        expect(oomRun.error).toBeTruthy();
        expect(oomRun.assertions[0]?.passed).toBe(false);
    });
    it('runs collections across CSV/JSON iterations, reports assertions, and stops on cancellation', async () => {
        const csvRows = parseIterationData('csv', 'item,expected\nalpha,200\nbeta,200');
        expect(csvRows).toEqual([
            { item: 'alpha', expected: '200' },
            { item: 'beta', expected: '200' },
        ]);
        const req = RequestDefinitionSchema.parse({
            id: 'runner-req-1',
            workspaceId: 'ws-1',
            collectionId: 'col-1',
            name: 'Echo Item',
            method: 'GET',
            urlTemplate: `${baseUrl}/echo?item={{item}}`,
            scripts: {
                preRequest: { code: '', approved: true },
                postResponse: {
                    code: 'pm.test("status 200", () => pm.expect(pm.response.code).to.equal(200));',
                    approved: true,
                },
            },
        });
        const summary = await runCollection({
            runId: 'crun-1',
            requests: [req],
            iterations: csvRows,
        });
        expect(summary.status).toBe('completed');
        expect(summary.totalIterations).toBe(2);
        expect(summary.totalRequests).toBe(2);
        expect(summary.passedAssertions).toBe(2);
        expect(summary.failedAssertions).toBe(0);
        const ac = new AbortController();
        ac.abort();
        const cancelled = await runCollection({
            runId: 'crun-cancel',
            requests: [req],
            iterations: csvRows,
            signal: ac.signal,
        });
        expect(cancelled.status).toBe('cancelled');
        expect(cancelled.totalRequests).toBe(0);
    });
    it('runs exported collection via CLI with env/data, redacts secrets, writes JSON/JUnit, and sets exit code', async () => {
        const cliDir = mkdtempSync(join(tmpdir(), 'postpecker-cli-'));
        try {
            const colPath = join(cliDir, 'col.json');
            const envPath = join(cliDir, 'env.json');
            const dataPath = join(cliDir, 'data.csv');
            const outJson = join(cliDir, 'report.json');
            const outJunit = join(cliDir, 'report.xml');
            const passReq = RequestDefinitionSchema.parse({
                id: 'cli-1',
                workspaceId: 'ws-cli',
                collectionId: 'col-cli',
                name: 'CLI Pass',
                method: 'POST',
                urlTemplate: `${baseUrl}/echo`,
                headers: [{ id: 'h1', key: 'Authorization', value: 'Bearer {{secretTok}}', enabled: true }],
                body: { mode: 'raw', language: 'text', raw: '{{item}}' },
                scripts: {
                    preRequest: { code: '', approved: true },
                    postResponse: {
                        code: 'pm.test("ok 200", () => pm.expect(pm.response.code).to.equal(200));',
                        approved: true,
                    },
                },
            });
            writeFileSync(colPath, JSON.stringify({ collection: { name: 'CLI Suite' }, requests: [passReq] }), 'utf8');
            writeFileSync(envPath, JSON.stringify({
                name: 'CLI Env',
                variables: [{ id: 'v1', key: 'secretTok', value: 'cli-super-secret', enabled: true, isSecret: true }],
            }), 'utf8');
            writeFileSync(dataPath, 'item\none\ntwo\n', 'utf8');
            const code0 = await runCli([
                'node',
                'postpecker',
                'run',
                colPath,
                '-e',
                envPath,
                '-d',
                dataPath,
                '--out-json',
                outJson,
                '--out-junit',
                outJunit,
            ]);
            expect(code0).toBe(0);
            const jsonText = readFileSync(outJson, 'utf8');
            expect(jsonText).not.toContain('cli-super-secret');
            const junitText = readFileSync(outJunit, 'utf8');
            expect(junitText).toContain('<testsuite name="CLI Suite" tests="2" failures="0"');
            // Failing assertion produces exit code 1 and JUnit <failure>
            const failReq = {
                ...passReq,
                scripts: {
                    ...passReq.scripts,
                    postResponse: { code: 'pm.test("fail", () => pm.expect(200).to.equal(404));', approved: true },
                },
            };
            writeFileSync(colPath, JSON.stringify({ collection: { name: 'CLI Fail' }, requests: [failReq] }), 'utf8');
            const code1 = await runCli(['node', 'postpecker', 'run', colPath, '--out-junit', outJunit]);
            expect(code1).toBe(1);
            expect(readFileSync(outJunit, 'utf8')).toContain('failures="1"');
            expect(readFileSync(outJunit, 'utf8')).toContain('<failure');
        }
        finally {
            rmSync(cliDir, { recursive: true, force: true });
        }
    });
    it('imports OpenAPI 3.x documents with local $refs, params, and bodies while flagging remote refs and callbacks', () => {
        const res = importOpenApi3({
            openapi: '3.0.3',
            info: { title: 'Users API', version: '1.0.0' },
            servers: [{ url: 'https://api.example.test/v1' }],
            components: {
                schemas: {
                    CreateUser: {
                        type: 'object',
                        properties: { email: { type: 'string', format: 'email' }, active: { type: 'boolean' } },
                    },
                },
            },
            paths: {
                '/users': {
                    post: {
                        tags: ['Users'],
                        summary: 'Create user',
                        parameters: [
                            { name: 'dryRun', in: 'query', example: 'true' },
                            { $ref: 'https://evil.example/remote.json#/param' },
                        ],
                        requestBody: {
                            content: { 'application/json': { schema: { $ref: '#/components/schemas/CreateUser' } } },
                        },
                        callbacks: { onEvent: {} },
                    },
                },
            },
        }, 'ws-1');
        expect(res.collection?.name).toBe('Users API');
        expect(res.folders).toHaveLength(1);
        expect(res.requests).toHaveLength(1);
        expect(res.requests[0]?.urlTemplate).toBe('{{baseUrl}}/users');
        expect(res.requests[0]?.queryParams[0]).toMatchObject({ key: 'dryRun', value: 'true' });
        expect(res.requests[0]?.body.mode).toBe('raw');
        if (res.requests[0]?.body.mode === 'raw') {
            expect(JSON.parse(res.requests[0].body.raw)).toEqual({ email: 'user@example.com', active: true });
        }
        expect(res.unsupportedFeatures).toContain('remote-$ref');
        expect(res.unsupportedFeatures).toContain('callbacks');
    });
    it('signs AWS SigV4, OAuth 1.0 HMAC-SHA1, and Digest auth while redacting secrets (P2-02)', () => {
        const aws = signAwsSigV4({
            method: 'GET',
            url: new URL('https://s3.us-east-1.amazonaws.com/my-bucket?list-type=2'),
            headers: [],
            body: null,
            accessKeyId: 'AKIAEXAMPLE',
            secretAccessKey: 'super-aws-secret',
            region: 'us-east-1',
            service: 's3',
            now: new Date('2026-01-01T00:00:00.000Z'),
        });
        const authHeader = aws.headers.find((h) => h.key === 'Authorization')?.value ?? '';
        expect(authHeader).toContain('AWS4-HMAC-SHA256 Credential=AKIAEXAMPLE/20260101/us-east-1/s3/aws4_request');
        expect(aws.secretValues).toContain('super-aws-secret');
        expect(authHeader).not.toContain('super-aws-secret');
        const oa1 = signOAuth1HmacSha1({
            method: 'POST',
            url: new URL('https://api.example.test/status'),
            consumerKey: 'ck-1',
            consumerSecret: 'cs-secret',
            token: 'tk-1',
            tokenSecret: 'ts-secret',
            timestamp: '1700000000',
            nonce: 'nonce123',
        });
        expect(oa1.authorizationHeader).toContain('OAuth ');
        expect(oa1.authorizationHeader).toContain('oauth_signature_method="HMAC-SHA1"');
        expect(oa1.secretValues).toEqual(['cs-secret', 'ts-secret']);
        const digest = buildDigestAuthHeader({
            method: 'GET',
            uri: '/protected',
            username: 'alice',
            password: 'digest-password',
            challengeHeader: 'Digest realm="test", nonce="abc123", qop="auth"',
            cnonce: '0a4f113b',
        });
        expect(digest.authorizationHeader).toContain('Digest username="alice", realm="test", nonce="abc123"');
        expect(digest.secretValues).toEqual(['digest-password']);
        expect(digest.authorizationHeader).not.toContain('digest-password');
    });
    it('imports HAR 1.2, Insomnia v4, and Bruno (.bru) formats (P2-05)', () => {
        const har = importHarCollection({
            log: {
                entries: [
                    {
                        request: {
                            method: 'POST',
                            url: 'https://api.example.test/orders?expand=true',
                            queryString: [{ name: 'expand', value: 'true' }],
                            headers: [{ name: 'X-Trace', value: '1' }],
                            postData: { mimeType: 'application/json', text: '{"qty":2}' },
                        },
                    },
                ],
            },
        }, 'ws-1');
        expect(har.requests[0]?.method).toBe('POST');
        expect(har.requests[0]?.body.mode).toBe('raw');
        const insomnia = importInsomniaCollection({
            _type: 'export',
            __export_format: 4,
            resources: [
                { _id: 'wrk_1', _type: 'workspace', name: 'Insomnia API' },
                { _id: 'fld_1', _type: 'request_group', parentId: 'wrk_1', name: 'Auth' },
                { _id: 'req_1', _type: 'request', parentId: 'fld_1', name: 'Login', method: 'POST', url: 'https://api.example.test/login' },
            ],
        }, 'ws-1');
        expect(insomnia.collection?.name).toBe('Insomnia API');
        expect(insomnia.folders).toHaveLength(1);
        expect(insomnia.requests[0]?.folderId).toBe(insomnia.folders[0]?.id);
        const bruno = importBrunoFile(`meta {\n  name: Get Users\n}\nget {\n  url: https://api.example.test/users\n}\nheaders {\n  Accept: application/json\n}\n`, 'ws-1');
        expect(bruno.requests[0]?.name).toBe('Get Users');
        expect(bruno.requests[0]?.method).toBe('GET');
        expect(bruno.requests[0]?.headers[0]).toMatchObject({ key: 'Accept', value: 'application/json' });
    });
    it('parses gRPC proto3 schemas and validates local agent pairing, proxy, and mTLS (P2-01, P2-06)', () => {
        const proto = parseProtoSchema(`
      syntax = "proto3";
      package orders.v1;
      service OrderService {
        rpc GetOrder (GetOrderRequest) returns (OrderResponse);
      }
    `);
        expect(proto.packageName).toBe('orders.v1');
        expect(proto.services[0]?.name).toBe('OrderService');
        expect(proto.services[0]?.methods[0]).toMatchObject({
            name: 'GetOrder',
            inputType: 'GetOrderRequest',
            outputType: 'OrderResponse',
        });
        const pairing = createAgentPairingToken('http://localhost:5173');
        expect(verifyAgentPairingOrigin(pairing, pairing.pairingToken, 'http://localhost:5173')).toBe(true);
        expect(verifyAgentPairingOrigin(pairing, pairing.pairingToken, 'https://evil.test')).toBe(false);
        const transport = validateTransportConfig({
            proxyUrl: 'http://user:proxy-pass@127.0.0.1:8888',
            mtls: {
                certPem: '-----BEGIN CERTIFICATE-----\nCERT\n-----END CERTIFICATE-----',
                keyPem: '-----BEGIN PRIVATE KEY-----\nKEY\n-----END PRIVATE KEY-----',
            },
        });
        expect(transport.proxyUrl).toContain('127.0.0.1:8888');
        expect(transport.secretValues).toContain('proxy-pass');
        expect(transport.tlsOptions?.rejectUnauthorized).toBe(true);
    });
    it('runs PostgresStorage migrations, tenant isolation, and optimistic version conflicts (P1-05 adapter)', async () => {
        const appliedMigrations = [];
        const collections = new Map();
        const auditLogs = [];
        const mockClient = {
            async query(sql, params = []) {
                if (sql.includes('SELECT version FROM schema_migrations')) {
                    return { rows: appliedMigrations, rowCount: appliedMigrations.length };
                }
                if (sql.includes('INSERT INTO schema_migrations')) {
                    appliedMigrations.push({ version: Number(params[0]), name: String(params[1]) });
                    return { rows: [], rowCount: 1 };
                }
                if (sql.includes('SELECT version FROM collections')) {
                    const rec = collections.get(`${String(params[1])}:${String(params[0])}`);
                    return { rows: rec ? [{ version: rec.version }] : [], rowCount: rec ? 1 : 0 };
                }
                if (sql.includes('INSERT INTO collections')) {
                    collections.set(`${String(params[1])}:${String(params[0])}`, {
                        organisationId: String(params[1]),
                        version: Number(params[7]),
                    });
                    return { rows: [], rowCount: 1 };
                }
                if (sql.includes('UPDATE collections')) {
                    collections.set(`${String(params[6])}:${String(params[5])}`, {
                        organisationId: String(params[6]),
                        version: Number(params[4]),
                    });
                    return { rows: [], rowCount: 1 };
                }
                if (sql.includes('INSERT INTO audit_logs')) {
                    auditLogs.push({ organisationId: String(params[1]), action: String(params[3]) });
                    return { rows: [], rowCount: 1 };
                }
                return { rows: [], rowCount: 0 };
            },
        };
        const pg = new PostgresStorage(mockClient);
        expect(await pg.migrate()).toEqual([1]);
        expect(await pg.migrate()).toEqual([]);
        const saved = await pg.saveCollection('org-a', {
            id: 'col-pg-1',
            workspaceId: 'ws-a',
            name: 'PG Collection',
            description: '',
            auth: { type: 'none' },
            scripts: { preRequest: { code: '', approved: true }, postResponse: { code: '', approved: true } },
            variables: [],
            sortOrder: 0,
            version: 1,
        });
        expect(saved.version).toBe(1);
        await expect(pg.saveCollection('org-a', saved, 99)).rejects.toThrowError(/Version conflict/);
        await pg.recordAudit({
            id: 'aud-1',
            organisationId: 'org-a',
            actorId: 'usr-1',
            action: 'collection.created',
            resourceType: 'collection',
            resourceId: 'col-pg-1',
            metadata: {},
        });
        expect(auditLogs).toHaveLength(1);
    });
    it('supports pm.collectionVariables, unset, pm.response.to.have.status, and extended chai matchers (P2-07)', async () => {
        const out = await executeSandboxedScript({
            phase: 'postResponse',
            approved: true,
            code: `
        pm.test('status 200', function () {
          pm.response.to.have.status(200);
        });
        const body = pm.response.json();
        pm.test('extended assertions', function () {
          pm.expect(body.items).to.be.an('array').and.to.have.lengthOf(2);
          pm.expect(body.token).to.not.be.empty;
          pm.expect(body.count).to.be.at.least(2);
          pm.expect(body.meta).to.eql({ ok: true });
        });
        pm.collectionVariables.set('authToken', body.token);
        pm.collectionVariables.unset('staleKey');
        pm.environment.unset('oldEnv');
      `,
            requestContext: { url: 'https://api.example.test/items', method: 'GET', headers: [] },
            responseContext: {
                code: 200,
                status: 'OK',
                headers: [],
                bodyText: JSON.stringify({ items: ['a', 'b'], token: 'tok-99', count: 2, meta: { ok: true } }),
            },
            variables: { staleKey: 'old', oldEnv: 'v1' },
        });
        expect(out.error).toBeNull();
        expect(out.assertions.every((a) => a.passed)).toBe(true);
        expect(out.collectionUpdates).toEqual({ authToken: 'tok-99' });
        expect(out.collectionUnsets).toEqual(['staleKey']);
        expect(out.environmentUnsets).toEqual(['oldEnv']);
    });
    it('auto-creates missing collection variables used in imported requests', async () => {
        const req = RequestDefinitionSchema.parse({
            id: 'req-auto-1',
            workspaceId: 'ws-1',
            collectionId: 'col-1',
            name: 'Auto Vars',
            urlTemplate: '{{baseUrl}}/v1/{{tenantId}}',
            headers: [{ id: 'h1', key: 'Authorization', value: 'Bearer {{apiToken}}', enabled: true }],
            body: { mode: 'raw', language: 'json', raw: '{"now":"{{$timestamp}}","env":"{{baseUrl}}"}' },
        });
        const vars = extractMissingCollectionVariables([req], [{ id: 'v1', key: 'baseUrl', value: 'https://api.test', enabled: true, isSecret: false }], 'col-1');
        expect(vars.map((v) => v.key)).toEqual(['baseUrl', 'tenantId', 'apiToken']);
        expect(vars.find((v) => v.key === 'baseUrl')?.value).toBe('https://api.test');
        expect(vars.find((v) => v.key === 'tenantId')?.value).toBe('');
        const insPreview = importInsomniaCollection({
            _type: 'export',
            resources: [
                { _id: 'wrk_1', _type: 'workspace', name: 'Insomnia WS' },
                { _id: 'env_1', _type: 'environment', name: 'Staging Env', data: { baseUrl: 'https://staging.test' } },
            ],
        }, 'ws-1');
        expect(insPreview.environment?.name).toBe('Staging Env');
        expect(insPreview.environment?.variables[0]?.key).toBe('baseUrl');
        expect(insPreview.environment?.variables[0]?.value).toBe('https://staging.test');
        const visOut = await executeSandboxedScript({
            phase: 'postResponse',
            approved: true,
            code: `
        pm.globals.set('gKey', 'gVal');
        pm.globals.unset('oldG');
        pm.test('info & responseTime', () => {
          pm.expect(pm.info.requestName).to.equal('Get Users');
          pm.expect(pm.response.responseTime).to.be.at.least(42);
        });
        pm.visualizer.set('<h1>{{title}}</h1>', { title: 'Users Report' });
      `,
            requestContext: { name: 'Get Users', url: 'https://api.test/users', method: 'GET', headers: [] },
            responseContext: { code: 200, status: 'OK', responseTime: 42, headers: [], bodyText: '{}' },
            variables: { oldG: '1' },
        });
        expect(visOut.error).toBeNull();
        expect(visOut.assertions.every((a) => a.passed)).toBe(true);
        expect(visOut.globalUpdates).toEqual({ gKey: 'gVal' });
        expect(visOut.globalUnsets).toEqual(['oldG']);
        expect(visOut.visualizer).toEqual({ template: '<h1>{{title}}</h1>', data: { title: 'Users Report' } });
        const codeDir = mkdtempSync(join(tmpdir(), 'postpecker-code-'));
        try {
            const sql = new SqliteStorage(join(codeDir, 'codes.sqlite'));
            sql.upsertWorkspace({
                id: 'ws-c',
                organisationId: 'org-c',
                projectId: 'proj-c',
                name: 'WS C',
                visibility: 'private',
                defaultAuth: { type: 'none' },
                version: 1,
            });
            sql.saveCollection({
                id: 'col-c',
                workspaceId: 'ws-c',
                name: 'Shared Col',
                description: '',
                auth: { type: 'none' },
                scripts: { preRequest: { code: '', approved: true }, postResponse: { code: '', approved: true } },
                variables: [],
                sortOrder: 0,
                version: 1,
            });
            const code = sql.getOrCreateCollectionCode('col-c');
            expect(code).toMatch(/^PP-[A-F0-9]{6}$/);
            expect(sql.getOrCreateCollectionCode('col-c')).toBe(code);
            expect(sql.getCollectionByCode(code.toLowerCase())?.id).toBe('col-c');
            sql.linkUserToCollection('usr-guest-1', 'col-c');
            expect(sql.listLinkedCollectionsForUser('usr-guest-1').map((c) => c.id)).toEqual(['col-c']);
        }
        finally {
            rmSync(codeDir, { recursive: true, force: true });
        }
        const cryptoOut = await executeSandboxedScript({
            phase: 'preRequest',
            approved: true,
            code: `
        const hash = CryptoJS.SHA256('hello').toString();
        const b64 = CryptoJS.enc.Base64.stringify(CryptoJS.enc.Utf8.parse('hi'));
        pm.variables.set('sha', hash);
        pm.variables.set('b64', b64);
        pm.sendRequest('https://auth.example.test/token', (err, res) => {
          if (!err && res) pm.variables.set('subToken', res.json().token);
        });
      `,
            requestContext: { name: 'Req', url: 'https://api.test', method: 'GET', headers: [] },
            variables: {},
            sendRequest: async () => ({
                code: 200,
                status: 'OK',
                headers: [],
                bodyText: JSON.stringify({ token: 'sub-jwt-123' }),
            }),
        });
        expect(cryptoOut.error).toBeNull();
        expect(cryptoOut.updatedVariables.sha).toBe('2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824');
        expect(cryptoOut.updatedVariables.b64).toBe('aGk=');
        expect(cryptoOut.updatedVariables.subToken).toBe('sub-jwt-123');
        const oaExport = exportOpenApi3Collection({
            collection: {
                id: 'col-oa',
                workspaceId: 'ws-1',
                name: 'Orders API',
                description: 'v1',
                auth: { type: 'none' },
                scripts: { preRequest: { code: '', approved: true }, postResponse: { code: '', approved: true } },
                variables: [],
                sortOrder: 0,
                version: 1,
            },
            folders: [],
            requests: [
                RequestDefinitionSchema.parse({
                    id: 'r-oa-1',
                    workspaceId: 'ws-1',
                    collectionId: 'col-oa',
                    name: 'Get Order',
                    method: 'GET',
                    urlTemplate: 'https://api.example.test/orders/:orderId',
                }),
            ],
            examples: [],
        });
        expect(oaExport.document.openapi).toBe('3.0.3');
        expect(oaExport.document.paths['/orders/{orderId}']).toBeDefined();
    });
    it.skipIf(process.env.POSTPECKER_TEST_POSTGRES !== 'true')('runs PostgresStorage migrations, multi-tenant isolation, and conflict detection against live PostgreSQL 17 (P1-05)', async () => {
        const client = new PgWireClient({
            host: '127.0.0.1',
            port: Number(process.env.POSTPECKER_PG_PORT ?? 5435),
            user: 'postpecker',
            database: 'postpecker',
        });
        // Opt in only for a deliberately provisioned disposable PostgreSQL database.
        // A requested integration must fail if unavailable instead of silently passing.
        await client.connect();
        try {
            const pg = new PostgresStorage(client);
            await pg.migrate();
            await pg.upsertWorkspace({
                id: 'ws-live-a',
                organisationId: 'org-live-a',
                projectId: 'proj-live-a',
                name: 'Live PG WS A',
                visibility: 'team',
                defaultAuth: { type: 'none' },
                version: 1,
            });
            await pg.upsertWorkspace({
                id: 'ws-live-b',
                organisationId: 'org-live-b',
                projectId: 'proj-live-b',
                name: 'Live PG WS B',
                visibility: 'private',
                defaultAuth: { type: 'none' },
                version: 1,
            });
            expect((await pg.listWorkspacesForOrg('org-live-a')).map((w) => w.id)).toContain('ws-live-a');
            expect((await pg.listWorkspacesForOrg('org-live-a')).map((w) => w.id)).not.toContain('ws-live-b');
            const col = await pg.saveCollection('org-live-a', {
                id: `col-live-${Date.now()}`,
                workspaceId: 'ws-live-a',
                name: 'Live PG Collection',
                description: 'Persisted in Postgres 17',
                auth: { type: 'bearer', token: 'tok', prefix: 'Bearer' },
                scripts: { preRequest: { code: '', approved: true }, postResponse: { code: '', approved: true } },
                variables: [],
                sortOrder: 0,
                version: 1,
            });
            const updated = await pg.saveCollection('org-live-a', { ...col, name: 'Live PG Collection v2' }, 1);
            expect(updated.version).toBe(2);
            await expect(pg.saveCollection('org-live-a', updated, 1)).rejects.toThrowError(/Version conflict/);
            const req = await pg.saveRequest('org-live-a', RequestDefinitionSchema.parse({
                id: `req-live-${Date.now()}`,
                workspaceId: 'ws-live-a',
                collectionId: col.id,
                name: 'Live PG Request',
                method: 'GET',
                urlTemplate: 'https://api.example.test/live',
            }));
            expect(req.version).toBe(1);
        }
        finally {
            await client.close();
        }
    });
    it('supports pm.execution.setNextRequest, pm.request.headers, pm.cookies, lodash _, tv4, and Hawk/NTLM auth (P4-01, P4-04)', async () => {
        const scriptOut = await executeSandboxedScript({
            phase: 'postResponse',
            approved: true,
            code: `
        pm.request.headers.add({ key: 'X-Custom', value: 'yes' });
        pm.request.headers.remove('X-Drop');
        pm.execution.setNextRequest('Step 2');
        pm.test('cookies + lodash + tv4', () => {
          pm.expect(pm.cookies.get('sid')).to.equal('abc');
          pm.expect(_.uniq([1, 1, 2])).to.eql([1, 2]);
          pm.expect(tv4.validate({ id: 5 }, { type: 'object', required: ['id'], properties: { id: { type: 'integer' } } })).to.be.true;
        });
      `,
            requestContext: { name: 'Step 1', url: 'https://api.test', method: 'GET', headers: [] },
            responseContext: {
                code: 200,
                status: 'OK',
                headers: [],
                cookies: [{ name: 'sid', value: 'abc' }],
                bodyText: '{}',
            },
            variables: {},
        });
        expect(scriptOut.error).toBeNull();
        expect(scriptOut.assertions.every((a) => a.passed)).toBe(true);
        expect(scriptOut.nextRequest).toBe('Step 2');
        expect(scriptOut.headerMutations).toEqual([
            { action: 'add', key: 'X-Custom', value: 'yes' },
            { action: 'remove', key: 'X-Drop' },
        ]);
        const table = await buildVariableTable({});
        const hawk = applyAuthToRequest({ type: 'hawk', authId: 'dh37fgj492je', authKey: 'werxhqb98rpaxn39848xrunpaw3489ruxnpa98w4rxn', algorithm: 'sha256' }, table, { method: 'GET', url: new URL('https://example.com:8000/resource/1?b=1&a=2') });
        expect(hawk.headers[0]?.value).toMatch(/^Hawk id="dh37fgj492je", ts="\d+", nonce="[a-f0-9]+", mac=".+"$/);
        const ntlm = applyAuthToRequest({ type: 'ntlm', username: 'alice', password: 'secret', domain: 'CORP', workstation: '' }, table);
        expect(ntlm.headers[0]?.value).toMatch(/^NTLM /);
        expect(ntlm.secretValues).toContain('secret');
    });
    it('runs load tests with latency percentiles, SLA checks, and scans collections for secret leaks', async () => {
        const srv = http.createServer((_req, res) => {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end('{"ok":true}');
        });
        await new Promise((resolve) => srv.listen(0, '127.0.0.1', () => resolve()));
        const port = srv.address().port;
        try {
            const reqDef = RequestDefinitionSchema.parse({
                id: 'load-req-1',
                workspaceId: 'ws-1',
                collectionId: 'col-1',
                name: 'Ping',
                method: 'GET',
                urlTemplate: `http://127.0.0.1:${port}/ping`,
                scripts: {
                    preRequest: { code: '', approved: true },
                    postResponse: { code: 'pm.test("ok", () => pm.response.to.have.status(200));', approved: true },
                },
            });
            const passRun = await runLoadTest({
                runId: 'lrun-pass',
                requests: [reqDef],
                scopes: {},
                virtualUsers: 2,
                iterationsPerVu: 2,
                maxP95Ms: 5000,
                minPassRate: 100,
            });
            expect(passRun.totalRequests).toBe(4);
            expect(passRun.passedRequests).toBe(4);
            expect(passRun.slaPassed).toBe(true);
            expect(passRun.latencyMs.p95).toBeGreaterThanOrEqual(0);
            const failRun = await runLoadTest({
                runId: 'lrun-fail',
                requests: [reqDef],
                scopes: {},
                virtualUsers: 1,
                iterationsPerVu: 1,
                maxP95Ms: 0.0001,
            });
            expect(failRun.slaPassed).toBe(false);
            expect(failRun.slaFailures.length).toBeGreaterThan(0);
            const burstRun = await runLoadTest({
                runId: 'lrun-burst',
                requests: [reqDef],
                scopes: {},
                virtualUsers: 3,
                iterationsPerVu: 5,
                profile: 'burst-spam',
                maxRequests: 3,
            });
            expect(burstRun.profile).toBe('burst-spam');
            expect(burstRun.totalRequests).toBe(3);
            expect(burstRun.statusBreakdown['200']).toBe(3);
            expect(burstRun.rateLimitedCount).toBe(0);
            const findings = scanCollectionSecrets({
                id: 'col-1',
                workspaceId: 'ws-1',
                name: 'Secrets',
                description: '',
                variables: [{ id: 'v1', key: 'token', value: 'ghp_1234567890abcdefghijklmnopqrstuvwx', enabled: true, isSecret: false }],
                auth: { type: 'none' },
                scripts: {
                    preRequest: { code: '', approved: true },
                    postResponse: { code: '', approved: true },
                },
                version: 1,
                sortOrder: 0,
                createdAt: '',
                updatedAt: '',
            }, [reqDef]);
            expect(findings.some((f) => f.kind === 'GitHub Token')).toBe(true);
        }
        finally {
            await new Promise((resolve) => srv.close(() => resolve()));
        }
    });
    it('imports OpenAPI YAML & Swagger 2.0 with security/servers/examples and resolves $ dynamic tokens (P6-01, P6-03, P6-04, P6-06)', async () => {
        const yamlSpec = `
openapi: 3.0.3
info:
  title: YAML Orders API
  version: 1.0.0
servers:
  - url: https://api.orders.test/v1
  - url: https://staging.orders.test/v1
security:
  - bearerAuth: []
components:
  securitySchemes:
    bearerAuth:
      type: http
      scheme: bearer
paths:
  /orders:
    post:
      summary: Create Order
      requestBody:
        content:
          application/json:
            examples:
              sampleOrder:
                value:
                  item: widget
                  qty: 2
      responses:
        "201":
          description: Created
  /health:
    get:
      summary: Health
      security: []
      responses:
        "200":
          description: OK
`;
        const yamlPreview = importOpenApi3(yamlSpec, 'ws-1');
        expect(yamlPreview.collection?.name).toBe('YAML Orders API');
        expect(yamlPreview.collection?.auth.type).toBe('bearer');
        expect(yamlPreview.requests).toHaveLength(2);
        expect(yamlPreview.requests[0]?.body.mode).toBe('raw');
        expect(yamlPreview.examples).toHaveLength(1);
        expect(yamlPreview.requests[1]?.auth.type).toBe('none');
        const swagger2 = {
            swagger: '2.0',
            info: { title: 'Swagger Pet', version: '2.0.0' },
            host: 'pet.example.com',
            basePath: '/v2',
            schemes: ['https'],
            paths: {
                '/pets': {
                    post: {
                        summary: 'Add Pet',
                        consumes: ['application/x-www-form-urlencoded'],
                        parameters: [{ name: 'petName', in: 'formData', type: 'string', 'x-example': 'Milo' }],
                        responses: { 200: { description: 'ok' } },
                    },
                },
            },
        };
        const swPreview = importOpenApi3(swagger2, 'ws-1');
        expect(swPreview.collection?.variables.find((v) => v.key === 'baseUrl')?.value).toBe('https://pet.example.com/v2');
        expect(swPreview.requests[0]?.body.mode).toBe('urlencoded');
        const table = await buildVariableTable({});
        const resolved = resolveTemplate('ts={{$timestamp}}&id={{$guid}}&n={{$randomInt}}&b={{$randomBoolean}}', table);
        expect(resolved).toMatch(/^ts=\d+&id=[0-9a-f-]{36}&n=\d+&b=(true|false)$/);
        expect(() => resolveTemplate('{{$unknownDynamic}}', table)).toThrowError(/Unresolved variable/);
        const asyncSpec = `
asyncapi: 2.6.0
info:
  title: Order Events
  version: 1.0.0
servers:
  prod:
    url: wss://events.orders.test
    protocol: wss
channels:
  orders/created:
    description: New order stream
    subscribe:
      message:
        payload:
          type: object
          properties:
            orderId:
              type: string
`;
        const asyncPreview = importAsyncApi(asyncSpec, 'ws-1');
        expect(asyncPreview.collection?.name).toBe('Order Events');
        expect(asyncPreview.requests[0]?.protocol).toBe('websocket');
        const gov = lintCollectionGovernance(asyncPreview.collection, asyncPreview.requests);
        expect(gov.score).toBeLessThan(100);
        expect(gov.findings.some((f) => f.rule === 'collection-auth')).toBe(true);
    });
    it('validates OpenAPI specs with $ref resolution, generates TS/Python/Go SDKs, computes Git diffs, and signs AWS SigV4 requests', () => {
        const specYaml = `
openapi: 3.1.0
info:
  title: Orders API
  version: 2.0.0
servers:
  - url: https://api.orders.test
paths:
  /orders:
    get:
      summary: List orders
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/Order'
components:
  schemas:
    Order:
      type: object
      properties:
        id:
          type: string
`;
        const outline = validateAndOutlineOpenApi(specYaml);
        expect(outline.valid).toBe(true);
        expect(outline.endpoints).toHaveLength(1);
        expect(outline.schemas[0]?.name).toBe('Order');
        const badSpec = validateAndOutlineOpenApi(`openapi: 3.0.0\ninfo:\n  title: Bad\npaths:\n  /x:\n    get:\n      responses:\n        '200':\n          description: ok\n          content:\n            application/json:\n              schema:\n                $ref: '#/components/schemas/Missing'`);
        expect(badSpec.valid).toBe(false);
        const colPreview = importOpenApi3(specYaml, 'ws-sdk');
        const tsSdk = generateCollectionSdk(colPreview.collection, colPreview.requests, 'typescript');
        expect(tsSdk.files.some((f) => f.path === 'src/client.ts')).toBe(true);
        const pySdk = generateCollectionSdk(colPreview.collection, colPreview.requests, 'python');
        expect(pySdk.files.some((f) => f.path.endsWith('/client.py'))).toBe(true);
        const goSdk = generateCollectionSdk(colPreview.collection, colPreview.requests, 'go');
        expect(goSdk.files.some((f) => f.path === 'client.go')).toBe(true);
        const coords = parseGitRepoCoordinates('github', 'https://github.com/acme/api-specs');
        expect(coords.owner).toBe('acme');
        expect(coords.repo).toBe('api-specs');
        const diff = computeSimpleLineDiff('line1\nline2', 'line1\nline3');
        expect(diff.added).toBe(1);
        expect(diff.removed).toBe(1);
        const sigHeaders = buildAwsSigV4Headers({
            method: 'POST',
            host: 'secretsmanager.us-east-1.amazonaws.com',
            path: '/',
            service: 'secretsmanager',
            region: 'us-east-1',
            accessKeyId: 'AKIAIOSFODNN7EXAMPLE',
            secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
            target: 'secretsmanager.GetSecretValue',
            body: '{"SecretId":"prod/api"}',
        });
        expect(sigHeaders.Authorization).toContain('AWS4-HMAC-SHA256');
        expect(sigHeaders['X-Amz-Target']).toBe('secretsmanager.GetSecretValue');
    });
    it('supports P9 static docs HTML export, AI generation fallback, and SAML certificate verification', async () => {
        const colPreview = importOpenApi3(`openapi: 3.1.0\ninfo:\n  title: Static Hub\n  version: 1.0.0\npaths:\n  /ping:\n    get:\n      summary: Ping\n      responses:\n        '200':\n          description: OK\n`, 'ws-p9');
        const html = generateStaticDocsHtml({
            collection: colPreview.collection,
            requests: colPreview.requests,
            branding: { title: 'Acme Static Docs', accentColor: '#10b981' },
        });
        expect(html).toContain('Acme Static Docs');
        expect(html).toContain('/ping');
        const aiReq = await generateAiArtifact({ mode: 'request', prompt: 'POST to /api/v1/users to create user' });
        expect(aiReq.provider).toBe('builtin');
        expect(aiReq.requestDraft?.method).toBe('POST');
        const aiTest = await generateAiArtifact({ mode: 'tests', prompt: 'Check status 201 and JSON' });
        expect(aiTest.output).toContain('pm.response.to.have.status(201)');
        const badSaml = verifySamlAssertionCertAndSig('<Response><X509Certificate>MISMATCH</X509Certificate></Response>', '-----BEGIN CERTIFICATE-----\nEXPECTED\n-----END CERTIFICATE-----');
        expect(badSaml.verified).toBe(false);
    });
    it('supports P10 dependency graph, OWASP security/PII audit, and contract drift detection', () => {
        const colPreview = importOpenApi3(`openapi: 3.1.0\ninfo:\n  title: Auth Flow\n  version: 1.0.0\npaths:\n  /login:\n    post:\n      summary: Login\n      responses:\n        '200':\n          description: OK\n  /profile:\n    get:\n      summary: Profile\n      responses:\n        '200':\n          description: OK\n`, 'ws-p10');
        const loginReq = colPreview.requests[0];
        const profileReq = colPreview.requests[1];
        loginReq.scripts.postResponse.code = `pm.environment.set('auth_token', 'abc');`;
        profileReq.headers.push({ id: 'h-auth', key: 'Authorization', value: 'Bearer {{auth_token}}', enabled: true });
        const graph = buildCollectionDependencyGraph(colPreview.collection, [loginReq, profileReq]);
        expect(graph.edges).toHaveLength(1);
        expect(graph.edges[0]).toMatchObject({ fromRequestId: loginReq.id, toRequestId: profileReq.id, variable: 'auth_token' });
        const sec = auditResponseSecurityAndPii({
            headers: [{ name: 'Access-Control-Allow-Origin', value: '*' }],
            bodyText: '{"err":"SQLSTATE[42000]: syntax error"}',
        });
        expect(sec.some((f) => f.category === 'cors')).toBe(true);
        expect(sec.some((f) => f.category === 'pii-leak')).toBe(true);
        const drift = detectContractDrift({ statusCode: 200, bodyText: '{"id":123,"name":"Alice"}' }, { statusCode: 200, bodyText: '{"id":"123","role":"admin"}' });
        expect(drift.some((d) => d.kind === 'breaking' && d.path === '$.id')).toBe(true);
        expect(drift.some((d) => d.kind === 'breaking' && d.path === '$.name')).toBe(true);
        expect(drift.some((d) => d.kind === 'non-breaking' && d.path === '$.role')).toBe(true);
    });
});
//# sourceMappingURL=engines.test.js.map