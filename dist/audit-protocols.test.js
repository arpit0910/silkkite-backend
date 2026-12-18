import http from 'node:http';
import http2 from 'node:http2';
import dns from 'node:dns';
import { lookup as resolveHost } from 'node:dns/promises';
vi.mock('node:dns/promises', () => ({ lookup: vi.fn() }));
import { afterEach, expect, it, vi } from 'vitest';
import { inspectSseStream, invokeGrpcUnary } from './engines/protocol-engine/streams.js';
import { validateExecutionTarget } from './engines/request-engine/egress.js';
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });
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