import { createServer, type Server } from 'node:http';
import { afterEach, expect, it } from 'vitest';
import { createLocalAgentServer } from './engines/local-agent/server.js';
import { RequestDefinitionSchema } from './contracts/index.js';
const servers: Server[] = [];
async function listen(server: Server) { servers.push(server); await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve)); return `http://127.0.0.1:${(server.address() as { port: number }).port}`; }
afterEach(async () => { await Promise.all(servers.splice(0).map(server => new Promise<void>(resolve => { server.closeAllConnections(); server.close(() => resolve()); }))); });
it('requires exact origin and token, executes locally, and blocks redirect escape', async () => {
  const target = await listen(createServer((req, res) => { if (req.url === '/redirect') { res.writeHead(302, { Location: 'http://localhost:12345/private' }).end(); return; } res.end(JSON.stringify({ method: req.method, authorization: req.headers.authorization || null })); }));
  const token = 'a'.repeat(43), origin = 'https://silkkite.example.com';
  const agent = await listen(createLocalAgentServer({ token, origins: [origin], targets: ['127.0.0.1'] }));
  expect((await fetch(agent + '/health')).status).toBe(403);
  expect((await fetch(agent + '/health', { headers: { Origin: origin } })).status).toBe(401);
  const headers = { Origin: origin, 'X-SilkKite-Agent-Token': token, 'Content-Type': 'application/json' };
  expect((await fetch(agent + '/health', { headers })).status).toBe(200);
  expect((await fetch(agent + '/health', { headers: { ...headers, Origin: origin + '.evil' } })).status).toBe(403);
  const execute = async (path: string) => {
    const request = RequestDefinitionSchema.parse({ id: 'r', workspaceId: 'ws', collectionId: 'col', name: 'Local', method: 'GET', urlTemplate: target + path });
    const response = await fetch(agent + '/execute', { method: 'POST', headers, body: JSON.stringify({ request, executionMode: 'local-agent', environmentVariables: [], collectionVariables: [], globalVariables: [], iterationData: {} }) });
    expect(response.status).toBe(200); return await response.json() as { status: string; body: unknown; error?: { code: string } };
  };
  expect(await execute('/echo')).toMatchObject({ status: 'completed' });
  expect(await execute('/redirect')).toMatchObject({ status: 'failed', error: { code: 'LOCAL_AGENT_TARGET_BLOCKED' } });
});
