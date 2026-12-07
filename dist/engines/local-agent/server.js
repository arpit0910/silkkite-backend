import { createServer } from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { ExecuteRequestPayloadSchema, AuthConfigSchema } from '../../contracts/index.js';
import { prepareAndExecuteHttpRequest } from '../request-engine/index.js';
import { newId } from '../../auth/session.js';
import { z } from 'zod';
export function createLocalAgentServer(config) {
    if (config.token.length < 32 || !config.origins.length || config.origins.includes('*') || !config.targets.length)
        throw new Error('Configure a strong token, explicit origins, and allowed targets.');
    const schema = ExecuteRequestPayloadSchema.extend({ collectionAuth: AuthConfigSchema.optional(), workspaceAuth: AuthConfigSchema.optional() });
    let active = 0;
    const controllers = new Set();
    const server = createServer((request, response) => {
        void (async () => {
            const origin = request.headers.origin;
            if (!origin || !config.origins.includes(origin)) {
                response.writeHead(403).end();
                return;
            }
            response.setHeader('Access-Control-Allow-Origin', origin);
            response.setHeader('Vary', 'Origin');
            response.setHeader('Cache-Control', 'no-store');
            response.setHeader('X-Content-Type-Options', 'nosniff');
            if (request.method === 'OPTIONS') {
                response.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-SilkKite-Agent-Token');
                response.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
                response.setHeader('Access-Control-Allow-Private-Network', 'true');
                response.writeHead(204).end();
                return;
            }
            const token = request.headers['x-silkkite-agent-token'];
            if (typeof token !== 'string' || Buffer.byteLength(token) !== Buffer.byteLength(config.token) || !timingSafeEqual(Buffer.from(token), Buffer.from(config.token))) {
                response.writeHead(401).end();
                return;
            }
            response.setHeader('Content-Type', 'application/json');
            if (request.url === '/health' && request.method === 'GET') {
                response.end(JSON.stringify({ version: 1, targets: config.targets }));
                return;
            }
            if (request.url !== '/execute' || request.method !== 'POST') {
                response.writeHead(404).end();
                return;
            }
            if (active >= 4) {
                response.writeHead(429).end(JSON.stringify({ message: 'Local agent is busy. Wait for a running request to finish.' }));
                return;
            }
            active++;
            const controller = new AbortController();
            controllers.add(controller);
            const timeout = setTimeout(() => controller.abort(), 120_000);
            timeout.unref();
            response.once('close', () => { if (!response.writableEnded)
                controller.abort(); });
            try {
                let size = 0;
                const chunks = [];
                for await (const chunk of request) {
                    const data = Buffer.from(chunk);
                    size += data.length;
                    if (size > 16 * 1024 * 1024) {
                        response.writeHead(413).end();
                        return;
                    }
                    chunks.push(data);
                }
                const payload = schema.parse(JSON.parse(Buffer.concat(chunks).toString('utf8')));
                const result = await prepareAndExecuteHttpRequest({ runId: newId('agent'), request: payload.request,
                    executionMode: 'local-agent', collectionAuth: payload.collectionAuth, workspaceAuth: payload.workspaceAuth,
                    scopes: { global: payload.globalVariables, collection: payload.collectionVariables, environment: payload.environmentVariables, iterationData: payload.iterationData },
                    signal: controller.signal, allowUrlHost: (url) => {
                        const host = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
                        if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || !config.targets.includes(host))
                            throw { category: 'policy_blocked', code: 'LOCAL_AGENT_TARGET_BLOCKED', message: 'This host is not in the local agent’s allowed target list.' };
                    } });
                response.end(JSON.stringify(result));
            }
            catch (error) {
                response.writeHead(error instanceof z.ZodError || error instanceof SyntaxError ? 400 : 500).end(JSON.stringify({ message: 'Local agent could not execute this request. Check its configuration and request format.' }));
            }
            finally {
                clearTimeout(timeout);
                controllers.delete(controller);
                active--;
            }
        })().catch(() => { if (!response.headersSent)
            response.writeHead(500); response.end(); });
    });
    server.on('close', () => { for (const controller of controllers)
        controller.abort(); });
    return server;
}
//# sourceMappingURL=server.js.map