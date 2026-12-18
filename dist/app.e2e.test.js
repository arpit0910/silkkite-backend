import 'reflect-metadata';
import { mkdtempSync, rmSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { NestFactory } from '@nestjs/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from './app.module.js';
describe('Postpecker Backend E2E (vertical slice, tenant isolation, SSRF & sync conflicts)', () => {
    let apiBaseUrl;
    let fixtureBaseUrl;
    let closeApp;
    let fixtureServer;
    let tempDir;
    let slowStarted;
    let slowClosed;
    beforeAll(async () => {
        tempDir = mkdtempSync(join(tmpdir(), 'postpecker-backend-e2e-'));
        process.env.SQLITE_DB_PATH = join(tempDir, 'backend.sqlite');
        process.env.ALLOW_LOCALHOST_EXECUTION = 'true';
        process.env.AUTH_MODE = 'dev-oidc';
        fixtureServer = http.createServer((req, res) => {
            const url = new URL(req.url ?? '/', 'http://127.0.0.1');
            if (url.pathname === '/slow') {
                slowStarted();
                res.on('close', () => slowClosed());
                return;
            }
            if (url.pathname === '/binary') {
                res.setHeader('Content-Type', 'application/octet-stream');
                res.setHeader('Set-Cookie', 'sid=secret-cookie; Path=/');
                res.end(Buffer.from([0xde, 0xad, 0xbe, 0xef]));
                return;
            }
            if (url.pathname === '/redirect-ssrf') {
                res.statusCode = 302;
                res.setHeader('Location', 'http://169.254.169.254/latest/meta-data/');
                res.end();
                return;
            }
            if (url.pathname === '/oauth/token') {
                const bodyChunks = [];
                req.on('data', (c) => bodyChunks.push(c));
                req.on('end', () => {
                    const form = new URLSearchParams(Buffer.concat(bodyChunks).toString('utf8'));
                    res.setHeader('Content-Type', 'application/json');
                    res.end(JSON.stringify({
                        access_token: `tok-${form.get('grant_type')}-${form.get('code_verifier') ? 'pkce' : 'cc'}`,
                        refresh_token: 'ref-123',
                        token_type: 'Bearer',
                        expires_in: 3600,
                    }));
                });
                return;
            }
            if (url.pathname === '/sse') {
                res.setHeader('Content-Type', 'text/event-stream');
                res.write('id: 1\nevent: ping\ndata: {"ok":true}\n\n');
                res.write('id: 2\nevent: done\ndata: finished\n\n');
                res.end();
                return;
            }
            if (url.pathname === '/sse') {
                res.setHeader('Content-Type', 'text/event-stream');
                res.write('id: 1\nevent: ping\ndata: {"ok":true}\n\n');
                res.write('id: 2\nevent: done\ndata: finished\n\n');
                res.end();
                return;
            }
            if (url.pathname === '/redirect') {
                res.statusCode = 302;
                res.setHeader('Location', `${fixtureBaseUrl}/redirected`);
                res.end();
                return;
            }
            const chunks = [];
            req.on('data', (c) => chunks.push(c));
            req.on('end', () => {
                res.setHeader('Content-Type', 'application/json');
                res.end(JSON.stringify({
                    ok: true,
                    method: req.method,
                    path: url.pathname,
                    query: url.search,
                    rawHeaders: req.rawHeaders,
                    contentType: req.headers['content-type'] ?? null,
                    auth: req.headers.authorization ?? null,
                    body: Buffer.concat(chunks).toString('utf8'),
                    bodyBase64: Buffer.concat(chunks).toString('base64'),
                }));
            });
        });
        await new Promise((resolve) => fixtureServer.listen(0, '127.0.0.1', () => resolve()));
        fixtureBaseUrl = `http://127.0.0.1:${fixtureServer.address().port}`;
        const app = await NestFactory.create(AppModule, { logger: false });
        app.setGlobalPrefix('api/v1');
        await app.listen(0, '127.0.0.1');
        const httpSrv = app.getHttpServer();
        apiBaseUrl = `http://127.0.0.1:${httpSrv.address().port}/api/v1`;
        closeApp = () => app.close();
    });
    afterAll(async () => {
        await closeApp();
        await new Promise((resolve) => fixtureServer.close(() => resolve()));
        rmSync(tempDir, { recursive: true, force: true });
    });
    it('executes full vertical slice, blocks metadata SSRF, enforces tenant isolation & conflict UI data', async () => {
        const loginA = await fetch(`${apiBaseUrl}/auth/dev-login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                email: 'alice@orga.test',
                organisationId: 'org-a',
                organisationName: 'Org A',
                role: 'OWNER',
            }),
        }).then((r) => r.json());
        const loginB = await fetch(`${apiBaseUrl}/auth/dev-login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                email: 'bob@orgb.test',
                organisationId: 'org-b',
                organisationName: 'Org B',
                role: 'VIEWER',
            }),
        }).then((r) => r.json());
        const wsA = await fetch(`${apiBaseUrl}/workspaces`, {
            headers: { Authorization: `Bearer ${loginA.accessToken}` },
        }).then((r) => r.json());
        const workspaceId = wsA.items[0].id;
        const col = await fetch(`${apiBaseUrl}/collections`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${loginA.accessToken}`,
            },
            body: JSON.stringify({ workspaceId, name: 'Fixture API' }),
        }).then((r) => r.json());
        const folder = await fetch(`${apiBaseUrl}/folders`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${loginA.accessToken}`,
            },
            body: JSON.stringify({ workspaceId, collectionId: col.id, name: 'Users' }),
        }).then((r) => r.json());
        const createdReq = await fetch(`${apiBaseUrl}/requests`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${loginA.accessToken}`,
            },
            body: JSON.stringify({
                workspaceId,
                collectionId: col.id,
                folderId: folder.id,
                name: 'Create Item',
                method: 'POST',
                urlTemplate: `${fixtureBaseUrl}/items`,
                auth: { type: 'bearer', token: '{{secretToken}}', prefix: 'Bearer' },
                body: { mode: 'raw', language: 'json', raw: '{"hello":"world"}' },
            }),
        }).then((r) => r.json());
        const runRes = await fetch(`${apiBaseUrl}/runs/execute`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${loginA.accessToken}`,
            },
            body: JSON.stringify({
                request: createdReq,
                environmentVariables: [
                    { id: 'v1', key: 'secretToken', value: 'my-secret-value', enabled: true, isSecret: true },
                ],
            }),
        }).then((r) => r.json());
        expect(runRes.statusCode).toBe(200);
        const echoed = JSON.parse(runRes.bodyText);
        expect(echoed.body).toBe('{"hello":"world"}');
        // Disconnecting the API client cancels the outgoing request.
        const started = new Promise((resolve) => { slowStarted = resolve; });
        const closed = new Promise((resolve) => { slowClosed = resolve; });
        const abort = new AbortController();
        const pending = fetch(`${apiBaseUrl}/runs/execute`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${loginA.accessToken}` },
            body: JSON.stringify({ request: { ...createdReq, auth: { type: 'none' }, urlTemplate: `${fixtureBaseUrl}/slow` } }),
            signal: abort.signal,
        });
        const cancelled = expect(pending).rejects.toMatchObject({ name: 'AbortError' });
        await started;
        abort.abort();
        await cancelled;
        await Promise.race([closed, new Promise((_, reject) => setTimeout(() => reject(new Error('outgoing request was not cancelled')), 2000))]);
        // Backend timeout and transport error return distinct error categories
        const timeoutRes = await fetch(`${apiBaseUrl}/runs/execute`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${loginA.accessToken}` },
            body: JSON.stringify({
                request: {
                    ...createdReq,
                    auth: { type: 'none' },
                    urlTemplate: `${fixtureBaseUrl}/slow`,
                    settings: { timeoutMs: 100 },
                },
            }),
        }).then((r) => r.json());
        expect(timeoutRes.status).toBe('failed');
        expect(timeoutRes.error?.category).toBe('timeout');
        const transportRes = await fetch(`${apiBaseUrl}/runs/execute`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${loginA.accessToken}` },
            body: JSON.stringify({
                request: { ...createdReq, auth: { type: 'none' }, urlTemplate: 'http://127.0.0.1:1/unreachable' },
            }),
        }).then((r) => r.json());
        expect(transportRes.status).toBe('failed');
        expect(transportRes.error?.category).toBe('transport');
        // Request bodies: multipart (bytes, filename, MIME, disabled, duplicates, custom content-type boundary), binary, urlencoded, graphql after save/reload
        const binaryPayload = Buffer.from([0x00, 0x01, 0xfe, 0xff]).toString('base64');
        const multipartReq = await fetch(`${apiBaseUrl}/requests`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${loginA.accessToken}` },
            body: JSON.stringify({
                workspaceId,
                collectionId: col.id,
                folderId: folder.id,
                name: 'Multipart Upload',
                method: 'POST',
                urlTemplate: `${fixtureBaseUrl}/upload`,
                headers: [{ id: 'h-ct', key: 'Content-Type', value: 'multipart/form-data', enabled: true }],
                auth: { type: 'none' },
                body: {
                    mode: 'multipart',
                    entries: [
                        { id: 'm1', fieldType: 'text', key: 'tag', value: 'one', enabled: true },
                        { id: 'm2', fieldType: 'text', key: 'tag', value: 'two', enabled: true },
                        { id: 'm3', fieldType: 'text', key: 'ignored', value: 'off', enabled: false },
                        {
                            id: 'm4',
                            fieldType: 'file',
                            key: 'doc',
                            fileName: 'hello.bin',
                            mimeType: 'application/octet-stream',
                            contentBase64: binaryPayload,
                            enabled: true,
                        },
                    ],
                },
            }),
        }).then((r) => r.json());
        const reloadedTree = await fetch(`${apiBaseUrl}/collections?workspaceId=${workspaceId}`, {
            headers: { Authorization: `Bearer ${loginA.accessToken}` },
        }).then((r) => r.json());
        const reloadedMultipart = reloadedTree.requests.find((r) => r.id === multipartReq.id);
        expect(reloadedMultipart).toBeDefined();
        const mpRun = await fetch(`${apiBaseUrl}/runs/execute`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${loginA.accessToken}` },
            body: JSON.stringify({ request: reloadedMultipart }),
        }).then((r) => r.json());
        expect(mpRun.statusCode).toBe(200);
        const mpEcho = JSON.parse(mpRun.bodyText);
        expect(mpEcho.contentType).toMatch(/^multipart\/form-data; boundary=----PostpeckerBoundary/);
        expect(mpEcho.body).toContain('name="tag"\r\n\r\none');
        expect(mpEcho.body).toContain('name="tag"\r\n\r\ntwo');
        expect(mpEcho.body).not.toContain('ignored');
        expect(mpEcho.body).toContain('filename="hello.bin"');
        expect(mpEcho.body).toContain('Content-Type: application/octet-stream');
        expect(Buffer.from(mpEcho.bodyBase64, 'base64').includes(Buffer.from([0x00, 0x01, 0xfe, 0xff]))).toBe(true);
        const binaryRun = await fetch(`${apiBaseUrl}/runs/execute`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${loginA.accessToken}` },
            body: JSON.stringify({
                request: {
                    ...createdReq,
                    auth: { type: 'none' },
                    body: { mode: 'binary', fileName: 'raw.bin', mimeType: 'application/x-custom-bin', contentBase64: binaryPayload },
                },
            }),
        }).then((r) => r.json());
        const binEcho = JSON.parse(binaryRun.bodyText);
        expect(binEcho.contentType).toBe('application/x-custom-bin');
        expect(binEcho.bodyBase64).toBe(binaryPayload);
        const urlencodedRun = await fetch(`${apiBaseUrl}/runs/execute`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${loginA.accessToken}` },
            body: JSON.stringify({
                request: {
                    ...createdReq,
                    auth: { type: 'none' },
                    body: {
                        mode: 'urlencoded',
                        entries: [
                            { id: 'u1', key: 'k', value: 'v1', enabled: true },
                            { id: 'u2', key: 'k', value: 'v2', enabled: true },
                            { id: 'u3', key: 'skip', value: 'no', enabled: false },
                        ],
                    },
                },
            }),
        }).then((r) => r.json());
        const ueEcho = JSON.parse(urlencodedRun.bodyText);
        expect(ueEcho.contentType).toBe('application/x-www-form-urlencoded');
        expect(ueEcho.body).toBe('k=v1&k=v2');
        const gqlRun = await fetch(`${apiBaseUrl}/runs/execute`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${loginA.accessToken}` },
            body: JSON.stringify({
                request: {
                    ...createdReq,
                    auth: { type: 'none' },
                    body: { mode: 'graphql', query: 'query { health }', variables: '{"id":1}' },
                },
            }),
        }).then((r) => r.json());
        const gqlEcho = JSON.parse(gqlRun.bodyText);
        expect(gqlEcho.contentType).toBe('application/json');
        expect(JSON.parse(gqlEcho.body)).toEqual({ query: 'query { health }', variables: { id: 1 } });
        // Custom method, inline URL query + ordered duplicate/encoded params, disabled rows, and duplicate headers
        const customRun = await fetch(`${apiBaseUrl}/runs/execute`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${loginA.accessToken}` },
            body: JSON.stringify({
                request: {
                    ...createdReq,
                    method: 'PURGE',
                    urlTemplate: `${fixtureBaseUrl}/items?seed=1`,
                    queryParams: [
                        { id: 'q1', key: 'tag', value: 'first value', enabled: true },
                        { id: 'q2', key: 'tag', value: 'second', enabled: true },
                        { id: 'q3', key: 'ignored', value: 'off', enabled: false },
                    ],
                    headers: [
                        { id: 'h1', key: 'X-Dup', value: 'one', enabled: true },
                        { id: 'h2', key: 'X-Dup', value: 'two', enabled: true },
                        { id: 'h3', key: 'X-Off', value: 'no', enabled: false },
                    ],
                    auth: { type: 'none' },
                    body: { mode: 'none' },
                },
            }),
        }).then((r) => r.json());
        const customEcho = JSON.parse(customRun.bodyText);
        expect(customEcho.method).toBe('PURGE');
        expect(customEcho.query).toBe('?seed=1&tag=first%20value&tag=second');
        expect(customEcho.rawHeaders.join('|').toLowerCase()).not.toContain('x-off');
        const dupValues = customEcho.rawHeaders.filter((_, i) => i % 2 === 1 && customEcho.rawHeaders[i - 1]?.toLowerCase() === 'x-dup');
        expect(dupValues.join(', ')).toContain('one');
        expect(dupValues.join(', ')).toContain('two');
        // Response inspection: binary bytes, byteCount, and parsed cookies
        const binInspect = await fetch(`${apiBaseUrl}/runs/execute`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${loginA.accessToken}` },
            body: JSON.stringify({
                request: { ...createdReq, method: 'GET', urlTemplate: `${fixtureBaseUrl}/binary`, auth: { type: 'none' }, body: { mode: 'none' } },
            }),
        }).then((r) => r.json());
        expect(binInspect.statusCode).toBe(200);
        expect(binInspect.byteCount).toBe(4);
        expect(binInspect.bodyText).toBeNull();
        expect(binInspect.bodyBase64).toBe(Buffer.from([0xde, 0xad, 0xbe, 0xef]).toString('base64'));
        expect(binInspect.cookies[0]).toMatchObject({ name: 'sid', value: 'secret-cookie' });
        // Request/folder/collection lifecycle: rename, move, and delete
        const renamedCol = await fetch(`${apiBaseUrl}/collections/${col.id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${loginA.accessToken}` },
            body: JSON.stringify({ name: 'Fixture API v2' }),
        }).then((r) => r.json());
        expect(renamedCol.name).toBe('Fixture API v2');
        const movedReq = await fetch(`${apiBaseUrl}/requests/${multipartReq.id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${loginA.accessToken}` },
            body: JSON.stringify({ name: 'Multipart Renamed', folderId: null }),
        }).then((r) => r.json());
        expect(movedReq.name).toBe('Multipart Renamed');
        expect(movedReq.folderId).toBeNull();
        const deletedReq = await fetch(`${apiBaseUrl}/requests/${multipartReq.id}`, {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${loginA.accessToken}` },
        }).then((r) => r.json());
        expect(deletedReq.deleted).toBe(true);
        // Email/password signup, login, team creation, and invitation acceptance
        const regAlice = await fetch(`${apiBaseUrl}/auth/register`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                email: 'founder@acme.test',
                password: 'super-secret-password-123',
                displayName: 'Founder',
                teamName: 'Acme Core',
            }),
        }).then((r) => r.json());
        expect(regAlice.accessToken).toBeTruthy();
        const loginFounder = await fetch(`${apiBaseUrl}/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: 'founder@acme.test', password: 'super-secret-password-123' }),
        }).then((r) => r.json());
        expect(loginFounder.user.organisationId).toBe(regAlice.user.organisationId);
        const newTeam = await fetch(`${apiBaseUrl}/organisations`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${loginFounder.accessToken}` },
            body: JSON.stringify({ name: 'Platform Team' }),
        }).then((r) => r.json());
        expect(newTeam.id).toBeTruthy();
        const createdInvite = await fetch(`${apiBaseUrl}/organisations/${newTeam.id}/invitations`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${newTeam.accessToken}` },
            body: JSON.stringify({ email: 'joiner@acme.test', role: 'EDITOR' }),
        }).then((r) => r.json());
        expect(createdInvite.status).toBe('pending');
        expect(createdInvite.token).toMatch(/^pp_inv_/);
        const regJoiner = await fetch(`${apiBaseUrl}/auth/register`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: 'joiner@acme.test', password: 'joiner-password-123' }),
        }).then((r) => r.json());
        const accepted = await fetch(`${apiBaseUrl}/invitations/accept`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${regJoiner.accessToken}` },
            body: JSON.stringify({ token: createdInvite.token }),
        }).then((r) => r.json());
        expect(accepted.organisation.id).toBe(newTeam.id);
        expect(accepted.role).toBe('EDITOR');
        // Saved examples & environment persistence
        const createdEnv = await fetch(`${apiBaseUrl}/environments`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${loginA.accessToken}` },
            body: JSON.stringify({
                workspaceId,
                name: 'Staging',
                variables: [{ id: 'ev1', key: 'apiKey', value: 'secret-api-key', enabled: true, isSecret: true }],
            }),
        }).then((r) => r.json());
        expect(createdEnv.name).toBe('Staging');
        const savedEx = await fetch(`${apiBaseUrl}/examples`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${loginA.accessToken}` },
            body: JSON.stringify({
                workspaceId,
                requestId: createdReq.id,
                name: '200 OK Snapshot',
                statusCode: 200,
                body: '{"ok":true}',
            }),
        }).then((r) => r.json());
        expect(savedEx.id).toBeTruthy();
        const listedEx = await fetch(`${apiBaseUrl}/requests/${createdReq.id}/examples`, {
            headers: { Authorization: `Bearer ${loginA.accessToken}` },
        }).then((r) => r.json());
        expect(listedEx.items.some((e) => e.name === '200 OK Snapshot')).toBe(true);
        // Redirect fixture verification
        const redirectRun = await fetch(`${apiBaseUrl}/runs/execute`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${loginA.accessToken}` },
            body: JSON.stringify({
                request: { ...createdReq, method: 'GET', urlTemplate: `${fixtureBaseUrl}/redirect`, auth: { type: 'none' }, body: { mode: 'none' } },
            }),
        }).then((r) => r.json());
        expect(redirectRun.statusCode).toBe(200);
        expect(JSON.parse(redirectRun.bodyText).path).toBe('/redirected');
        // Script authoring, persistence, and isolated pm.* execution
        const scriptedReq = await fetch(`${apiBaseUrl}/requests`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${loginA.accessToken}` },
            body: JSON.stringify({
                workspaceId,
                collectionId: col.id,
                name: 'Scripted Check',
                method: 'GET',
                urlTemplate: `${fixtureBaseUrl}/hello`,
                auth: { type: 'none' },
                scripts: {
                    preRequest: { code: 'pm.variables.set("fromPre", "yes"); console.log("pre ran");', approved: true },
                    postResponse: {
                        code: 'pm.test("status 200", () => pm.expect(pm.response.code).to.equal(200)); pm.test("json ok", () => pm.expect(pm.response.json().ok).to.be.true);',
                        approved: true,
                    },
                },
            }),
        }).then((r) => r.json());
        const scriptRun = await fetch(`${apiBaseUrl}/runs/execute`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${loginA.accessToken}` },
            body: JSON.stringify({ request: scriptedReq }),
        }).then((r) => r.json());
        expect(scriptRun.assertions).toHaveLength(2);
        expect(scriptRun.assertions.every((a) => a.passed)).toBe(true);
        expect(scriptRun.consoleOutput.some((c) => c.includes('pre ran'))).toBe(true);
        // Collection runner with CSV iteration data
        const colRun = await fetch(`${apiBaseUrl}/collections/${col.id}/run`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${loginA.accessToken}` },
            body: JSON.stringify({
                requestIds: [scriptedReq.id],
                iterationDataFormat: 'csv',
                iterationDataContent: 'envTag\niter1\niter2',
            }),
        }).then((r) => r.json());
        expect(colRun.status).toBe('completed');
        expect(colRun.totalIterations).toBe(2);
        expect(colRun.passedAssertions).toBe(4);
        // OpenAPI 3.x preview & commit via API
        const openApiDoc = JSON.stringify({
            openapi: '3.0.0',
            info: { title: 'Fixture OpenAPI' },
            servers: [{ url: fixtureBaseUrl }],
            paths: {
                '/echo': {
                    get: { tags: ['System'], summary: 'Ping Echo' },
                },
            },
        });
        const oaPreview = await fetch(`${apiBaseUrl}/imports/preview`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${loginA.accessToken}` },
            body: JSON.stringify({ workspaceId, format: 'openapi-3', content: openApiDoc }),
        }).then((r) => r.json());
        expect(oaPreview.format).toBe('openapi-3');
        expect(oaPreview.requests[0]?.name).toBe('Ping Echo');
        const oaCommit = await fetch(`${apiBaseUrl}/imports/commit`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${loginA.accessToken}` },
            body: JSON.stringify({ workspaceId, format: 'openapi-3', content: openApiDoc }),
        }).then((r) => r.json());
        expect(oaCommit.committed).toBe(true);
        // Postman v2.1 collection with formdata file src: [] array (regression test)
        const pmWithFileArray = JSON.stringify({
            info: { name: 'Numera - Distyl Admin', schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json' },
            item: [
                {
                    name: 'MF Central Consent',
                    item: [
                        {
                            name: 'Validate QR Image',
                            request: {
                                method: 'POST',
                                url: { raw: '{{base_url}}/api/v1/distyl/mfc/cas/validate-qr' },
                                body: {
                                    mode: 'formdata',
                                    formdata: [
                                        { key: 'clientRefNo', value: '{{mfc_client_ref_no}}', type: 'text' },
                                        { key: 'qrImage', type: 'file', src: [] },
                                    ],
                                },
                            },
                        },
                    ],
                },
            ],
        });
        const pmCommit = await fetch(`${apiBaseUrl}/imports/commit`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${loginA.accessToken}` },
            body: JSON.stringify({ workspaceId, format: 'postman-v2.1', content: pmWithFileArray }),
        }).then((r) => r.json());
        expect(pmCommit.committed).toBe(true);
        // OAuth 2.0 Client Credentials + PKCE + state validation
        const ccToken = await fetch(`${apiBaseUrl}/oauth2/client-credentials`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${loginA.accessToken}` },
            body: JSON.stringify({
                tokenUrl: `${fixtureBaseUrl}/oauth/token`,
                clientId: 'cid-1',
                clientSecret: 'csec-1',
            }),
        }).then((r) => r.json());
        expect(ccToken.accessToken).toBe('tok-client_credentials-cc');
        const pkceStart = await fetch(`${apiBaseUrl}/oauth2/pkce/start`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${loginA.accessToken}` },
            body: JSON.stringify({
                authorizationUrl: `${fixtureBaseUrl}/oauth/authorize`,
                clientId: 'cid-1',
                redirectUri: 'http://localhost:5173/oauth2/callback',
            }),
        }).then((r) => r.json());
        expect(pkceStart.authorizationUrl).toContain('code_challenge_method=S256');
        const pkceToken = await fetch(`${apiBaseUrl}/oauth2/pkce/exchange`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${loginA.accessToken}` },
            body: JSON.stringify({
                tokenUrl: `${fixtureBaseUrl}/oauth/token`,
                clientId: 'cid-1',
                code: 'auth-code-1',
                redirectUri: 'http://localhost:5173/oauth2/callback',
                state: pkceStart.state,
            }),
        }).then((r) => r.json());
        expect(pkceToken.accessToken).toBe('tok-authorization_code-pkce');
        const badState = await fetch(`${apiBaseUrl}/oauth2/pkce/exchange`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${loginA.accessToken}` },
            body: JSON.stringify({
                tokenUrl: `${fixtureBaseUrl}/oauth/token`,
                clientId: 'cid-1',
                code: 'auth-code-1',
                redirectUri: 'http://localhost:5173/oauth2/callback',
                state: 'invalid-or-reused-state',
            }),
        });
        expect(badState.status).toBe(400);
        // SSE stream inspection (P2-01)
        const sseRes = await fetch(`${apiBaseUrl}/protocols/sse`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${loginA.accessToken}` },
            body: JSON.stringify({ url: `${fixtureBaseUrl}/sse`, maxEvents: 10 }),
        }).then((r) => r.json());
        expect(sseRes.statusCode).toBe(200);
        expect(sseRes.events).toHaveLength(2);
        expect(sseRes.events[0]).toMatchObject({ event: 'ping', data: '{"ok":true}' });
        // Lifecycle & Collaboration: Mock from saved example, Monitor trigger, Revisions, Comments, and Share (P2-03, P2-04)
        const mockCall = await fetch(`${apiBaseUrl}/mock/${workspaceId}/items`, { method: 'POST' });
        expect(mockCall.status).toBe(200);
        expect(await mockCall.text()).toBe('{"ok":true}');
        const monCol = await fetch(`${apiBaseUrl}/collections`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${loginA.accessToken}` },
            body: JSON.stringify({ workspaceId, name: 'Monitor Suite' }),
        }).then((r) => r.json());
        await fetch(`${apiBaseUrl}/requests`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${loginA.accessToken}` },
            body: JSON.stringify({
                workspaceId,
                collectionId: monCol.id,
                name: 'Monitor Ping',
                method: 'GET',
                urlTemplate: `${fixtureBaseUrl}/hello`,
                auth: { type: 'none' },
            }),
        });
        const monitor = await fetch(`${apiBaseUrl}/monitors`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${loginA.accessToken}` },
            body: JSON.stringify({ workspaceId, collectionId: monCol.id, name: 'Health Monitor', intervalMinutes: 15 }),
        }).then((r) => r.json());
        const monTrigger = await fetch(`${apiBaseUrl}/monitors/${monitor.id}/trigger?workspaceId=${workspaceId}`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${loginA.accessToken}` },
        }).then((r) => r.json());
        expect(monTrigger.monitorId).toBe(monitor.id);
        expect(monTrigger.summary.status).toBe('completed');
        const revisions = await fetch(`${apiBaseUrl}/requests/${createdReq.id}/revisions`, {
            headers: { Authorization: `Bearer ${loginA.accessToken}` },
        }).then((r) => r.json());
        expect(revisions.items.length).toBeGreaterThanOrEqual(0);
        const comment = await fetch(`${apiBaseUrl}/requests/${createdReq.id}/comments`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${loginA.accessToken}` },
            body: JSON.stringify({ body: 'Verified against local fixture' }),
        }).then((r) => r.json());
        expect(comment.body).toBe('Verified against local fixture');
        const share = await fetch(`${apiBaseUrl}/collections/${col.id}/share`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${loginA.accessToken}` },
        }).then((r) => r.json());
        const sharedDoc = await fetch(`${apiBaseUrl}/shared/${share.token}`).then((r) => r.json());
        expect(sharedDoc.collection.name).toBe('Fixture API v2');
        // Cloud metadata IP is blocked by SSRF policy (AC09)
        const ssrfRes = await fetch(`${apiBaseUrl}/runs/execute`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${loginA.accessToken}`,
            },
            body: JSON.stringify({
                request: {
                    ...createdReq,
                    auth: { type: 'none' },
                    urlTemplate: 'http://169.254.169.254/latest/meta-data/',
                },
            }),
        }).then((r) => r.json());
        expect(ssrfRes.status).toBe('failed');
        expect(ssrfRes.error?.category).toBe('policy_blocked');
        // Redirect to metadata IP and IPv6-mapped metadata are also blocked (P0-17)
        for (const targetUrl of [
            `${fixtureBaseUrl}/redirect-ssrf`,
            'http://[::ffff:169.254.169.254]/latest/meta-data/',
            'http://[::ffff:a9fe:a9fe]/latest/meta-data/',
        ]) {
            const blockedRes = await fetch(`${apiBaseUrl}/runs/execute`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${loginA.accessToken}` },
                body: JSON.stringify({
                    request: { ...createdReq, method: 'GET', auth: { type: 'none' }, body: { mode: 'none' }, urlTemplate: targetUrl },
                }),
            }).then((r) => r.json());
            expect(blockedRes.status).toBe('failed');
            expect(blockedRes.error?.category).toBe('policy_blocked');
        }
        // History redacts secrets
        const history = await fetch(`${apiBaseUrl}/runs/history?workspaceId=${workspaceId}`, {
            headers: { Authorization: `Bearer ${loginA.accessToken}` },
        }).then((r) => r.json());
        expect(JSON.stringify(history)).not.toContain('my-secret-value');
        // Cross-tenant isolation (AC06)
        const crossExport = await fetch(`${apiBaseUrl}/exports`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${loginB.accessToken}`,
            },
            body: JSON.stringify({ collectionId: col.id, format: 'postpecker-native' }),
        });
        expect(crossExport.status).toBe(404);
        // RBAC viewer denied create
        const viewerCreate = await fetch(`${apiBaseUrl}/collections`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${loginB.accessToken}`,
            },
            body: JSON.stringify({ workspaceId: 'ws-org-b', name: 'Forbidden' }),
        });
        expect(viewerCreate.status).toBe(403);
        // Sync conflict detection (AC05)
        const syncConflict = await fetch(`${apiBaseUrl}/sync/push`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${loginA.accessToken}`,
            },
            body: JSON.stringify({
                workspaceId,
                operations: [
                    {
                        operationId: 'op-1',
                        idempotencyKey: 'idem-1',
                        entityType: 'request',
                        entityId: createdReq.id,
                        action: 'update',
                        baseRevision: 99,
                        payload: { name: 'Stale edit' },
                        timestamp: new Date().toISOString(),
                    },
                ],
            }),
        }).then((r) => r.json());
        expect(syncConflict.conflicts).toHaveLength(1);
        expect(syncConflict.conflicts[0]?.serverRevision).toBe(1);
        // Idempotent sync push + cursor pull + delete tombstone propagation (AC12)
        const pushCreate = await fetch(`${apiBaseUrl}/sync/push`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${loginA.accessToken}`,
            },
            body: JSON.stringify({
                workspaceId,
                operations: [
                    {
                        operationId: 'op-sync-2',
                        idempotencyKey: 'idem-sync-2',
                        entityType: 'request',
                        entityId: 'req-sync-1',
                        action: 'create',
                        baseRevision: 0,
                        payload: {
                            collectionId: col.id,
                            name: 'Synced Req',
                            method: 'GET',
                            urlTemplate: `${fixtureBaseUrl}/synced`,
                        },
                        timestamp: new Date().toISOString(),
                    },
                ],
            }),
        }).then((r) => r.json());
        expect(pushCreate.accepted).toHaveLength(1);
        // Retry same idempotencyKey -> no duplicate event
        const pushRetry = await fetch(`${apiBaseUrl}/sync/push`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${loginA.accessToken}`,
            },
            body: JSON.stringify({
                workspaceId,
                operations: [
                    {
                        operationId: 'op-sync-2-retry',
                        idempotencyKey: 'idem-sync-2',
                        entityType: 'request',
                        entityId: 'req-sync-1',
                        action: 'create',
                        baseRevision: 0,
                        payload: {
                            collectionId: col.id,
                            name: 'Synced Req',
                            method: 'GET',
                            urlTemplate: `${fixtureBaseUrl}/synced`,
                        },
                        timestamp: new Date().toISOString(),
                    },
                ],
            }),
        }).then((r) => r.json());
        expect(pushRetry.accepted[0]?.sequence).toBe(pushCreate.accepted[0]?.sequence);
        const pullRes = await fetch(`${apiBaseUrl}/sync/pull?workspaceId=${workspaceId}&cursor=0`, {
            headers: { Authorization: `Bearer ${loginA.accessToken}` },
        }).then((r) => r.json());
        expect(pullRes.events.some((e) => e.entityId === 'req-sync-1' && e.action === 'create')).toBe(true);
    });
    it('verifies OIDC JWT via local JWKS discovery server', async () => {
        const { exportJWK, generateKeyPair, SignJWT } = await import('jose');
        const { clearOidcDiscoveryCache, verifyOidcAccessToken } = await import('./auth/oidc.js');
        const { publicKey, privateKey } = await generateKeyPair('RS256');
        const jwk = await exportJWK(publicKey);
        jwk.kid = 'test-key-1';
        jwk.alg = 'RS256';
        jwk.use = 'sig';
        let oidcIssuer = '';
        const oidcServer = http.createServer((req, res) => {
            if (req.url === '/.well-known/openid-configuration') {
                res.setHeader('Content-Type', 'application/json');
                res.end(JSON.stringify({ issuer: oidcIssuer, jwks_uri: `${oidcIssuer}/jwks` }));
                return;
            }
            if (req.url === '/jwks') {
                res.setHeader('Content-Type', 'application/json');
                res.end(JSON.stringify({ keys: [jwk] }));
                return;
            }
            res.statusCode = 404;
            res.end();
        });
        await new Promise((resolve) => oidcServer.listen(0, '127.0.0.1', () => resolve()));
        oidcIssuer = `http://127.0.0.1:${oidcServer.address().port}`;
        process.env.OIDC_ISSUER_URL = oidcIssuer;
        process.env.OIDC_CLIENT_ID = 'postpecker-web';
        clearOidcDiscoveryCache();
        try {
            const jwt = await new SignJWT({ email: 'oidc@org.test', name: 'OIDC User', org_id: 'org-a' })
                .setProtectedHeader({ alg: 'RS256', kid: 'test-key-1' })
                .setSubject('oidc-sub-1')
                .setIssuer(oidcIssuer)
                .setAudience('postpecker-web')
                .setExpirationTime('1h')
                .sign(privateKey);
            const verified = await verifyOidcAccessToken(jwt);
            expect(verified?.userId).toBe('oidc-sub-1');
            expect(verified?.email).toBe('oidc@org.test');
            expect(verified?.organisationId).toBe('org-a');
        }
        finally {
            delete process.env.OIDC_ISSUER_URL;
            clearOidcDiscoveryCache();
            await new Promise((resolve) => oidcServer.close(() => resolve()));
        }
    });
    it('allows any user to import identical collections without ID collision and merges multiple collections', async () => {
        const user1 = await fetch(`${apiBaseUrl}/auth/dev-login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: 'imp1@org1.test', displayName: 'Importer 1', organisationName: 'Org One' }),
        }).then((r) => r.json());
        const user2 = await fetch(`${apiBaseUrl}/auth/dev-login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: 'imp2@org2.test', displayName: 'Importer 2', organisationName: 'Org Two' }),
        }).then((r) => r.json());
        const ws1 = await fetch(`${apiBaseUrl}/workspaces`, {
            headers: { Authorization: `Bearer ${user1.accessToken}` },
        }).then((r) => r.json());
        const ws2 = await fetch(`${apiBaseUrl}/workspaces`, {
            headers: { Authorization: `Bearer ${user2.accessToken}` },
        }).then((r) => r.json());
        const samePostmanDoc = JSON.stringify({
            info: {
                _postman_id: 'shared-postman-id-123',
                name: 'Shared API',
                schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
            },
            item: [
                { name: 'Ping', request: { method: 'GET', url: 'https://example.com/ping' } },
            ],
        });
        const imp1 = await fetch(`${apiBaseUrl}/imports/commit`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${user1.accessToken}` },
            body: JSON.stringify({ workspaceId: ws1.items[0].id, format: 'postman-v2.1', content: samePostmanDoc }),
        });
        expect(imp1.status).toBe(201);
        const imp2 = await fetch(`${apiBaseUrl}/imports/commit`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${user2.accessToken}` },
            body: JSON.stringify({ workspaceId: ws2.items[0].id, format: 'postman-v2.1', content: samePostmanDoc }),
        });
        expect(imp2.status).toBe(201);
        // Import a second collection in ws1 and merge both
        const imp1b = await fetch(`${apiBaseUrl}/imports/commit`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${user1.accessToken}` },
            body: JSON.stringify({
                workspaceId: ws1.items[0].id,
                format: 'postman-v2.1',
                content: JSON.stringify({
                    info: { name: 'Second API', schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json' },
                    item: [{ name: 'Health', request: { method: 'GET', url: 'https://example.com/health' } }],
                }),
            }),
        });
        expect(imp1b.status).toBe(201);
        const tree1 = await fetch(`${apiBaseUrl}/collections?workspaceId=${ws1.items[0].id}`, {
            headers: { Authorization: `Bearer ${user1.accessToken}` },
        }).then((r) => r.json());
        expect(tree1.items.length).toBeGreaterThanOrEqual(2);
        const mergeRes = await fetch(`${apiBaseUrl}/collections/merge`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${user1.accessToken}` },
            body: JSON.stringify({
                workspaceId: ws1.items[0].id,
                collectionIds: tree1.items.slice(0, 2).map((c) => c.id),
                name: 'Combined API',
            }),
        });
        expect(mergeRes.status).toBe(201);
        const merged = (await mergeRes.json());
        expect(merged.collection.name).toBe('Combined API');
        expect(merged.mergedCount).toBe(2);
        expect(merged.requestCount).toBe(2);
        // P6-02: Blocked metadata target on URL import
        const blockedUrlImport = await fetch(`${apiBaseUrl}/imports/preview-url`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${user1.accessToken}` },
            body: JSON.stringify({
                workspaceId: ws1.items[0].id,
                url: 'http://169.254.169.254/latest/meta-data',
                format: 'openapi-3',
            }),
        });
        expect(blockedUrlImport.status).toBe(400);
        // P6-07: Collection refresh preview & apply
        const refreshPreview = await fetch(`${apiBaseUrl}/collections/${tree1.items[0].id}/refresh`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${user1.accessToken}` },
            body: JSON.stringify({
                apply: false,
                content: `openapi: 3.0.3\ninfo:\n  title: Shared API\n  version: 1.1.0\npaths:\n  /ping:\n    get:\n      summary: Ping\n  /new-endpoint:\n    post:\n      summary: New Endpoint\n`,
            }),
        });
        expect(refreshPreview.status).toBe(201);
        const refreshJson = (await refreshPreview.json());
        expect(refreshJson.added.length).toBe(1);
        // P6-12: Save, update (rename), and delete example
        const reqsInTree = await fetch(`${apiBaseUrl}/collections?workspaceId=${ws1.items[0].id}`, {
            headers: { Authorization: `Bearer ${user1.accessToken}` },
        }).then((r) => r.json());
        const exSaved = await fetch(`${apiBaseUrl}/examples`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${user1.accessToken}` },
            body: JSON.stringify({
                workspaceId: ws1.items[0].id,
                requestId: reqsInTree.requests[0].id,
                name: 'Initial Example',
                statusCode: 200,
                body: '{"ok":true}',
            }),
        }).then((r) => r.json());
        const exUpdated = await fetch(`${apiBaseUrl}/examples/${exSaved.id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${user1.accessToken}` },
            body: JSON.stringify({ name: 'Renamed Example' }),
        }).then((r) => r.json());
        expect(exUpdated.name).toBe('Renamed Example');
        const exDeleted = await fetch(`${apiBaseUrl}/examples/${exSaved.id}`, {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${user1.accessToken}` },
        });
        expect(exDeleted.status).toBe(200);
        // P7-05: Webhook catcher
        const hook = await fetch(`${apiBaseUrl}/hooks/register`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${user1.accessToken}` }, body: JSON.stringify({ workspaceId: ws1.items[0].id }) }).then(r => r.json());
        const hookPost = await fetch(`${apiBaseUrl}/hooks/${hook.token}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ event: 'order.paid' }),
        });
        expect(hookPost.status).toBe(200);
        const hookEvents = await fetch(`${apiBaseUrl}/hooks/${hook.token}/events`, {
            headers: { Authorization: `Bearer ${user1.accessToken}` },
        }).then((r) => r.json());
        expect(hookEvents.items[0]?.method).toBe('POST');
        // P7-08 & P7-11: Governance lint & Catalog publish
        const govRes = await fetch(`${apiBaseUrl}/collections/${tree1.items[0].id}/governance-lint`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${user1.accessToken}` },
        }).then((r) => r.json());
        expect(govRes.score).toBeGreaterThanOrEqual(0);
        await fetch(`${apiBaseUrl}/collections/${tree1.items[0].id}/publish-catalog`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${user1.accessToken}` },
        });
        const catalogRes = await fetch(`${apiBaseUrl}/catalog`, {
            headers: { Authorization: `Bearer ${user1.accessToken}` },
        }).then((r) => r.json());
        expect(catalogRes.items.some((c) => c.collectionId === tree1.items[0].id)).toBe(true);
        // P7-07: Pull Request create & merge
        const prCreated = await fetch(`${apiBaseUrl}/collections/${tree1.items[1].id}/pull-requests`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${user1.accessToken}` },
            body: JSON.stringify({ targetCollectionId: tree1.items[0].id, title: 'Sync endpoints' }),
        }).then((r) => r.json());
        expect(prCreated.status).toBe('open');
        const unapprovedMerge = await fetch(`${apiBaseUrl}/pull-requests/${prCreated.id}/merge`, {
            method: 'POST', headers: { Authorization: `Bearer ${user1.accessToken}` },
        });
        expect(unapprovedMerge.status).toBe(409);
        expect((await unapprovedMerge.json()).code).toBe('REVIEW_APPROVAL_REQUIRED');
        // P7-09: Stateful mock + mock logs
        const mockPost = await fetch(`${apiBaseUrl}/mock/${ws1.items[0].id}/orders?__stateful=true`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ item: 'book' }),
        });
        expect(mockPost.status).toBe(201);
        const mockGet = await fetch(`${apiBaseUrl}/mock/${ws1.items[0].id}/orders?__stateful=true`).then((r) => r.json());
        expect(mockGet.items[0]?.item).toBe('book');
        const mockLogs = await fetch(`${apiBaseUrl}/mock-logs/${ws1.items[0].id}`, {
            headers: { Authorization: `Bearer ${user1.accessToken}` },
        }).then((r) => r.json());
        expect(mockLogs.items.length).toBeGreaterThanOrEqual(2);
    });
    it('supports forgot-password and single-use reset-password token flow', async () => {
        const email = `reset-${Date.now()}@postpecker.local`;
        const regRes = await fetch(`${apiBaseUrl}/auth/register`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, password: 'old-password-123', displayName: 'Reset User' }),
        });
        expect(regRes.status).toBe(201);
        const unknownForgot = await fetch(`${apiBaseUrl}/auth/forgot-password`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: 'missing@postpecker.local' }),
        });
        expect(unknownForgot.status).toBe(201);
        const unknownBody = (await unknownForgot.json());
        expect(unknownBody.ok).toBe(true);
        expect(unknownBody.resetToken).toBeUndefined();
        const forgotRes = await fetch(`${apiBaseUrl}/auth/forgot-password`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email }),
        });
        expect(forgotRes.status).toBe(201);
        const forgotBody = (await forgotRes.json());
        expect(forgotBody.ok).toBe(true);
        expect(forgotBody.resetToken).toBeTruthy();
        const badReset = await fetch(`${apiBaseUrl}/auth/reset-password`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ token: 'invalid-token', newPassword: 'new-password-456' }),
        });
        expect(badReset.status).toBe(400);
        const resetRes = await fetch(`${apiBaseUrl}/auth/reset-password`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ token: forgotBody.resetToken, newPassword: 'new-password-456' }),
        });
        expect(resetRes.status).toBe(201);
        const reuseRes = await fetch(`${apiBaseUrl}/auth/reset-password`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ token: forgotBody.resetToken, newPassword: 'another-password-789' }),
        });
        expect(reuseRes.status).toBe(400);
        const oldLogin = await fetch(`${apiBaseUrl}/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, password: 'old-password-123' }),
        });
        expect(oldLogin.status).toBe(401);
        const newLogin = await fetch(`${apiBaseUrl}/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, password: 'new-password-456' }),
        });
        expect(newLogin.status).toBe(201);
    });
    it('saves response examples and includes them in GET /collections tree', async () => {
        const email = `ex-${Date.now()}@postpecker.local`;
        const regRes = await fetch(`${apiBaseUrl}/auth/register`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, password: 'password-123', displayName: 'Example User' }),
        });
        const { accessToken } = (await regRes.json());
        const wsRes = await fetch(`${apiBaseUrl}/workspaces`, {
            headers: { Authorization: `Bearer ${accessToken}` },
        }).then((r) => r.json());
        const workspaceId = wsRes.items[0].id;
        const colRes = await fetch(`${apiBaseUrl}/collections`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
            body: JSON.stringify({ workspaceId, name: 'Examples Col' }),
        }).then((r) => r.json());
        const reqRes = await fetch(`${apiBaseUrl}/requests`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
            body: JSON.stringify({
                workspaceId,
                collectionId: colRes.id,
                name: 'Get Todo',
                method: 'GET',
                urlTemplate: 'https://example.com/todos/1',
            }),
        }).then((r) => r.json());
        const exSave = await fetch(`${apiBaseUrl}/examples`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
            body: JSON.stringify({
                workspaceId,
                requestId: reqRes.id,
                name: '200 OK Snapshot',
                statusCode: 200,
                headers: [{ id: 'h1', key: 'content-type', value: 'application/json', enabled: true }],
                body: '{"id":1,"title":"Test"}',
            }),
        });
        expect(exSave.status).toBe(201);
        const treeRes = await fetch(`${apiBaseUrl}/collections?workspaceId=${encodeURIComponent(workspaceId)}`, {
            headers: { Authorization: `Bearer ${accessToken}` },
        }).then((r) => r.json());
        expect(treeRes.examples.some((e) => e.requestId === reqRes.id && e.name === '200 OK Snapshot')).toBe(true);
    });
    it('enforces view-only access on joined collections and lets owner see joined members', async () => {
        const ownerRes = await fetch(`${apiBaseUrl}/auth/register`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: `own-${Date.now()}@postpecker.local`, password: 'password-123', displayName: 'Col Owner' }),
        }).then((r) => r.json());
        const joinerEmail = `join-${Date.now()}@postpecker.local`;
        const joinerRes = await fetch(`${apiBaseUrl}/auth/register`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: joinerEmail, password: 'password-123', displayName: 'Col Joiner' }),
        }).then((r) => r.json());
        const ownerWs = await fetch(`${apiBaseUrl}/workspaces`, {
            headers: { Authorization: `Bearer ${ownerRes.accessToken}` },
        }).then((r) => r.json());
        const col = await fetch(`${apiBaseUrl}/collections`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerRes.accessToken}` },
            body: JSON.stringify({ workspaceId: ownerWs.items[0].id, name: 'Shared ViewOnly Col' }),
        }).then((r) => r.json());
        const { code } = await fetch(`${apiBaseUrl}/collections/${col.id}/code`, {
            headers: { Authorization: `Bearer ${ownerRes.accessToken}` },
        }).then((r) => r.json());
        const joinResp = await fetch(`${apiBaseUrl}/collections/join`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${joinerRes.accessToken}` },
            body: JSON.stringify({ code }),
        });
        expect(joinResp.status).toBe(201);
        // Joiner cannot mutate the joined collection (view-only)
        const editAttempt = await fetch(`${apiBaseUrl}/collections/${col.id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${joinerRes.accessToken}` },
            body: JSON.stringify({ name: 'Hacked Name' }),
        });
        expect(editAttempt.status).toBe(404);
        // Owner sees who joined
        const membersRes = await fetch(`${apiBaseUrl}/collections/${col.id}/joined-members`, {
            headers: { Authorization: `Bearer ${ownerRes.accessToken}` },
        }).then((r) => r.json());
        expect(membersRes.items.some((m) => m.userId === joinerRes.user.userId && m.email === joinerEmail)).toBe(true);
    });
    it('supports P8 enterprise parity: Specs, Branded Docs Hub, SDK Gen, SCIM/SAML, Git Sync, Distributed Runners, mTLS/Tunnels & Org Analytics', async () => {
        const adminEmail = `p8-admin-${Date.now()}@postpecker.local`;
        const adminRes = await fetch(`${apiBaseUrl}/auth/register`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: adminEmail, password: 'password-123', displayName: 'Enterprise Admin' }),
        }).then((r) => r.json());
        const wsList = await fetch(`${apiBaseUrl}/workspaces`, {
            headers: { Authorization: `Bearer ${adminRes.accessToken}` },
        }).then((r) => r.json());
        const wsId = wsList.items[0].id;
        const orgId = adminRes.user.organisationId;
        // P8-01: Spec Designer CRUD + Sync to Collection
        const spec = await fetch(`${apiBaseUrl}/specs`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminRes.accessToken}` },
            body: JSON.stringify({
                workspaceId: wsId,
                name: 'Billing API',
                format: 'yaml',
                content: 'openapi: 3.1.0\ninfo:\n  title: Billing\n  version: 1.0.0\npaths:\n  /invoices:\n    get:\n      summary: List invoices\n      responses:\n        "200":\n          description: OK\n',
            }),
        }).then((r) => r.json());
        const synced = await fetch(`${apiBaseUrl}/specs/${spec.id}/sync-collection`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${adminRes.accessToken}` },
        }).then((r) => r.json());
        expect(synced.requestCount).toBe(1);
        // P8-02: Branded & Versioned Public Docs Hub
        const shareRes = await fetch(`${apiBaseUrl}/collections/${synced.collection.id}/share`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminRes.accessToken}` },
            body: JSON.stringify({
                branding: { title: 'Billing Developer Hub', accentColor: '#10b981' },
                versions: [{ version: 'v2', label: 'v2 (Current)', collectionId: synced.collection.id }],
            }),
        }).then((r) => r.json());
        const sharedHub = await fetch(`${apiBaseUrl}/shared/${shareRes.token}?version=v2`).then((r) => r.json());
        expect(sharedHub.hub.branding.title).toBe('Billing Developer Hub');
        expect(sharedHub.hub.activeVersion).toBe('v2');
        // P8-03: SDK Generation
        const sdk = await fetch(`${apiBaseUrl}/collections/${synced.collection.id}/generate-sdk`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminRes.accessToken}` },
            body: JSON.stringify({ language: 'typescript' }),
        }).then((r) => r.json());
        expect(sdk.files.some((f) => f.path === 'src/client.ts')).toBe(true);
        // P8-04: SAML 2.0 & SCIM 2.0
        const ssoCfg = await fetch(`${apiBaseUrl}/organisations/${orgId}/sso-scim`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminRes.accessToken}` },
            body: JSON.stringify({ samlEnabled: false, scimEnabled: true, rotateScimToken: true }),
        }).then((r) => r.json());
        expect(ssoCfg.scimBearerToken).toContain('sk_scim_');
        const scimUser = await fetch(`${apiBaseUrl}/scim/v2/Users`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ssoCfg.scimBearerToken}` },
            body: JSON.stringify({ userName: `scim-${Date.now()}@corp.test`, displayName: 'SCIM User' }),
        });
        expect(scimUser.status).toBe(201);
        // P8-05: Git Sync Connect + Diff + Local Snapshot Push
        const gitConn = await fetch(`${apiBaseUrl}/git-sync/connect`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminRes.accessToken}` },
            body: JSON.stringify({
                workspaceId: wsId,
                collectionId: synced.collection.id,
                provider: 'github',
                repoUrl: 'https://github.com/acme/billing-api',
                branch: 'main',
                filePath: 'openapi.yaml',
                token: '',
            }),
        }).then((r) => r.json());
        const gitPush = await fetch(`${apiBaseUrl}/git-sync/${gitConn.id}/push`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminRes.accessToken}` },
            body: JSON.stringify({}),
        });
        expect(gitPush.status).toBe(400);
        expect(await gitPush.json()).toMatchObject({ code: 'GIT_TOKEN_REQUIRED' });
        // P8-06: Distributed Runner Registration
        const runner = await fetch(`${apiBaseUrl}/runners/register`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminRes.accessToken}` },
            body: JSON.stringify({ workspaceId: wsId, name: 'Worker EU', region: 'eu-west-1', maxVUs: 200 }),
        }).then((r) => r.json());
        expect(runner.id).toContain('runner-');
        // P8-08: mTLS Certificate & Tunnel Registration
        const cert = await fetch(`${apiBaseUrl}/certificates`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminRes.accessToken}` },
            body: JSON.stringify({ workspaceId: wsId, hostPattern: 'mtls.internal.test', certPem: '---CERT---' }),
        }).then((r) => r.json());
        expect(cert.id).toContain('cert-');
        const tunnel = await fetch(`${apiBaseUrl}/tunnels/register`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminRes.accessToken}` },
            body: JSON.stringify({ workspaceId: wsId, name: 'Dev Tunnel', localTarget: 'http://localhost:8080' }),
        });
        expect(tunnel.status).toBe(400);
        expect(await tunnel.json()).toMatchObject({ code: 'LOCAL_AGENT_PAIRING_REQUIRED' });
        // P8-09: Org Governance Policy & Analytics
        const analytics = await fetch(`${apiBaseUrl}/organisations/${orgId}/analytics`, {
            headers: { Authorization: `Bearer ${adminRes.accessToken}` },
        }).then((r) => r.json());
        expect(analytics.totals.collections).toBeGreaterThanOrEqual(1);
        expect(analytics.totals.specs).toBeGreaterThanOrEqual(1);
        // P9-01: HTTP Traffic Capture Proxy start -> proxy request -> stop -> import
        const cap = await fetch(`${apiBaseUrl}/proxy/capture/start`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminRes.accessToken}` },
            body: JSON.stringify({ workspaceId: wsId, port: 0 }),
        }).then((r) => r.json());
        expect(cap.running).toBe(true);
        expect(cap.port).toBeGreaterThan(0);
        await fetch(`http://127.0.0.1:${cap.port}/api/v1/health/live`, {
            headers: { 'x-silkkite-target': `${apiBaseUrl}/health/live` },
        });
        const stoppedCap = await fetch(`${apiBaseUrl}/proxy/capture/${cap.id}/stop`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${adminRes.accessToken}` },
        }).then((r) => r.json());
        expect(stoppedCap.running).toBe(false);
        expect(stoppedCap.exchanges.length).toBeGreaterThanOrEqual(1);
        const importedCap = await fetch(`${apiBaseUrl}/proxy/capture/${cap.id}/import`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminRes.accessToken}` },
            body: JSON.stringify({ collectionName: 'Captured Health' }),
        }).then((r) => r.json());
        expect(importedCap.importedCount).toBeGreaterThanOrEqual(1);
        // P9-03: Custom Domain Docs Hub + Static HTML Export
        await fetch(`${apiBaseUrl}/collections/${synced.collection.id}/docs-domain`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminRes.accessToken}` },
            body: JSON.stringify({ customDomain: 'docs.billing.test', token: shareRes.token }),
        });
        const domainHub = await fetch(`${apiBaseUrl}/shared/domain/docs.billing.test`).then((r) => r.json());
        expect(domainHub.hub.branding.title).toBe('Billing Developer Hub');
        const staticHtml = await fetch(`${apiBaseUrl}/collections/${synced.collection.id}/export-static-docs`, {
            headers: { Authorization: `Bearer ${adminRes.accessToken}` },
        }).then((r) => r.json());
        expect(staticHtml.html).toContain('Static Docs');
        // P9-04: AI Assistant
        const aiGen = await fetch(`${apiBaseUrl}/ai/generate`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminRes.accessToken}` },
            body: JSON.stringify({ mode: 'tests', prompt: 'Check status 200' }),
        }).then((r) => r.json());
        expect(aiGen.output).toContain('pm.response.to.have.status(200)');
        // P9-05: Runner HTML & JUnit Report Export
        const rep = await fetch(`${apiBaseUrl}/runs/export-report`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminRes.accessToken}` },
            body: JSON.stringify({
                format: 'html',
                suiteName: 'Billing Suite',
                summary: {
                    status: 'completed',
                    totalIterations: 1,
                    totalRequests: 1,
                    passedRequests: 1,
                    failedRequests: 0,
                    totalAssertions: 0,
                    passedAssertions: 0,
                    failedAssertions: 0,
                    startedAt: new Date().toISOString(),
                    finishedAt: new Date().toISOString(),
                    items: [],
                },
            }),
        }).then((r) => r.json());
        expect(rep.content).toContain('Billing Suite');
        // P10-01 & P10-02 & P10-05: Multi-env runner, dependency graph, chaos mocks & webhook replay
        const envDev = await fetch(`${apiBaseUrl}/environments`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminRes.accessToken}` },
            body: JSON.stringify({
                workspaceId: wsId,
                name: 'Dev Env',
                variables: [{ id: 'ev-1', key: 'envTag', value: 'dev', enabled: true, isSecret: false }],
            }),
        }).then((r) => r.json());
        const envProd = await fetch(`${apiBaseUrl}/environments`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminRes.accessToken}` },
            body: JSON.stringify({
                workspaceId: wsId,
                name: 'Prod Env',
                variables: [{ id: 'ev-2', key: 'envTag', value: 'prod', enabled: true, isSecret: false }],
            }),
        }).then((r) => r.json());
        const depGraph = await fetch(`${apiBaseUrl}/collections/${synced.collection.id}/dependency-graph`, {
            headers: { Authorization: `Bearer ${adminRes.accessToken}` },
        }).then((r) => r.json());
        expect(depGraph.nodes.length).toBeGreaterThanOrEqual(1);
        const multiEnvRes = await fetch(`${apiBaseUrl}/runs/multi-env`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminRes.accessToken}` },
            body: JSON.stringify({
                workspaceId: wsId,
                environmentIds: [envDev.id, envProd.id],
                request: {
                    id: 'req-multi',
                    workspaceId: wsId,
                    collectionId: synced.collection.id,
                    folderId: null,
                    name: 'Health Check',
                    protocol: 'http',
                    method: 'GET',
                    urlTemplate: `${apiBaseUrl}/health/live?env={{envTag}}`,
                    headers: [],
                    queryParams: [],
                    body: { mode: 'none' },
                    auth: { type: 'none' },
                    scripts: { preRequest: { code: '', approved: true }, postResponse: { code: '', approved: true } },
                    sortOrder: 0,
                },
            }),
        }).then((r) => r.json());
        expect(multiEnvRes.consistentStatus).toBe(true);
        expect(multiEnvRes.results).toHaveLength(2);
        expect(multiEnvRes.results[0]?.statusCode).toBe(200);
        const chaos = await fetch(`${apiBaseUrl}/mocks/chaos`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminRes.accessToken}` },
            body: JSON.stringify({ workspaceId: wsId, enabled: true, delayMs: 0, failRate: 1, statusCode: 503 }),
        }).then((r) => r.json());
        expect(chaos.enabled).toBe(true);
        // Import collection with variables auto-creates workspace environment
        const postmanImport = JSON.stringify({
            info: {
                name: 'AutoEnv API',
                schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
            },
            variable: [
                { key: 'base_url', value: 'https://autoenv.example.com' },
                { key: 'api_key', value: 'secret-123' },
            ],
            item: [
                {
                    name: 'Get Status',
                    request: { method: 'GET', url: '{{base_url}}/status?token={{dynamic_tok}}' },
                },
            ],
        });
        const impRes = await fetch(`${apiBaseUrl}/imports/commit`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminRes.accessToken}` },
            body: JSON.stringify({ workspaceId: wsId, format: 'postman-v2.1', content: postmanImport }),
        });
        expect(impRes.status).toBe(201);
        const envsAfterImport = await fetch(`${apiBaseUrl}/environments?workspaceId=${wsId}`, {
            headers: { Authorization: `Bearer ${adminRes.accessToken}` },
        }).then((r) => r.json());
        const autoEnv = envsAfterImport.items.find((e) => e.name === 'AutoEnv API Env');
        expect(autoEnv).toBeDefined();
        expect(autoEnv?.variables.some((v) => v.key === 'base_url' && v.value === 'https://autoenv.example.com')).toBe(true);
        expect(autoEnv?.variables.some((v) => v.key === 'dynamic_tok')).toBe(true);
        // Production security enforcement: no anonymous local-owner fallback & no dev-login
        const prevNodeEnv = process.env.NODE_ENV;
        process.env.NODE_ENV = 'production';
        try {
            const unauthWorkspaces = await fetch(`${apiBaseUrl}/workspaces`);
            expect(unauthWorkspaces.status).toBe(401);
            const prodDevLogin = await fetch(`${apiBaseUrl}/auth/dev-login`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ role: 'OWNER' }),
            });
            expect(prodDevLogin.status).toBe(403);
        }
        finally {
            process.env.NODE_ENV = prevNodeEnv;
        }
        // Burst-spam load test endpoint verification
        const spamLoadRes = await fetch(`${apiBaseUrl}/collections/${synced.collection.id}/load-test`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminRes.accessToken}` },
            body: JSON.stringify({
                virtualUsers: 2,
                iterationsPerVu: 3,
                profile: 'burst-spam',
                maxRequests: 2,
            }),
        }).then((r) => r.json());
        expect(spamLoadRes.profile).toBe('burst-spam');
        expect(spamLoadRes.totalRequests).toBe(2);
        expect(typeof spamLoadRes.rateLimitedCount).toBe('number');
        expect(spamLoadRes.statusBreakdown).toBeDefined();
    });
});
//# sourceMappingURL=app.e2e.test.js.map