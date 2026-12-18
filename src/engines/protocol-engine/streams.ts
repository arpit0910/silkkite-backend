import http2 from 'node:http2';
import { Agent, fetch, WebSocket } from 'undici';
import { executionLookup, validateExecutionTarget } from '../request-engine/egress.js';

const MAX_STREAM_BYTES = 2_097_152;
function streamAgent(policy?: (url: URL) => Promise<void> | void) {
  return new Agent({ webSocket: { maxPayloadSize: MAX_STREAM_BYTES, maxFragments: 1000 }, connect: policy === validateExecutionTarget ? { lookup: executionLookup } : {} });
}

export interface SseEventRecord {
  id?: string;
  event: string;
  data: string;
  timestamp: string;
}

export async function inspectSseStream(params: {
  url: string;
  headers?: Record<string, string>;
  maxEvents?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
  allowUrlHost?: (url: URL) => Promise<void> | void;
}): Promise<{ statusCode: number; events: SseEventRecord[]; truncated: boolean }> {
  const target = new URL(params.url);
  if (params.allowUrlHost) await params.allowUrlHost(target);

  const maxEvents = Math.min(params.maxEvents ?? 50, 200);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), params.timeoutMs ?? 5000);
  const signal = AbortSignal.any([params.signal ?? new AbortController().signal, controller.signal]);
  const dispatcher = streamAgent(params.allowUrlHost);

  try {
    const res = await fetch(target.toString(), {
      headers: { Accept: 'text/event-stream', ...(params.headers ?? {}) },
      signal,
      dispatcher,
      redirect: 'manual',
    });
    const events: SseEventRecord[] = [];
    let truncated = false;
    if (!res.body) return { statusCode: res.status, events, truncated };

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let bytes = 0;

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_STREAM_BYTES) { await reader.cancel(); return { statusCode: res.status, events, truncated: true }; }
      buffer += decoder.decode(value, { stream: true });
      const blocks = buffer.split(/\r?\n\r?\n/);
      buffer = blocks.pop() ?? '';
      for (const block of blocks) {
        if (!block.trim()) continue;
        let id: string | undefined;
        let event = 'message';
        const dataLines: string[] = [];
        for (const line of block.split(/\r?\n/)) {
          if (line.startsWith('id:')) id = line.slice(3).trim();
          else if (line.startsWith('event:')) event = line.slice(6).trim();
          else if (line.startsWith('data:')) dataLines.push(line.slice(5).trimStart());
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
  } finally {
    clearTimeout(timeout);
    controller.abort();
    await dispatcher.close();
  }
}

export interface WsMessageRecord {
  direction: 'sent' | 'received';
  data: string;
  timestamp: string;
}

export async function inspectWebSocket(params: {
  url: string;
  messages?: string[];
  maxMessages?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
  allowUrlHost?: (url: URL) => Promise<void> | void;
}): Promise<{ connected: boolean; messages: WsMessageRecord[]; closeCode?: number }> {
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
  const records: WsMessageRecord[] = [];
  const dispatcher = streamAgent(params.allowUrlHost);

  return new Promise<{ connected: boolean; messages: WsMessageRecord[]; closeCode?: number }>((resolve, reject) => {
    const ws = new WebSocket(target.toString(), { dispatcher });
    let settled = false;
    let connected = false;
    let bytes = 0;

    const finish = (closeCode?: number) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      params.signal?.removeEventListener('abort', onAbort);
      try {
        if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
          ws.close();
        }
      } catch {
        // ignore close errors
      }
      void dispatcher.destroy();
      resolve({ connected, messages: records, closeCode });
    };

    const onAbort = () => finish();
    params.signal?.addEventListener('abort', onAbort, { once: true });
    const timer = setTimeout(() => finish(), timeoutMs);
    if (params.signal?.aborted) { finish(); return; }

    ws.addEventListener('open', () => {
      connected = true;
      for (const msg of params.messages ?? []) {
        bytes += Buffer.byteLength(msg);
        if (bytes > MAX_STREAM_BYTES) { finish(1009); return; }
        ws.send(msg);
        records.push({ direction: 'sent', data: msg, timestamp: new Date().toISOString() });
      }
    });

    ws.addEventListener('message', (ev) => {
      const size = typeof ev.data === 'string' ? Buffer.byteLength(ev.data) : ev.data instanceof ArrayBuffer ? ev.data.byteLength : ev.data.size;
      bytes += size;
      if (bytes > MAX_STREAM_BYTES) { finish(1009); return; }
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
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      params.signal?.removeEventListener('abort', onAbort);
      void dispatcher.destroy();
      reject(new Error('WebSocket connection failed'));
    });
  });
}

export interface GrpcServiceDefinition {
  packageName: string;
  services: Array<{
    name: string;
    methods: Array<{ name: string; inputType: string; outputType: string }>;
  }>;
}

export function parseProtoSchema(protoText: string): GrpcServiceDefinition {
  const pkgMatch = /^\s*package\s+([a-zA-Z0-9_.]+)\s*;/m.exec(protoText);
  const services: GrpcServiceDefinition['services'] = [];
  const svcRegex = /service\s+([a-zA-Z0-9_]+)\s*\{([\s\S]*?)\}/g;
  let svcMatch: RegExpExecArray | null;
  while ((svcMatch = svcRegex.exec(protoText)) !== null) {
    const methods: Array<{ name: string; inputType: string; outputType: string }> = [];
    const rpcRegex =
      /rpc\s+([a-zA-Z0-9_]+)\s*\(\s*(?:stream\s+)?([a-zA-Z0-9_.]+)\s*\)\s*returns\s*\(\s*(?:stream\s+)?([a-zA-Z0-9_.]+)\s*\)/g;
    let rpcMatch: RegExpExecArray | null;
    while ((rpcMatch = rpcRegex.exec(svcMatch[2]!)) !== null) {
      methods.push({
        name: rpcMatch[1]!,
        inputType: rpcMatch[2]!,
        outputType: rpcMatch[3]!,
      });
    }
    services.push({ name: svcMatch[1]!, methods });
  }
  if (services.length === 0) {
    throw new Error('Proto schema must define at least one gRPC service');
  }
  return { packageName: pkgMatch?.[1] ?? '', services };
}

export async function invokeGrpcUnary(params: {
  url: string;
  service: string;
  method: string;
  payload: string;
  timeoutMs?: number;
  allowUrlHost?: (url: URL) => Promise<void> | void;
}): Promise<{ grpcStatus: string; responseText: string; headers: Record<string, string> }> {
  const target = new URL(params.url);
  if (target.protocol !== 'http:' && target.protocol !== 'https:') {
    throw new Error('gRPC target URL must use http:// or https://');
  }
  if (params.allowUrlHost) await params.allowUrlHost(target);

  const timeoutMs = Math.min(Math.max(params.timeoutMs ?? 5000, 200), 15000);
  const bodyBytes = Buffer.from(params.payload, 'utf8');
  if (bodyBytes.length > MAX_STREAM_BYTES) throw new Error('gRPC payload exceeds the 2 MB limit');
  const frame = Buffer.alloc(5 + bodyBytes.length);
  frame.writeUInt8(0, 0);
  frame.writeUInt32BE(bodyBytes.length, 1);
  bodyBytes.copy(frame, 5);

  const path = `/${params.service}/${params.method}`;

  return await new Promise((resolve, reject) => {
    const client = http2.connect(target.origin, params.allowUrlHost === validateExecutionTarget ? { lookup: executionLookup } : {});
    const timer = setTimeout(() => {
      client.destroy();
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

    const chunks: Buffer[] = [];
    let bytes = 0;
    const resHeaders: Record<string, string> = {};
    let grpcStatus = '0';

    req.on('response', (headers) => {
      for (const [k, v] of Object.entries(headers)) {
        if (v !== undefined) resHeaders[k] = Array.isArray(v) ? v.join(', ') : String(v);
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

    req.on('data', (chunk: Buffer) => {
      bytes += chunk.byteLength;
      if (bytes > MAX_STREAM_BYTES) { clearTimeout(timer); client.destroy(); reject(new Error('gRPC response exceeds the 2 MB limit')); return; }
      chunks.push(chunk);
    });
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
