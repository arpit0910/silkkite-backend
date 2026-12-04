import http2 from 'node:http2';
export async function inspectSseStream(params) {
    const target = new URL(params.url);
    if (params.allowUrlHost)
        await params.allowUrlHost(target);
    const maxEvents = Math.min(params.maxEvents ?? 50, 200);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), params.timeoutMs ?? 5000);
    const signal = AbortSignal.any([params.signal ?? new AbortController().signal, controller.signal]);
    try {
        const res = await fetch(target.toString(), {
            headers: { Accept: 'text/event-stream', ...(params.headers ?? {}) },
            signal,
        });
        const events = [];
        let truncated = false;
        if (!res.body)
            return { statusCode: res.status, events, truncated };
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        while (true) {
            const { value, done } = await reader.read();
            if (done)
                break;
            buffer += decoder.decode(value, { stream: true });
            const blocks = buffer.split(/\r?\n\r?\n/);
            buffer = blocks.pop() ?? '';
            for (const block of blocks) {
                if (!block.trim())
                    continue;
                let id;
                let event = 'message';
                const dataLines = [];
                for (const line of block.split(/\r?\n/)) {
                    if (line.startsWith('id:'))
                        id = line.slice(3).trim();
                    else if (line.startsWith('event:'))
                        event = line.slice(6).trim();
                    else if (line.startsWith('data:'))
                        dataLines.push(line.slice(5).trimStart());
                }
                events.push({ id, event, data: dataLines.join('\n'), timestamp: new Date().toISOString() });
                if (events.length >= maxEvents) {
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
    return new Promise((resolve, reject) => {
        const ws = new WebSocket(target.toString());
        let settled = false;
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
            resolve({ connected: true, messages: records, closeCode });
        };
        const onAbort = () => finish();
        params.signal?.addEventListener('abort', onAbort, { once: true });
        const timer = setTimeout(() => finish(), timeoutMs);
        ws.addEventListener('open', () => {
            for (const msg of params.messages ?? []) {
                ws.send(msg);
                records.push({ direction: 'sent', data: msg, timestamp: new Date().toISOString() });
            }
        });
        ws.addEventListener('message', (ev) => {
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
            reject(new Error(`WebSocket connection failed to ${target.toString()}`));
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
    const target = new URL(params.url);
    if (target.protocol !== 'http:' && target.protocol !== 'https:') {
        throw new Error('gRPC target URL must use http:// or https://');
    }
    if (params.allowUrlHost)
        await params.allowUrlHost(target);
    const timeoutMs = Math.min(Math.max(params.timeoutMs ?? 5000, 200), 15000);
    const bodyBytes = Buffer.from(params.payload, 'utf8');
    const frame = Buffer.alloc(5 + bodyBytes.length);
    frame.writeUInt8(0, 0);
    frame.writeUInt32BE(bodyBytes.length, 1);
    bodyBytes.copy(frame, 5);
    const path = `/${params.service}/${params.method}`;
    return await new Promise((resolve, reject) => {
        const client = http2.connect(target.origin);
        const timer = setTimeout(() => {
            client.close();
            reject(new Error(`gRPC request timed out after ${timeoutMs}ms`));
        }, timeoutMs);
        client.on('error', (err) => {
            clearTimeout(timer);
            client.close();
            reject(err);
        });
        const req = client.request({
            ':method': 'POST',
            ':path': path,
            'content-type': 'application/grpc',
            te: 'trailers',
        });
        const chunks = [];
        const resHeaders = {};
        let grpcStatus = '0';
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
        req.on('data', (chunk) => chunks.push(chunk));
        req.on('end', () => {
            clearTimeout(timer);
            client.close();
            const raw = Buffer.concat(chunks);
            const text = raw.length > 5 ? raw.subarray(5).toString('utf8') : raw.toString('utf8');
            resolve({ grpcStatus, responseText: text, headers: resHeaders });
        });
        req.on('error', (err) => {
            clearTimeout(timer);
            client.close();
            reject(err);
        });
        req.end(frame);
    });
}
//# sourceMappingURL=streams.js.map