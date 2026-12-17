import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer as createHttpsServer } from 'node:https';
import { createServer } from 'node:http';
import { afterEach, expect, it } from 'vitest';
import { createLocalAgentServer } from './engines/local-agent/server.js';
import { RequestDefinitionSchema } from './contracts/index.js';
const servers = [];
async function listen(server) { servers.push(server); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); return `http://127.0.0.1:${server.address().port}`; }
afterEach(async () => { await Promise.all(servers.splice(0).map(server => new Promise(resolve => { server.closeAllConnections(); server.close(() => resolve()); }))); });
it('requires exact origin and token, executes locally, and blocks redirect escape', async () => {
    const target = await listen(createServer((req, res) => { if (req.url === '/redirect') {
        res.writeHead(302, { Location: 'http://localhost:12345/private' }).end();
        return;
    } res.end(JSON.stringify({ method: req.method, authorization: req.headers.authorization || null })); }));
    const token = 'a'.repeat(43), origin = 'https://silkkite.example.com';
    const agent = await listen(createLocalAgentServer({ token, origins: [origin], targets: ['127.0.0.1'] }));
    expect((await fetch(agent + '/health')).status).toBe(403);
    expect((await fetch(agent + '/health', { headers: { Origin: origin } })).status).toBe(401);
    const headers = { Origin: origin, 'X-SilkKite-Agent-Token': token, 'Content-Type': 'application/json' };
    expect((await fetch(agent + '/health', { headers })).status).toBe(200);
    expect((await fetch(agent + '/health', { headers: { ...headers, Origin: origin + '.evil' } })).status).toBe(403);
    const execute = async (path, collectionId = 'col') => {
        const request = RequestDefinitionSchema.parse({ id: 'r', workspaceId: 'ws', collectionId, name: 'Local', method: 'GET', urlTemplate: target + path });
        const response = await fetch(agent + '/execute', { method: 'POST', headers, body: JSON.stringify({ request, executionMode: 'local-agent', environmentVariables: [], collectionVariables: [], globalVariables: [], iterationData: {} }) });
        expect(response.status).toBe(200);
        return await response.json();
    };
    expect(await execute('/echo', null)).toMatchObject({ status: 'completed' });
    expect(await execute('/echo')).toMatchObject({ status: 'completed' });
    expect(await execute('/redirect')).toMatchObject({ status: 'failed', error: { code: 'LOCAL_AGENT_TARGET_BLOCKED' } });
});
it('runs a loopback HTTPS API and reports untrusted certificates as TLS errors', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'silkkite-local-https-'));
    try {
        execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', join(dir, 'key.pem'), '-out', join(dir, 'cert.pem'), '-days', '1', '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost,IP:127.0.0.1'], { stdio: 'ignore' });
        const target = (await listen(createHttpsServer({ key: readFileSync(join(dir, 'key.pem')), cert: readFileSync(join(dir, 'cert.pem')) }, (_req, res) => res.end('local HTTPS works')))).replace('http:', 'https:');
        const token = 'b'.repeat(43), origin = 'http://localhost:5173';
        const agent = await listen(createLocalAgentServer({ token, origins: [origin], targets: ['127.0.0.1'] }));
        const execute = async (verifyTls) => {
            const request = RequestDefinitionSchema.parse({ id: 'tls', workspaceId: 'ws', collectionId: 'col', name: 'Local HTTPS', urlTemplate: target, settings: { verifyTls } });
            const response = await fetch(agent + '/execute', { method: 'POST', headers: { Origin: origin, 'X-SilkKite-Agent-Token': token, 'Content-Type': 'application/json' }, body: JSON.stringify({ request, executionMode: 'local-agent', environmentVariables: [], collectionVariables: [], globalVariables: [], iterationData: {} }) });
            expect(response.status).toBe(200);
            return response.json();
        };
        expect(await execute(true)).toMatchObject({ status: 'failed', error: { category: 'tls' } });
        expect(await execute(false)).toMatchObject({ status: 'completed', statusCode: 200, bodyText: 'local HTTPS works' });
    }
    finally {
        rmSync(dir, { recursive: true, force: true });
    }
});
//# sourceMappingURL=local-agent.test.js.map