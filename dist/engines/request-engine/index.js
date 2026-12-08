import { executionLookup } from './egress.js';
import http from 'node:http';
import https from 'node:https';
import { performance } from 'node:perf_hooks';
import { Agent as UndiciAgent, request as undiciRequest } from 'undici';
import { applyAuthToRequest, resolveEffectiveAuth } from '../auth-engine/index.js';
import { buildVariableTable, redactHeaders, redactText, resolveTemplate, VariableResolutionError, } from '../variable-engine/index.js';
import { buildRequestBody, buildUrlWithQuery } from './body-builder.js';
import { CookieJar, parseSetCookie } from './cookie-jar.js';
import { attachScriptResults, executeSandboxedScript } from '../script-engine/index.js';
export { CookieJar };
function matchClientCertificate(hostname, certs) {
    if (!certs || certs.length === 0)
        return undefined;
    const lowerHost = hostname.toLowerCase();
    return certs.find((c) => {
        if (c.enabled === false)
            return false;
        const pat = c.hostPattern.trim().toLowerCase();
        if (!pat)
            return false;
        if (pat === '*')
            return true;
        if (pat.startsWith('*.')) {
            const suffix = pat.slice(1); // .example.com
            return lowerHost.endsWith(suffix) || lowerHost === pat.slice(2);
        }
        return lowerHost === pat;
    });
}
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
export function classifyTransportError(err, secretValues) {
    if (err && typeof err === 'object' && 'category' in err && 'code' in err && 'message' in err) {
        const typed = err;
        return { ...typed, message: redactText(typed.message, secretValues) };
    }
    const nodeErr = err;
    const code = nodeErr?.code ?? nodeErr?.name ?? 'TRANSPORT_ERROR';
    const nestedMsg = Array.isArray(nodeErr?.errors)
        ? nodeErr.errors.map((e) => e?.message).filter(Boolean).join('; ')
        : '';
    const rawMessage = nodeErr?.message || nestedMsg || (err instanceof Error ? err.name : String(err)) || code;
    const message = redactText(rawMessage, secretValues);
    if (nodeErr?.name === 'AbortError' || code === 'ABORT_ERR') {
        return { category: 'cancelled', code: 'REQUEST_CANCELLED', message: 'Request was cancelled' };
    }
    if (code === 'UND_ERR_HEADERS_TIMEOUT' || code === 'UND_ERR_BODY_TIMEOUT' || code === 'ETIMEDOUT' || code === 'TIMEOUT') {
        return { category: 'timeout', code, message };
    }
    if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') {
        return { category: 'dns', code, message };
    }
    if (code.startsWith('ERR_TLS_') ||
        code.includes('CERT') ||
        code === 'UNABLE_TO_VERIFY_LEAF_SIGNATURE' ||
        code === 'DEPTH_ZERO_SELF_SIGNED_CERT' ||
        code === 'SELF_SIGNED_CERT_IN_CHAIN') {
        return { category: 'tls', code, message };
    }
    return { category: 'transport', code, message };
}
function shouldUseNodeHttp(headers, settings) {
    if (settings.engine === 'node-http')
        return true;
    if (settings.engine === 'undici')
        return false;
    if (settings.preserveHeaderOrder)
        return true;
    const seen = new Set();
    for (const h of headers) {
        const lower = h.key.toLowerCase();
        if (seen.has(lower))
            return true;
        seen.add(lower);
    }
    return false;
}
async function dispatchWithNodeHttp(url, method, headers, body, settings, signal, enforceDnsPolicy, clientCert) {
    const start = performance.now();
    let dnsMs = null;
    let connectMs = null;
    let tlsMs = null;
    let ttfbMs = null;
    return new Promise((resolve, reject) => {
        if (signal.aborted) {
            const abortErr = new Error('Request cancelled');
            abortErr.name = 'AbortError';
            reject(abortErr);
            return;
        }
        const isHttps = url.protocol === 'https:';
        const headerRecord = {};
        for (const h of headers) {
            const existing = headerRecord[h.key];
            if (existing === undefined) {
                headerRecord[h.key] = h.value;
            }
            else if (Array.isArray(existing)) {
                existing.push(h.value);
            }
            else {
                headerRecord[h.key] = [String(existing), h.value];
            }
        }
        const reqOptions = {
            protocol: url.protocol,
            hostname: url.hostname.replace(/^\[|\]$/g, ''),
            ...(enforceDnsPolicy ? { lookup: executionLookup } : {}),
            port: url.port || (isHttps ? 443 : 80),
            path: `${url.pathname}${url.search}`,
            method,
            headers: headerRecord,
            rejectUnauthorized: settings.verifyTls,
            timeout: settings.timeoutMs,
            ...(isHttps && clientCert
                ? {
                    cert: clientCert.certPem || undefined,
                    key: clientCert.keyPem || undefined,
                    ca: clientCert.caPem || undefined,
                    pfx: clientCert.pfxBase64 ? Buffer.from(clientCert.pfxBase64, 'base64') : undefined,
                    passphrase: clientCert.passphrase || undefined,
                }
                : {}),
        };
        const transport = isHttps ? https : http;
        const req = transport.request(reqOptions, (res) => {
            ttfbMs = Math.max(0, performance.now() - start);
            const downloadStart = performance.now();
            const chunks = [];
            let totalBytes = 0;
            let truncated = false;
            const parsedHeaders = [];
            for (let i = 0; i < res.rawHeaders.length; i += 2) {
                const name = res.rawHeaders[i];
                const value = res.rawHeaders[i + 1] ?? '';
                if (name !== undefined)
                    parsedHeaders.push({ name, value });
            }
            res.on('data', (chunk) => {
                if (totalBytes + chunk.length > settings.maxResponseBytes) {
                    const remaining = settings.maxResponseBytes - totalBytes;
                    if (remaining > 0) {
                        chunks.push(chunk.subarray(0, remaining));
                        totalBytes += remaining;
                    }
                    truncated = true;
                    res.destroy();
                    return;
                }
                chunks.push(chunk);
                totalBytes += chunk.length;
            });
            const finalize = () => {
                cleanup();
                resolve({
                    statusCode: res.statusCode ?? 0,
                    statusText: res.statusMessage ?? '',
                    headers: parsedHeaders,
                    body: Buffer.concat(chunks),
                    truncated,
                    dnsMs,
                    connectMs,
                    tlsMs,
                    ttfbMs,
                    downloadMs: Math.max(0, performance.now() - downloadStart),
                });
            };
            res.on('end', finalize);
            res.on('close', () => {
                if (truncated)
                    finalize();
            });
            res.on('error', (err) => {
                cleanup();
                reject(err);
            });
        });
        req.on('socket', (socket) => {
            const socketStart = performance.now();
            socket.on('lookup', () => {
                dnsMs = Math.max(0, performance.now() - socketStart);
            });
            socket.on('connect', () => {
                connectMs = Math.max(0, performance.now() - socketStart);
            });
            socket.on('secureConnect', () => {
                tlsMs = Math.max(0, performance.now() - socketStart);
            });
        });
        const onAbort = () => {
            const abortErr = new Error('Request cancelled');
            abortErr.name = 'AbortError';
            req.destroy(abortErr);
        };
        signal.addEventListener('abort', onAbort, { once: true });
        const cleanup = () => signal.removeEventListener('abort', onAbort);
        req.on('timeout', () => {
            const err = new Error(`Request timed out after ${settings.timeoutMs}ms`);
            err.code = 'ETIMEDOUT';
            req.destroy(err);
        });
        req.on('error', (err) => {
            cleanup();
            reject(err);
        });
        if (body && body.length > 0)
            req.write(body);
        req.end();
    });
}
async function dispatchWithUndici(url, method, headers, body, settings, signal, enforceDnsPolicy) {
    const start = performance.now();
    const dispatcher = new UndiciAgent({
        connect: {
            ...(enforceDnsPolicy ? { lookup: executionLookup } : {}),
            rejectUnauthorized: settings.verifyTls,
            timeout: settings.timeoutMs,
        },
        headersTimeout: settings.timeoutMs,
        bodyTimeout: settings.timeoutMs,
    });
    try {
        const headerRecord = {};
        for (const h of headers) {
            const existing = headerRecord[h.key];
            if (existing === undefined)
                headerRecord[h.key] = h.value;
            else if (Array.isArray(existing))
                existing.push(h.value);
            else
                headerRecord[h.key] = [existing, h.value];
        }
        const res = await undiciRequest(url.toString(), {
            method,
            headers: headerRecord,
            body: body ?? undefined,
            dispatcher,
            signal,
        });
        const ttfbMs = Math.max(0, performance.now() - start);
        const downloadStart = performance.now();
        const parsedHeaders = [];
        for (const [name, value] of Object.entries(res.headers)) {
            if (value === undefined)
                continue;
            if (Array.isArray(value)) {
                for (const item of value)
                    parsedHeaders.push({ name, value: item });
            }
            else {
                parsedHeaders.push({ name, value });
            }
        }
        const chunks = [];
        let totalBytes = 0;
        let truncated = false;
        for await (const rawChunk of res.body) {
            const chunk = Buffer.isBuffer(rawChunk) ? rawChunk : Buffer.from(rawChunk);
            if (totalBytes + chunk.length > settings.maxResponseBytes) {
                const remaining = settings.maxResponseBytes - totalBytes;
                if (remaining > 0) {
                    chunks.push(chunk.subarray(0, remaining));
                    totalBytes += remaining;
                }
                truncated = true;
                break;
            }
            chunks.push(chunk);
            totalBytes += chunk.length;
        }
        return {
            statusCode: res.statusCode,
            statusText: http.STATUS_CODES[res.statusCode] ?? '',
            headers: parsedHeaders,
            body: Buffer.concat(chunks),
            truncated,
            dnsMs: null,
            connectMs: null,
            tlsMs: null,
            ttfbMs,
            downloadMs: Math.max(0, performance.now() - downloadStart),
        };
    }
    finally {
        await dispatcher.close();
    }
}
function isTextContentType(contentType) {
    if (!contentType)
        return true;
    const lower = contentType.toLowerCase();
    return (lower.includes('text/') ||
        lower.includes('application/json') ||
        lower.includes('+json') ||
        lower.includes('application/xml') ||
        lower.includes('+xml') ||
        lower.includes('application/javascript') ||
        lower.includes('application/x-www-form-urlencoded'));
}
function raceWithAbort(promise, signal) {
    if (signal.aborted) {
        const abortErr = new Error('Request cancelled');
        abortErr.name = 'AbortError';
        return Promise.reject(abortErr);
    }
    let onAbort;
    return Promise.race([
        Promise.resolve(promise),
        new Promise((_, reject) => {
            onAbort = () => {
                const abortErr = new Error('Request cancelled');
                abortErr.name = 'AbortError';
                reject(abortErr);
            };
            signal.addEventListener('abort', onAbort, { once: true });
        }),
    ]).finally(() => {
        if (onAbort)
            signal.removeEventListener('abort', onAbort);
    });
}
export class HttpProtocolAdapter {
    defaultOptions;
    protocols = ['http', 'graphql'];
    constructor(defaultOptions = {}) {
        this.defaultOptions = defaultOptions;
    }
    async execute(context, options = {}) {
        const startedAt = new Date().toISOString();
        const overallStart = performance.now();
        const jar = options.cookieJar ?? this.defaultOptions.cookieJar ?? new CookieJar();
        const allowUrlHost = options.allowUrlHost ?? this.defaultOptions.allowUrlHost;
        const { request } = context;
        try {
            context.onEvent?.({ type: 'started', runId: context.runId, timestamp: startedAt });
            let currentUrl = buildUrlWithQuery(context.resolvedUrl, context.resolvedQueryParams);
            let currentMethod = request.method.toUpperCase();
            let currentHeaders = [...context.resolvedHeaders];
            const table = await buildVariableTable(options.scopes ?? this.defaultOptions.scopes ?? {}, context.secretProvider);
            for (const sv of context.secretValues)
                table.secretValues.add(sv);
            const builtBody = buildRequestBody(request.body, table);
            let currentBody = builtBody.buffer;
            const ctIdx = currentHeaders.findIndex((h) => h.key.toLowerCase() === 'content-type');
            if (builtBody.contentType) {
                if (ctIdx === -1) {
                    currentHeaders.push({ key: 'Content-Type', value: builtBody.contentType });
                }
                else if (builtBody.boundary &&
                    !/\bboundary=/i.test(currentHeaders[ctIdx].value)) {
                    currentHeaders[ctIdx] = {
                        ...currentHeaders[ctIdx],
                        value: `${currentHeaders[ctIdx].value}; boundary=${builtBody.boundary}`,
                    };
                }
            }
            const initialOrigin = currentUrl.origin;
            let hops = 0;
            let hopResponse = null;
            while (true) {
                if (allowUrlHost) {
                    await raceWithAbort(allowUrlHost(currentUrl), context.signal);
                }
                const hopHeaders = [...currentHeaders];
                if (request.settings.sendCookies) {
                    const cookieHeader = jar.getCookieHeader(currentUrl);
                    if (cookieHeader && !hopHeaders.some((h) => h.key.toLowerCase() === 'cookie')) {
                        hopHeaders.push({ key: 'Cookie', value: cookieHeader });
                    }
                }
                const matchedCert = matchClientCertificate(currentUrl.hostname, options.clientCertificates ?? this.defaultOptions.clientCertificates);
                const useNodeHttp = Boolean(matchedCert) || shouldUseNodeHttp(hopHeaders, request.settings);
                const maxRetries = Math.min(5, Math.max(0, request.settings.retryCount ?? 0));
                const retryDelayMs = Math.min(30_000, Math.max(100, request.settings.retryDelayMs ?? 500));
                const dispatchOnce = () => useNodeHttp
                    ? dispatchWithNodeHttp(currentUrl, currentMethod, hopHeaders, currentBody, request.settings, context.signal, context.executionMode !== 'local-agent', matchedCert)
                    : dispatchWithUndici(currentUrl, currentMethod, hopHeaders, currentBody, request.settings, context.signal, context.executionMode !== 'local-agent');
                let attempt = 0;
                while (true) {
                    try {
                        hopResponse = await dispatchOnce();
                        if (hopResponse.statusCode >= 500 && attempt < maxRetries && !context.signal.aborted) {
                            attempt += 1;
                            await raceWithAbort(new Promise((r) => setTimeout(r, retryDelayMs)), context.signal);
                            continue;
                        }
                        break;
                    }
                    catch (err) {
                        if (attempt < maxRetries && !context.signal.aborted) {
                            attempt += 1;
                            await raceWithAbort(new Promise((r) => setTimeout(r, retryDelayMs)), context.signal);
                            continue;
                        }
                        throw err;
                    }
                }
                if (request.settings.storeCookies) {
                    const setCookies = hopResponse.headers
                        .filter((h) => h.name.toLowerCase() === 'set-cookie')
                        .map((h) => h.value);
                    jar.setFromHeaders(currentUrl, setCookies);
                }
                if (request.settings.followRedirects && REDIRECT_STATUSES.has(hopResponse.statusCode)) {
                    const locationHeader = hopResponse.headers.find((h) => h.name.toLowerCase() === 'location');
                    if (locationHeader?.value) {
                        if (hops >= request.settings.maxRedirects) {
                            throw {
                                category: 'redirect',
                                code: 'MAX_REDIRECTS_EXCEEDED',
                                message: `Exceeded maximum redirect limit (${request.settings.maxRedirects})`,
                            };
                        }
                        hops += 1;
                        const nextUrl = new URL(locationHeader.value, currentUrl);
                        if (nextUrl.origin !== initialOrigin &&
                            !request.settings.forwardAuthOnCrossOriginRedirect) {
                            currentHeaders = currentHeaders.filter((h) => {
                                const lower = h.key.toLowerCase();
                                return lower !== 'authorization' && lower !== 'cookie' && lower !== 'x-api-key';
                            });
                        }
                        if (hopResponse.statusCode === 303 ||
                            ((hopResponse.statusCode === 301 || hopResponse.statusCode === 302) &&
                                currentMethod === 'POST')) {
                            currentMethod = 'GET';
                            currentBody = null;
                        }
                        currentUrl = nextUrl;
                        continue;
                    }
                }
                break;
            }
            const contentTypeHeader = hopResponse.headers.find((h) => h.name.toLowerCase() === 'content-type')?.value ?? null;
            const isText = isTextContentType(contentTypeHeader);
            const parsedCookies = hopResponse.headers
                .filter((h) => h.name.toLowerCase() === 'set-cookie')
                .map((h) => parseSetCookie(h.value, currentUrl))
                .filter((c) => c !== null);
            const finishedAt = new Date().toISOString();
            const result = {
                runId: context.runId,
                requestId: request.id,
                executionMode: context.executionMode,
                status: 'completed',
                statusCode: hopResponse.statusCode,
                statusText: hopResponse.statusText,
                headers: hopResponse.headers,
                cookies: parsedCookies,
                bodyText: isText ? hopResponse.body.toString('utf8') : null,
                bodyBase64: !isText || hopResponse.body.length <= 2 * 1024 * 1024
                    ? hopResponse.body.toString('base64')
                    : null,
                contentType: contentTypeHeader,
                byteCount: hopResponse.body.length,
                truncated: hopResponse.truncated,
                timings: {
                    totalMs: Math.max(0, performance.now() - overallStart),
                    dnsMs: hopResponse.dnsMs,
                    connectMs: hopResponse.connectMs,
                    tlsMs: hopResponse.tlsMs,
                    ttfbMs: hopResponse.ttfbMs,
                    downloadMs: hopResponse.downloadMs,
                },
                assertions: [],
                consoleOutput: [],
                error: null,
                redactedRequest: {
                    method: currentMethod,
                    url: redactText(currentUrl.toString(), table.secretValues),
                    headers: redactHeaders(currentHeaders.map((h, i) => ({ id: `rh-${i}`, key: h.key, value: h.value, enabled: true })), table.secretValues),
                },
                startedAt,
                finishedAt,
            };
            context.onEvent?.({ type: 'completed', runId: context.runId, result });
            return result;
        }
        catch (err) {
            const classified = classifyTransportError(err, context.secretValues);
            const finishedAt = new Date().toISOString();
            const status = classified.category === 'cancelled' ? 'cancelled' : 'failed';
            if (status === 'cancelled') {
                context.onEvent?.({ type: 'cancelled', runId: context.runId, timestamp: finishedAt });
            }
            else {
                context.onEvent?.({ type: 'failed', runId: context.runId, error: classified });
            }
            return {
                runId: context.runId,
                requestId: request.id,
                executionMode: context.executionMode,
                status,
                statusCode: null,
                statusText: '',
                headers: [],
                cookies: [],
                bodyText: null,
                bodyBase64: null,
                contentType: null,
                byteCount: 0,
                truncated: false,
                timings: {
                    totalMs: Math.max(0, performance.now() - overallStart),
                    dnsMs: null,
                    connectMs: null,
                    tlsMs: null,
                    ttfbMs: null,
                    downloadMs: null,
                },
                assertions: [],
                consoleOutput: [],
                error: classified,
                startedAt,
                finishedAt,
            };
        }
    }
}
export async function prepareAndExecuteHttpRequest(params) {
    const controller = new AbortController();
    const timeoutReason = new Error('Request timed out');
    const signal = AbortSignal.any([params.signal ?? new AbortController().signal, controller.signal]);
    const timeout = setTimeout(() => controller.abort(timeoutReason), params.request.settings.timeoutMs);
    const startedAt = new Date().toISOString();
    try {
        const initialTable = await buildVariableTable(params.scopes ?? {}, params.secretProvider);
        const varRecord = {};
        for (const [k, v] of initialTable.entries.entries()) {
            varRecord[k] = v.value;
        }
        const scriptSendRequest = async (subReq) => {
            let targetUrl = new URL(subReq.url);
            let method = (subReq.method ?? 'GET').toUpperCase();
            let body = subReq.body;
            const headers = new Headers(subReq.headers);
            for (let redirects = 0;; redirects++) {
                if (params.allowUrlHost)
                    await params.allowUrlHost(targetUrl);
                const res = await fetch(targetUrl, { method, headers, body, signal, redirect: 'manual' });
                const location = res.headers.get('location');
                if ([301, 302, 303, 307, 308].includes(res.status) && location) {
                    await res.body?.cancel();
                    if (redirects >= params.request.settings.maxRedirects)
                        throw new Error('Script subrequest exceeded the redirect limit');
                    const next = new URL(location, targetUrl);
                    if (next.origin !== targetUrl.origin) {
                        headers.delete('authorization');
                        headers.delete('cookie');
                        headers.delete('proxy-authorization');
                    }
                    if (res.status === 303 || ((res.status === 301 || res.status === 302) && method === 'POST')) {
                        method = 'GET';
                        body = undefined;
                        headers.delete('content-type');
                        headers.delete('content-length');
                    }
                    targetUrl = next;
                    continue;
                }
                const reader = res.body?.getReader();
                const chunks = [];
                let bytes = 0;
                if (reader) {
                    try {
                        for (;;) {
                            const chunk = await reader.read();
                            if (chunk.done)
                                break;
                            bytes += chunk.value.byteLength;
                            if (bytes > params.request.settings.maxResponseBytes)
                                throw new Error('Script subrequest response exceeded the size limit');
                            chunks.push(chunk.value);
                        }
                    }
                    finally {
                        await reader.cancel();
                        reader.releaseLock();
                    }
                }
                const bodyText = Buffer.concat(chunks).toString('utf8');
                const hdrs = [];
                res.headers.forEach((value, key) => hdrs.push({ key, value }));
                return { code: res.status, status: res.statusText, headers: hdrs, bodyText };
            }
        };
        const preScriptOut = await executeSandboxedScript({
            phase: 'preRequest',
            code: params.request.scripts.preRequest.code,
            approved: params.request.scripts.preRequest.approved,
            requestContext: {
                name: params.request.name,
                url: params.request.urlTemplate,
                method: params.request.method,
                headers: params.request.headers.filter((h) => h.enabled).map((h) => ({ key: h.key, value: h.value })),
            },
            variables: varRecord,
            sendRequest: scriptSendRequest,
        });
        const mergedScopes = {
            ...params.scopes,
            localRuntime: {
                ...(params.scopes?.localRuntime ?? {}),
                ...preScriptOut.updatedVariables,
            },
        };
        const table = await buildVariableTable(mergedScopes, params.secretProvider);
        const resolvedUrl = resolveTemplate(params.request.urlTemplate, table);
        const resolvedQueryParams = params.request.queryParams
            .filter((q) => q.enabled && q.key !== '')
            .map((q) => ({ key: resolveTemplate(q.key, table), value: resolveTemplate(q.value, table) }));
        const resolvedHeaders = params.request.headers
            .filter((h) => h.enabled && h.key !== '')
            .map((h) => ({ key: resolveTemplate(h.key, table), value: resolveTemplate(h.value, table) }));
        for (const mut of preScriptOut.headerMutations ?? []) {
            if (mut.action === 'remove') {
                const lower = mut.key.toLowerCase();
                for (let i = resolvedHeaders.length - 1; i >= 0; i -= 1) {
                    if (resolvedHeaders[i].key.toLowerCase() === lower)
                        resolvedHeaders.splice(i, 1);
                }
            }
            else if (mut.action === 'upsert') {
                const lower = mut.key.toLowerCase();
                const idx = resolvedHeaders.findIndex((h) => h.key.toLowerCase() === lower);
                if (idx >= 0)
                    resolvedHeaders[idx] = { key: mut.key, value: mut.value ?? '' };
                else
                    resolvedHeaders.push({ key: mut.key, value: mut.value ?? '' });
            }
            else if (mut.action === 'add') {
                resolvedHeaders.push({ key: mut.key, value: mut.value ?? '' });
            }
        }
        const effectiveAuth = resolveEffectiveAuth({
            requestAuth: params.request.auth,
            folderAuths: params.folderAuths,
            collectionAuth: params.collectionAuth,
            workspaceAuth: params.workspaceAuth,
        });
        let parsedAuthUrl;
        try {
            parsedAuthUrl = new URL(resolvedUrl);
        }
        catch {
            parsedAuthUrl = undefined;
        }
        const appliedAuth = applyAuthToRequest(effectiveAuth, table, parsedAuthUrl
            ? { method: params.request.method, url: parsedAuthUrl, headers: resolvedHeaders }
            : undefined);
        for (const s of appliedAuth.secretValues)
            table.secretValues.add(s);
        const mergedHeaders = [...resolvedHeaders];
        for (const ah of appliedAuth.headers) {
            if (!mergedHeaders.some((h) => h.key.toLowerCase() === ah.key.toLowerCase())) {
                mergedHeaders.push(ah);
            }
        }
        const mergedQuery = [...resolvedQueryParams, ...appliedAuth.queryParams];
        const adapter = new HttpProtocolAdapter({
            scopes: mergedScopes,
            cookieJar: params.cookieJar,
            allowUrlHost: params.allowUrlHost,
            clientCertificates: params.clientCertificates,
        });
        const result = await adapter.execute({
            runId: params.runId,
            request: params.request,
            resolvedUrl,
            resolvedHeaders: mergedHeaders,
            resolvedQueryParams: mergedQuery,
            resolvedAuth: effectiveAuth,
            secretValues: Array.from(table.secretValues),
            executionMode: params.executionMode,
            signal,
            secretProvider: params.secretProvider,
            onEvent: params.onEvent,
        });
        if (signal.reason === timeoutReason && result.status !== 'completed') {
            return attachScriptResults({ ...result, status: 'failed', error: { category: 'timeout', code: 'TIMEOUT', message: `Request timed out after ${params.request.settings.timeoutMs}ms` } }, preScriptOut.assertions, preScriptOut.consoleOutput);
        }
        const postVars = {};
        for (const [k, v] of table.entries.entries()) {
            postVars[k] = v.value;
        }
        const postScriptOut = result.status === 'completed'
            ? await executeSandboxedScript({
                phase: 'postResponse',
                code: params.request.scripts.postResponse.code,
                approved: params.request.scripts.postResponse.approved,
                requestContext: {
                    name: params.request.name,
                    url: resolvedUrl,
                    method: params.request.method,
                    headers: mergedHeaders,
                },
                responseContext: {
                    code: result.statusCode ?? 0,
                    status: result.statusText,
                    responseTime: result.timings.totalMs,
                    headers: result.headers,
                    cookies: result.cookies.map((c) => ({ name: c.name, value: c.value })),
                    bodyText: result.bodyText,
                },
                variables: postVars,
                sendRequest: scriptSendRequest,
            })
            : { assertions: [], consoleOutput: [], updatedVariables: {}, collectionUpdates: {}, environmentUnsets: [], collectionUnsets: [], error: null };
        if (params.onNextRequest && postScriptOut.nextRequest !== undefined) {
            params.onNextRequest(postScriptOut.nextRequest);
        }
        if (params.onScriptVariables) {
            const colUpdates = { ...(preScriptOut.collectionUpdates ?? {}), ...(postScriptOut.collectionUpdates ?? {}) };
            const colUnsets = Array.from(new Set([...(preScriptOut.collectionUnsets ?? []), ...(postScriptOut.collectionUnsets ?? [])]));
            const envUpdates = { ...preScriptOut.updatedVariables, ...postScriptOut.updatedVariables };
            for (const k of Object.keys(colUpdates)) {
                if (!(k in (preScriptOut.collectionUpdates ?? {})) || k in envUpdates) {
                    // keep envUpdates for environment/variables.set; colUpdates handled separately
                }
            }
            const envUnsets = Array.from(new Set([...(preScriptOut.environmentUnsets ?? []), ...(postScriptOut.environmentUnsets ?? [])]));
            if (Object.keys(colUpdates).length > 0 ||
                colUnsets.length > 0 ||
                Object.keys(envUpdates).length > 0 ||
                envUnsets.length > 0) {
                await params.onScriptVariables({
                    collectionUpdates: colUpdates,
                    collectionUnsets: colUnsets,
                    environmentUpdates: envUpdates,
                    environmentUnsets: envUnsets,
                });
            }
        }
        return attachScriptResults(result, [...preScriptOut.assertions, ...postScriptOut.assertions], [...preScriptOut.consoleOutput, ...postScriptOut.consoleOutput], postScriptOut.visualizer);
    }
    catch (err) {
        const isTimeout = signal.reason === timeoutReason;
        const isVarErr = err instanceof VariableResolutionError;
        const error = isTimeout
            ? { category: 'timeout', code: 'TIMEOUT', message: `Request timed out after ${params.request.settings.timeoutMs}ms` }
            : isVarErr
                ? { category: 'variable', code: err.code, message: err.message }
                : classifyTransportError(err, []);
        return {
            runId: params.runId,
            requestId: params.request.id,
            executionMode: params.executionMode,
            status: error.category === 'cancelled' ? 'cancelled' : 'failed',
            statusCode: null,
            statusText: '',
            headers: [],
            cookies: [],
            bodyText: null,
            bodyBase64: null,
            contentType: null,
            byteCount: 0,
            truncated: false,
            timings: { totalMs: 0, dnsMs: null, connectMs: null, tlsMs: null, ttfbMs: null, downloadMs: null },
            assertions: [],
            consoleOutput: [],
            error,
            startedAt,
            finishedAt: new Date().toISOString(),
        };
    }
    finally {
        clearTimeout(timeout);
    }
}
//# sourceMappingURL=index.js.map