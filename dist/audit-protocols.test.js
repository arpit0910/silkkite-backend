import http from 'node:http';
import http2 from 'node:http2';
import dns from 'node:dns';
import { lookup as resolveHost } from 'node:dns/promises';
vi.mock('node:dns/promises', () => ({ lookup: vi.fn() }));
import { afterEach, expect, it, vi } from 'vitest';
import { inspectSseStream, inspectWebSocket, invokeGrpcUnary } from './engines/protocol-engine/streams.js';
import { validateExecutionTarget } from './engines/request-engine/egress.js';
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });
it.each(['sse', 'websocket'])('pins the actual %s socket DNS answer before contacting a rebound private target', async (protocol) => {
    vi.stubEnv('ALLOW_LOCALHOST_EXECUTION', 'false');
    vi.stubEnv('REMOTE_RUNNER_ALLOW_PRIVATE_CIDRS', 'false');
    let hits = 0;
    const server = http.createServer((_req, res) => { hits++; res.end('data: denied\n\n'); });
    server.on('upgrade', (_req, socket) => { hits++; socket.destroy(); });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    vi.mocked(resolveHost).mockImplementation((async () => [{ address: '93.184.216.34', family: 4 }]));
    const lookup = (_hostname, options, callback) => { if (options.all)
        callback(null, [{ address: '127.0.0.1', family: 4 }]);
    else
        callback(null, '127.0.0.1', 4); };
    vi.spyOn(dns, 'lookup').mockImplementation(lookup);
    const port = server.address().port;
    try {
        await expect(protocol === 'sse' ? inspectSseStream({ url: `http://localhost:${port}`, allowUrlHost: validateExecutionTarget }) : inspectWebSocket({ url: `ws://localhost:${port}`, allowUrlHost: validateExecutionTarget })).rejects.toThrow();
        expect(hits).toBe(0);
    }
    finally {
        vi.restoreAllMocks();
        server.closeAllConnections();
        await new Promise(resolve => server.close(() => resolve()));
    }
});
it('cancels an open SSE stream and closes its fixture connection', async () => {
    let disconnected;
    const closed = new Promise(resolve => { disconnected = resolve; });
    let started;
    const connected = new Promise(resolve => { started = resolve; });
    const server = http.createServer((_req, res) => {
        res.writeHead(200, { 'Content-Type': 'text/event-stream' });
        res.write('data: ready\n\n');
        started();
        res.once('close', disconnected);
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const controller = new AbortController();
    try {
        const result = inspectSseStream({ url: `http://127.0.0.1:${server.address().port}`, signal: controller.signal });
        const rejected = expect(result).rejects.toThrow();
        await connected;
        controller.abort();
        await rejected;
        await Promise.race([closed, new Promise((_, reject) => { const timer = setTimeout(() => reject(new Error('SSE socket remained open')), 1500); timer.unref(); })]);
    }
    finally {
        controller.abort();
        server.closeAllConnections();
        await new Promise(resolve => server.close(() => resolve()));
    }
});
it('does not connect a WebSocket when cancellation already happened', async () => {
    let hits = 0;
    const server = http.createServer((_req, res) => { hits++; res.end(); });
    server.on('upgrade', (_req, socket) => { hits++; socket.destroy(); });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    try {
        const controller = new AbortController();
        controller.abort();
        expect(await inspectWebSocket({ url: `ws://127.0.0.1:${server.address().port}`, signal: controller.signal })).toMatchObject({ connected: false, messages: [] });
        expect(hits).toBe(0);
    }
    finally {
        server.closeAllConnections();
        await new Promise(resolve => server.close(() => resolve()));
    }
});
it('does not forward SSE headers through redirects and bounds incomplete events', async () => {
    let secretHits = 0;
    const server = http.createServer((req, res) => {
        if (req.url === '/redirect') {
            res.writeHead(302, { Location: '/secret' });
            res.end();
            return;
        }
        if (req.url === '/secret') {
            secretHits++;
            res.end('data: private\n\n');
            return;
        }
        res.end('x'.repeat(2_200_000));
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const base = `http://127.0.0.1:${server.address().port}`;
    try {
        const result = await inspectSseStream({ url: base + '/redirect', headers: { Authorization: 'Bearer fixture-only' } });
        expect(result.statusCode).toBe(302);
        expect(secretHits).toBe(0);
        expect((await inspectSseStream({ url: base + '/large' })).truncated).toBe(true);
    }
    finally {
        await new Promise(resolve => server.close(() => resolve()));
    }
});
it('validates the DNS answer used by the HTTP/2 socket against a simulated rebind', async () => {
    vi.stubEnv('ALLOW_LOCALHOST_EXECUTION', 'false');
    vi.stubEnv('REMOTE_RUNNER_ALLOW_PRIVATE_CIDRS', 'false');
    const server = http2.createServer();
    server.on('stream', stream => { stream.respond({ ':status': 200, 'grpc-status': '0' }); stream.end(Buffer.from([0, 0, 0, 0, 0])); });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    vi.mocked(resolveHost).mockImplementation((async () => [{ address: '93.184.216.34', family: 4 }]));
    const lookup = (_hostname, options, callback) => { if (options.all)
        callback(null, [{ address: '127.0.0.1', family: 4 }]);
    else
        callback(null, '127.0.0.1', 4); };
    vi.spyOn(dns, 'lookup').mockImplementation(lookup);
    try {
        await expect(invokeGrpcUnary({ url: `http://localhost:${server.address().port}`, service: 'Fixture', method: 'Read', payload: '{}', allowUrlHost: validateExecutionTarget })).rejects.toThrow(/blocked/i);
    }
    finally {
        vi.restoreAllMocks();
        await new Promise(resolve => server.close(() => resolve()));
    }
});
//# sourceMappingURL=audit-protocols.test.js.map