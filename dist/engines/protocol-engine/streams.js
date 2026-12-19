import http2 from 'node:http2';
import { Agent, buildConnector, fetch, WebSocket } from 'undici';
import { executionLookup, validateExecutionTarget } from '../request-engine/egress.js';
const MAX_STREAM_BYTES = 2_097_152;
function streamAgent(policy) {
    const sockets = new Set();
    let disposed = false;
    const connect = buildConnector(policy === validateExecutionTarget ? { lookup: executionLookup } : {});
    const dispatcher = new Agent({
        webSocket: { maxPayloadSize: MAX_STREAM_BYTES, maxFragments: 1000 },
        connect(options, callback) {
            connect(options, (error, socket) => {
                if (error) {
                    callback(error, null);
                    return;
                }
                if (!socket) {
                    callback(new Error('Stream connector returned no socket'), null);
                    return;
                }
                sockets.add(socket);
                socket.once('close', () => sockets.delete(socket));
                if (disposed) {
                    socket.destroy();
                    callback(new Error('Stream connection cancelled'), null);
                    return;
                }
                callback(null, socket);
            });
        },
    });
    return { dispatcher, destroy: () => {
            disposed = true;
            // Upgraded WebSocket sockets are no longer owned by the Agent's HTTP pool.
            for (const socket of sockets)
                socket.destroy();
            return dispatcher.destroy();
        } };
}
export async function inspectSseStream(params) {
    const target = new URL(params.url);
    if (params.allowUrlHost)
        await params.allowUrlHost(target);
    const maxEvents = Math.min(params.maxEvents ?? 50, 200);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), params.timeoutMs ?? 5000);
    const signal = AbortSignal.any([params.signal ?? new AbortController().signal, controller.signal]);
    const transport = streamAgent(params.allowUrlHost);
    const { dispatcher } = transport;
    try {
        const res = await fetch(target.toString(), {
            headers: { Accept: 'text/event-stream', ...(params.headers ?? {}) },
            signal,
            dispatcher,
            redirect: 'manual',
        });
        const events = [];
        let truncated = false;
        if (!res.body)
            return { statusCode: res.status, events, truncated };
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let bytes = 0;
        let skipLeadingLf = false;
        let lastEventId;
        let eventType = '';
        let dataLines = [];
        const processLine = (line) => {
            if (line === '') {
                if (dataLines.length > 0) {
                    events.push({ id: lastEventId, event: eventType || 'message', data: dataLines.join('\n'), timestamp: new Date().toISOString() });
                }
                dataLines = [];
                eventType = '';
                return events.length >= maxEvents;
            }
            if (line.startsWith(':'))
                return false;
            const colon = line.indexOf(':');
            const field = colon < 0 ? line : line.slice(0, colon);
            let value = colon < 0 ? '' : line.slice(colon + 1);
            // SSE removes exactly one ASCII space, preserving payload indentation.
            if (value.startsWith(' '))
                value = value.slice(1);
            if (field === 'data')
                dataLines.push(value);
            else if (field === 'event')
                eventType = value;
            else if (field === 'id' && !value.includes('\0'))
                lastEventId = value;
            return false;
        };
        while (true) {
            const { value, done } = await reader.read();
            if (done)
                break;
            bytes += value.byteLength;
            if (bytes > MAX_STREAM_BYTES) {
                await reader.cancel();
                return { statusCode: res.status, events, truncated: true };
            }
            let text = decoder.decode(value, { stream: true });
            if (skipLeadingLf && text.length > 0) {
                if (text.startsWith('\n'))
                    text = text.slice(1);
                skipLeadingLf = false;
            }
            const lines = (buffer + text).split(/\r\n|\r|\n/);
            buffer = lines.pop() ?? '';
            if (text.endsWith('\r'))
                skipLeadingLf = true;
            for (const line of lines) {
                if (processLine(line)) {
                    truncated = true;
                    await reader.cancel();
                    return { statusCode: res.status, events, truncated };
                }
            }
        }
        return { statusCode: res.status, events, truncated };
    }
    finally {
        clearTimeout(timeout);
        controller.abort();
        await transport.destroy();
    }
}
export async function inspectWebSocket(params) {
    const target = new URL(params.url);
    if (target.protocol !== 'ws:' && target.protocol !== 'wss:') {
        throw new Error(`Unsupported WebSocket protocol "${target.protocol}"`);
    }
    if (params.allowUrlHost) {
        const httpEquivalent = new URL(target.toString().replace(/^ws/, 'http'));
        await params.allowUrlHost(httpEquivalent);
    }
    const maxMessages = Math.min(params.maxMessages ?? 50, 200);
    const timeoutMs = params.timeoutMs ?? 3000;
    const records = [];
    const transport = streamAgent(params.allowUrlHost);
    const { dispatcher } = transport;
    return new Promise((resolve, reject) => {
        const ws = new WebSocket(target.toString(), { dispatcher });
        let settled = false;
        let connected = false;
        let bytes = 0;
        const finish = (closeCode) => {
            if (settled)
                return;
            settled = true;
            clearTimeout(timer);
            params.signal?.removeEventListener('abort', onAbort);
            try {
                if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
                    ws.close();
                }
            }
            catch {
                // ignore close errors
            }
            void transport.destroy();
            resolve({ connected, messages: records, closeCode });
        };
        const onAbort = () => finish();
        params.signal?.addEventListener('abort', onAbort, { once: true });
        const timer = setTimeout(() => finish(), timeoutMs);
        if (params.signal?.aborted) {
            finish();
            return;
        }
        ws.addEventListener('open', () => {
            connected = true;
            for (const msg of params.messages ?? []) {
                bytes += Buffer.byteLength(msg);
                if (bytes > MAX_STREAM_BYTES) {
                    finish(1009);
                    return;
                }
                ws.send(msg);
                records.push({ direction: 'sent', data: msg, timestamp: new Date().toISOString() });
            }
        });
        ws.addEventListener('message', (ev) => {
            const size = typeof ev.data === 'string' ? Buffer.byteLength(ev.data) : ev.data instanceof ArrayBuffer ? ev.data.byteLength : ev.data.size;
            bytes += size;
            if (bytes > MAX_STREAM_BYTES) {
                finish(1009);
                return;
            }
            records.push({
                direction: 'received',
                data: typeof ev.data === 'string' ? ev.data : String(ev.data),
                timestamp: new Date().toISOString(),
            });
            if (records.filter((r) => r.direction === 'received').length >= maxMessages) {
                finish(1000);
            }
        });
        ws.addEventListener('close', (ev) => finish(ev.code));
        ws.addEventListener('error', () => {
            if (settled)
                return;
            settled = true;
            if (timer)
                clearTimeout(timer);
            params.signal?.removeEventListener('abort', onAbort);
            void transport.destroy();
            reject(new Error('WebSocket connection failed'));
        });
    });
}
export function parseProtoSchema(protoText) {
    const pkgMatch = /^\s*package\s+([a-zA-Z0-9_.]+)\s*;/m.exec(protoText);
    const services = [];
    const svcRegex = /service\s+([a-zA-Z0-9_]+)\s*\{([\s\S]*?)\}/g;
    let svcMatch;
    while ((svcMatch = svcRegex.exec(protoText)) !== null) {
        const methods = [];
        const rpcRegex = /rpc\s+([a-zA-Z0-9_]+)\s*\(\s*(?:stream\s+)?([a-zA-Z0-9_.]+)\s*\)\s*returns\s*\(\s*(?:stream\s+)?([a-zA-Z0-9_.]+)\s*\)/g;
        let rpcMatch;
        while ((rpcMatch = rpcRegex.exec(svcMatch[2])) !== null) {
            methods.push({
                name: rpcMatch[1],
                inputType: rpcMatch[2],
                outputType: rpcMatch[3],
            });
        }
        services.push({ name: svcMatch[1], methods });
    }
    if (services.length === 0) {
        throw new Error('Proto schema must define at least one gRPC service');
    }
    return { packageName: pkgMatch?.[1] ?? '', services };
}
export async function invokeGrpcUnary(params) {
    params.signal?.throwIfAborted();
    const target = new URL(params.url);
    if (target.protocol !== 'http:' && target.protocol !== 'https:') {
        throw new Error('gRPC target URL must use http:// or https://');
    }
    if (params.allowUrlHost)
        await params.allowUrlHost(target);
    params.signal?.throwIfAborted();
    const timeoutMs = Math.min(Math.max(params.timeoutMs ?? 5000, 200), 15000);
    const bodyBytes = Buffer.from(params.payload, 'utf8');
    if (bodyBytes.length > MAX_STREAM_BYTES)
        throw new Error('gRPC payload exceeds the 2 MB limit');
    const frame = Buffer.alloc(5 + bodyBytes.length);
    frame.writeUInt8(0, 0);
    frame.writeUInt32BE(bodyBytes.length, 1);
    bodyBytes.copy(frame, 5);
    const path = `/${params.service}/${params.method}`;
    return await new Promise((resolve, reject) => {
        const client = http2.connect(target.origin, params.allowUrlHost === validateExecutionTarget ? { lookup: executionLookup } : {});
        let settled = false;
        const finish = (error, result) => {
            if (settled)
                return;
            settled = true;
            clearTimeout(timer);
            params.signal?.removeEventListener('abort', onAbort);
            client.destroy();
            if (error)
                reject(error);
            else
                resolve(result);
        };
        const onAbort = () => finish(new Error('gRPC request cancelled'));
        const timer = setTimeout(() => finish(new Error(`gRPC request timed out after ${timeoutMs}ms`)), timeoutMs);
        client.on('error', err => finish(err));
        const req = client.request({
            ':method': 'POST',
            ':path': path,
            'content-type': 'application/grpc',
            te: 'trailers',
        });
        const chunks = [];
        let bytes = 0;
        const resHeaders = {};
        let grpcStatus;
        req.on('response', (headers) => {
            for (const [k, v] of Object.entries(headers)) {
                if (v !== undefined)
                    resHeaders[k] = Array.isArray(v) ? v.join(', ') : String(v);
            }
            if (headers['grpc-status'] !== undefined) {
                grpcStatus = String(headers['grpc-status']);
            }
        });
        req.on('trailers', (trailers) => {
            if (trailers['grpc-status'] !== undefined) {
                grpcStatus = String(trailers['grpc-status']);
            }
        });
        req.on('data', (chunk) => {
            bytes += chunk.byteLength;
            if (bytes > MAX_STREAM_BYTES) {
                finish(new Error('gRPC response exceeds the 2 MB limit'));
                return;
            }
            chunks.push(chunk);
        });
        req.on('end', () => {
            if (settled)
                return;
            if (resHeaders[':status'] !== '200') {
                finish(new Error(`gRPC transport returned HTTP ${resHeaders[':status'] ?? 'unknown'}`));
                return;
            }
            if (grpcStatus === undefined || !/^(?:[0-9]|1[0-6])$/.test(grpcStatus)) {
                finish(new Error('gRPC response is missing a valid grpc-status'));
                return;
            }
            const raw = Buffer.concat(chunks);
            if (raw.length > 0 && (raw.length < 5 || raw[0] !== 0 || raw.readUInt32BE(1) !== raw.length - 5)) {
                finish(new Error('Invalid or unsupported unary gRPC response frame'));
                return;
            }
            finish(undefined, { grpcStatus, responseText: raw.subarray(5).toString('utf8'), headers: resHeaders });
        });
        req.on('error', (err) => {
            finish(err);
        });
        params.signal?.addEventListener('abort', onAbort, { once: true });
        if (params.signal?.aborted) {
            onAbort();
            return;
        }
        req.end(frame);
    });
}
//# sourceMappingURL=streams.js.map