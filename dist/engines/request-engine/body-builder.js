import { randomUUID } from 'node:crypto';
import { resolveTemplate } from '../variable-engine/index.js';
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
export function buildRequestBody(body, table) {
    switch (body.mode) {
        case 'none':
            return { buffer: null, contentType: null };
        case 'raw': {
            const resolved = resolveTemplate(body.raw, table);
            const mimeByLang = {
                json: 'application/json',
                xml: 'application/xml',
                html: 'text/html',
                javascript: 'application/javascript',
                text: 'text/plain',
            };
            return {
                buffer: Buffer.from(resolved, 'utf8'),
                contentType: mimeByLang[body.language] ?? 'text/plain',
            };
        }
        case 'urlencoded': {
            const pairs = [];
            for (const entry of body.entries) {
                if (!entry.enabled || !entry.key)
                    continue;
                const k = encodeURIComponent(resolveTemplate(entry.key, table));
                const v = encodeURIComponent(resolveTemplate(entry.value, table));
                pairs.push(`${k}=${v}`);
            }
            return {
                buffer: Buffer.from(pairs.join('&'), 'utf8'),
                contentType: 'application/x-www-form-urlencoded',
            };
        }
        case 'multipart': {
            const boundary = `----PostpeckerBoundary${randomUUID().replace(/-/g, '')}`;
            const chunks = [];
            let totalFileBytes = 0;
            for (const entry of body.entries) {
                if (!entry.enabled || !entry.key)
                    continue;
                const key = resolveTemplate(entry.key, table).replace(/"/g, '\\"');
                if (entry.fieldType === 'text') {
                    const val = resolveTemplate(entry.value, table);
                    const ctHeader = entry.contentType ? `Content-Type: ${entry.contentType}\r\n` : '';
                    chunks.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${key}"\r\n${ctHeader}\r\n${val}\r\n`, 'utf8'));
                }
                else {
                    const fileName = resolveTemplate(entry.fileName || 'upload.bin', table).replace(/"/g, '\\"');
                    const mime = entry.mimeType || 'application/octet-stream';
                    const fileBytes = entry.contentBase64
                        ? Buffer.from(entry.contentBase64, 'base64')
                        : Buffer.alloc(0);
                    totalFileBytes += fileBytes.length;
                    if (totalFileBytes > MAX_UPLOAD_BYTES) {
                        throw new Error(`Multipart upload exceeds maximum size of ${MAX_UPLOAD_BYTES} bytes`);
                    }
                    chunks.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${key}"; filename="${fileName}"\r\nContent-Type: ${mime}\r\n\r\n`, 'utf8'));
                    chunks.push(fileBytes);
                    chunks.push(Buffer.from('\r\n', 'utf8'));
                }
            }
            chunks.push(Buffer.from(`--${boundary}--\r\n`, 'utf8'));
            return {
                buffer: Buffer.concat(chunks),
                contentType: `multipart/form-data; boundary=${boundary}`,
                boundary,
            };
        }
        case 'binary': {
            const buf = body.contentBase64 ? Buffer.from(body.contentBase64, 'base64') : Buffer.alloc(0);
            if (buf.length > MAX_UPLOAD_BYTES) {
                throw new Error(`Binary upload exceeds maximum size of ${MAX_UPLOAD_BYTES} bytes`);
            }
            return { buffer: buf, contentType: body.mimeType || 'application/octet-stream' };
        }
        case 'graphql': {
            const query = resolveTemplate(body.query, table);
            let variablesObj = {};
            const rawVars = resolveTemplate(body.variables || '{}', table).trim();
            if (rawVars) {
                try {
                    variablesObj = JSON.parse(rawVars);
                }
                catch {
                    variablesObj = rawVars;
                }
            }
            return {
                buffer: Buffer.from(JSON.stringify({ query, variables: variablesObj }), 'utf8'),
                contentType: 'application/json',
            };
        }
    }
}
export function buildUrlWithQuery(baseUrl, queryParams) {
    const url = new URL(baseUrl);
    if (queryParams.length > 0) {
        const existingSearch = url.search.startsWith('?') ? url.search.slice(1) : '';
        const extraPairs = queryParams.map((q) => `${encodeURIComponent(q.key)}=${encodeURIComponent(q.value)}`);
        const combined = [existingSearch, ...extraPairs].filter(Boolean).join('&');
        url.search = combined ? `?${combined}` : '';
    }
    return url;
}
//# sourceMappingURL=body-builder.js.map