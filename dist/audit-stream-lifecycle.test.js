import http from 'node:http';
import http2 from 'node:http2';
import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { inspectWebSocket, invokeGrpcUnary } from './engines/protocol-engine/streams.js';
function frame(text) {
    const bytes = Buffer.from(text), result = Buffer.alloc(bytes.length + 5);
    result.writeUInt32BE(bytes.length, 1);
    bytes.copy(result, 5);
    return result;
}
async function websocketFixture(mode) {
    const sockets = new Set();
    let sent, disconnected;
    const clientSent = new Promise(resolve => { sent = resolve; });
    const closed = new Promise(resolve => { disconnected = resolve; });
    const server = http.createServer((_req, res) => { res.writeHead(403); res.end(); });
    server.on('upgrade', (req, socket) => {
        sockets.add(socket);
        socket.once('close', () => { sockets.delete(socket); disconnected(); });
        if (mode === 'reject') {
            socket.end('HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\n\r\n');
            return;
        }
        const accept = createHash('sha1').update(String(req.headers['sec-websocket-key']) + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
        socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
        socket.on('data', () => sent());
        socket.once('end', () => socket.end());
        socket.on('error', () => { });
        if (mode === 'reply')
            socket.write(Buffer.concat([Buffer.from([0x81, 13]), Buffer.from('fixture reply')]));
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    return { url: `ws://127.0.0.1:${server.address().port}`, clientSent, closed, close: async () => { for (const socket of sockets)
            socket.destroy(); await new Promise(resolve => server.close(() => resolve())); } };
}
async function closes(promise) {
    await Promise.race([promise, new Promise((_, reject) => { const timer = setTimeout(() => reject(new Error('Fixture socket did not close')), 1500); timer.unref(); })]);
}
it('exchanges WebSocket messages and closes the transport at the message limit', async () => {
    const fixture = await websocketFixture('reply');
    try {
        const result = await inspectWebSocket({ url: fixture.url, messages: ['hello'], maxMessages: 1 });
        expect(result.connected).toBe(true);
        expect(result.messages).toEqual(expect.arrayContaining([expect.objectContaining({ direction: 'sent', data: 'hello' }), expect.objectContaining({ direction: 'received', data: 'fixture reply' })]));
        await closes(fixture.closed);
    }
    finally {
        await fixture.close();
    }
});
it('cancels an established WebSocket and releases its transport', async () => {
    const fixture = await websocketFixture('silent'), controller = new AbortController();
    try {
        const pending = inspectWebSocket({ url: fixture.url, messages: ['hello'], signal: controller.signal });
        await fixture.clientSent;
        controller.abort();
        expect(await pending).toMatchObject({ connected: true });
        await closes(fixture.closed);
    }
    finally {
        controller.abort();
        await fixture.close();
    }
});
it('closes an idle WebSocket at timeout and rejects an unsuccessful handshake', async () => {
    for (const mode of ['silent', 'reject']) {
        const fixture = await websocketFixture(mode);
        try {
            const result = inspectWebSocket({ url: fixture.url, timeoutMs: 100 });
            if (mode === 'reject')
                await expect(result).rejects.toThrow(/connection failed/);
            else
                expect(await result).toMatchObject({ connected: true });
            await closes(fixture.closed);
        }
        finally {
            await fixture.close();
        }
    }
});
async function grpcFixture(handler) {
    const server = http2.createServer(), sessions = new Set();
    server.on('session', session => { sessions.add(session); session.on('error', () => { }); session.once('close', () => sessions.delete(session)); });
    server.on('stream', stream => { stream.on('error', () => { }); handler(stream); });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    return { url: `http://127.0.0.1:${server.address().port}`, close: async () => { for (const session of sessions)
            session.destroy(); await new Promise(resolve => server.close(() => resolve())); } };
}
it('sends a raw unary gRPC frame and retains nonzero status from trailers', async () => {
    let request = Buffer.alloc(0);
    const fixture = await grpcFixture(stream => {
        stream.on('data', chunk => { request = Buffer.concat([request, Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)]); });
        stream.on('end', () => {
            stream.respond({ ':status': 200, 'content-type': 'application/grpc' }, { waitForTrailers: true });
            stream.once('wantTrailers', () => stream.sendTrailers({ 'grpc-status': '7' }));
            stream.end(frame('fixture denied'));
        });
    });
    try {
        const result = await invokeGrpcUnary({ url: fixture.url, service: 'Fixture', method: 'Read', payload: 'request text' });
        expect(request.equals(frame('request text'))).toBe(true);
        expect(result).toMatchObject({ grpcStatus: '7', responseText: 'fixture denied' });
    }
    finally {
        await fixture.close();
    }
});
it('bounds gRPC request/response bytes and times out an idle HTTP2 stream', async () => {
    const huge = await grpcFixture(stream => { stream.respond({ ':status': 200, 'grpc-status': '0' }); stream.end(Buffer.alloc(2_200_000)); });
    try {
        await expect(invokeGrpcUnary({ url: huge.url, service: 'Fixture', method: 'Read', payload: 'x'.repeat(2_200_000) })).rejects.toThrow(/payload exceeds/);
        await expect(invokeGrpcUnary({ url: huge.url, service: 'Fixture', method: 'Read', payload: '' })).rejects.toThrow(/response exceeds/);
    }
    finally {
        await huge.close();
    }
    const idle = await grpcFixture(stream => stream.resume());
    try {
        await expect(invokeGrpcUnary({ url: idle.url, service: 'Fixture', method: 'Read', payload: '', timeoutMs: 200 })).rejects.toThrow(/timed out/);
    }
    finally {
        await idle.close();
    }
});
it('does not invent a successful gRPC status for an HTTP failure without grpc-status', async () => {
    const fixture = await grpcFixture(stream => { stream.respond({ ':status': 503, 'content-type': 'text/plain' }); stream.end('Unavailable'); });
    try {
        await expect(invokeGrpcUnary({ url: fixture.url, service: 'Fixture', method: 'Read', payload: '' })).rejects.toThrow(/503|status/i);
    }
    finally {
        await fixture.close();
    }
});
it.each(['missing-status', 'truncated-frame'])('rejects malformed unary gRPC responses: %s', async (mode) => {
    const fixture = await grpcFixture(stream => { stream.respond({ ':status': 200, ...(mode === 'truncated-frame' ? { 'grpc-status': '0' } : {}) }); stream.end(mode === 'truncated-frame' ? frame('reply').subarray(0, 7) : frame('reply')); });
    try {
        await expect(invokeGrpcUnary({ url: fixture.url, service: 'Fixture', method: 'Read', payload: '' })).rejects.toThrow(/status|frame/);
    }
    finally {
        await fixture.close();
    }
});
it('cancels a running HTTP2 request and refuses a pre-cancelled invocation', async () => {
    let connected, disconnected;
    const opened = new Promise(resolve => { connected = resolve; });
    const closed = new Promise(resolve => { disconnected = resolve; });
    const fixture = await grpcFixture(stream => { stream.once('close', disconnected); stream.resume(); connected(); });
    const controller = new AbortController();
    try {
        const pending = invokeGrpcUnary({ url: fixture.url, service: 'Fixture', method: 'Read', payload: '', signal: controller.signal });
        const rejected = expect(pending).rejects.toThrow(/cancelled/);
        await opened;
        controller.abort();
        await rejected;
        await closes(closed);
        await expect(invokeGrpcUnary({ url: fixture.url, service: 'Fixture', method: 'Read', payload: '', signal: controller.signal })).rejects.toThrow();
    }
    finally {
        controller.abort();
        await fixture.close();
    }
});
//# sourceMappingURL=audit-stream-lifecycle.test.js.map