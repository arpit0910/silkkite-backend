import { createHash, createHmac } from 'node:crypto';
import { parseOpenApiText } from '../import-export/openapi.js';
function resolveLocalRef(doc, ref, seen = new Set()) {
    if (!ref.startsWith('#/') || seen.has(ref))
        return undefined;
    seen.add(ref);
    const parts = ref.slice(2).split('/').map((p) => p.replace(/~1/g, '/').replace(/~0/g, '~'));
    let cur = doc;
    for (const part of parts) {
        if (!cur || typeof cur !== 'object')
            return undefined;
        cur = cur[part];
    }
    if (cur && typeof cur === 'object' && '$ref' in cur) {
        const nestedRef = cur.$ref;
        if (typeof nestedRef === 'string')
            return resolveLocalRef(doc, nestedRef, seen);
    }
    return cur;
}
function collectRefs(node, path, out) {
    if (Array.isArray(node)) {
        node.forEach((item, idx) => collectRefs(item, `${path}[${idx}]`, out));
        return;
    }
    if (node && typeof node === 'object') {
        const rec = node;
        if (typeof rec.$ref === 'string') {
            out.push({ ref: rec.$ref, path });
        }
        for (const [k, v] of Object.entries(rec)) {
            if (k !== '$ref')
                collectRefs(v, path ? `${path}.${k}` : k, out);
        }
    }
}
export function validateAndOutlineOpenApi(rawContent) {
    const issues = [];
    let doc;
    try {
        doc = parseOpenApiText(rawContent);
    }
    catch (err) {
        return {
            valid: false,
            title: 'Invalid Specification',
            version: '0.0.0',
            openApiVersion: 'unknown',
            servers: [],
            schemas: [],
            endpoints: [],
            issues: [
                {
                    path: '$',
                    severity: 'error',
                    message: err instanceof Error ? err.message : 'Failed to parse OpenAPI YAML/JSON',
                },
            ],
        };
    }
    const openApiVersion = typeof doc.openapi === 'string'
        ? doc.openapi
        : typeof doc.swagger === 'string'
            ? `swagger ${doc.swagger}`
            : 'missing';
    if (openApiVersion === 'missing') {
        issues.push({ path: 'openapi', severity: 'error', message: 'Missing top-level "openapi" (or "swagger") version field.' });
    }
    const info = (doc.info && typeof doc.info === 'object' ? doc.info : {});
    const title = typeof info.title === 'string' && info.title.trim() ? info.title : 'Untitled API';
    const version = typeof info.version === 'string' && info.version.trim() ? info.version : '1.0.0';
    if (typeof info.title !== 'string' || !info.title.trim()) {
        issues.push({ path: 'info.title', severity: 'warning', message: 'info.title should be a non-empty string.' });
    }
    // Validate $ref targets
    const refs = [];
    collectRefs(doc, '', refs);
    for (const item of refs) {
        if (item.ref.startsWith('#/')) {
            const resolved = resolveLocalRef(doc, item.ref);
            if (resolved === undefined) {
                issues.push({
                    path: item.path,
                    severity: 'error',
                    message: `Unresolved local $ref: ${item.ref}`,
                });
            }
        }
    }
    const servers = Array.isArray(doc.servers)
        ? doc.servers
            .map((s) => (s && typeof s === 'object' ? s.url : undefined))
            .filter((u) => typeof u === 'string')
        : [];
    const components = (doc.components && typeof doc.components === 'object'
        ? doc.components
        : {});
    const rawSchemas = (components.schemas && typeof components.schemas === 'object'
        ? components.schemas
        : doc.definitions && typeof doc.definitions === 'object'
            ? doc.definitions
            : {});
    const schemas = Object.entries(rawSchemas).map(([name, schema]) => ({ name, schema }));
    const endpoints = [];
    const paths = (doc.paths && typeof doc.paths === 'object' ? doc.paths : {});
    const HTTP_METHODS = ['get', 'post', 'put', 'patch', 'delete', 'head', 'options'];
    for (const [pathKey, pathItem] of Object.entries(paths)) {
        if (!pathItem || typeof pathItem !== 'object')
            continue;
        const pathObj = pathItem;
        for (const method of HTTP_METHODS) {
            const op = pathObj[method];
            if (!op || typeof op !== 'object')
                continue;
            const opObj = op;
            const paramsRaw = [...(Array.isArray(pathObj.parameters) ? pathObj.parameters : []), ...(Array.isArray(opObj.parameters) ? opObj.parameters : [])];
            const resolvedParams = paramsRaw
                .map((p) => (p && typeof p === 'object' && '$ref' in p ? resolveLocalRef(doc, String(p.$ref)) : p))
                .filter((p) => Boolean(p && typeof p === 'object'));
            const parameters = [...new Map(resolvedParams.map(p => [`${p.in}:${p.name}`, p])).values()].map((p) => ({
                name: String(p.name ?? 'param'),
                in: String(p.in ?? 'query'),
                required: Boolean(p.required),
                type: p.schema && typeof p.schema === 'object'
                    ? String(p.schema.type ?? 'string')
                    : 'string',
                description: typeof p.description === 'string' ? p.description : undefined,
            }));
            let requestBodySchema;
            if (opObj.requestBody && typeof opObj.requestBody === 'object') {
                const rb = opObj.requestBody;
                const content = (rb.content && typeof rb.content === 'object' ? rb.content : {});
                const jsonMedia = (content['application/json'] ?? Object.values(content)[0]);
                if (jsonMedia?.schema && typeof jsonMedia.schema === 'object' && '$ref' in jsonMedia.schema) {
                    requestBodySchema = resolveLocalRef(doc, String(jsonMedia.schema.$ref)) ?? jsonMedia.schema;
                }
                else {
                    requestBodySchema = jsonMedia?.schema;
                }
            }
            const rawResponses = (opObj.responses && typeof opObj.responses === 'object' ? opObj.responses : {});
            const responses = Object.entries(rawResponses).map(([status, respVal]) => {
                const resp = (respVal && typeof respVal === 'object' ? respVal : {});
                const content = (resp.content && typeof resp.content === 'object' ? resp.content : {});
                const jsonMedia = (content['application/json'] ?? Object.values(content)[0]);
                const schema = jsonMedia?.schema && typeof jsonMedia.schema === 'object' && '$ref' in jsonMedia.schema
                    ? resolveLocalRef(doc, String(jsonMedia.schema.$ref)) ?? jsonMedia.schema
                    : jsonMedia?.schema;
                return {
                    status,
                    description: typeof resp.description === 'string' ? resp.description : '',
                    schema,
                };
            });
            endpoints.push({
                method: method.toUpperCase(),
                path: pathKey,
                summary: typeof opObj.summary === 'string' && opObj.summary ? opObj.summary : `${method.toUpperCase()} ${pathKey}`,
                description: typeof opObj.description === 'string' ? opObj.description : undefined,
                tags: Array.isArray(opObj.tags) ? opObj.tags.map(String) : [],
                operationId: typeof opObj.operationId === 'string' ? opObj.operationId : undefined,
                parameters,
                requestBodySchema,
                responses,
            });
        }
    }
    return {
        valid: !issues.some((i) => i.severity === 'error'),
        title,
        version,
        openApiVersion,
        servers,
        schemas,
        endpoints,
        issues,
    };
}
// --- P8-05: Git Sync Helpers ---
export function parseGitRepoCoordinates(provider, repoUrl) {
    const cleaned = repoUrl.trim().replace(/\.git$/, '');
    const u = new URL(cleaned);
    const parts = u.pathname.replace(/^\/+/, '').split('/').filter(Boolean);
    if (parts.length < 2) {
        throw new Error('Repository URL must include owner and repository name (e.g. https://github.com/org/repo)');
    }
    const owner = parts[0];
    const repo = parts.slice(1).join('/');
    if (provider === 'github') {
        return {
            owner,
            repo: parts[1],
            apiBase: u.hostname === 'github.com' ? 'https://api.github.com' : `${u.protocol}//${u.host}/api/v3`,
        };
    }
    if (provider === 'gitlab') {
        return {
            owner,
            repo,
            apiBase: `${u.protocol}//${u.host}/api/v4`,
        };
    }
    return {
        owner,
        repo: parts[1],
        apiBase: 'https://api.bitbucket.org/2.0',
    };
}
export function computeSimpleLineDiff(beforeText, afterText) {
    const beforeLines = beforeText.split('\n');
    const afterLines = afterText.split('\n');
    const beforeSet = new Set(beforeLines);
    const afterSet = new Set(afterLines);
    const hunks = [];
    let added = 0;
    let removed = 0;
    let unchanged = 0;
    for (const line of beforeLines) {
        if (!afterSet.has(line)) {
            removed += 1;
            hunks.push({ type: 'remove', line });
        }
    }
    for (const line of afterLines) {
        if (!beforeSet.has(line)) {
            added += 1;
            hunks.push({ type: 'add', line });
        }
        else {
            unchanged += 1;
            if (hunks.length < 120) {
                hunks.push({ type: 'context', line });
            }
        }
    }
    return { added, removed, unchanged, hunks: hunks.slice(0, 200) };
}
// --- P8-07: Cloud Secret Manager Connectors (AWS SigV4, Azure Key Vault, GCP Secret Manager) ---
function hmacSha256(key, data) {
    return createHmac('sha256', key).update(data, 'utf8').digest();
}
export function buildAwsSigV4Headers(params) {
    const now = params.now ?? new Date();
    const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
    const dateStamp = amzDate.slice(0, 8);
    const payloadHash = createHash('sha256').update(params.body, 'utf8').digest('hex');
    const canonicalHeaders = `content-type:application/x-amz-json-1.1\n` +
        `host:${params.host}\n` +
        `x-amz-date:${amzDate}\n` +
        `x-amz-target:${params.target}\n`;
    const signedHeaders = 'content-type;host;x-amz-date;x-amz-target';
    const canonicalRequest = [
        params.method,
        params.path,
        '',
        canonicalHeaders,
        signedHeaders,
        payloadHash,
    ].join('\n');
    const credentialScope = `${dateStamp}/${params.region}/${params.service}/aws4_request`;
    const stringToSign = [
        'AWS4-HMAC-SHA256',
        amzDate,
        credentialScope,
        createHash('sha256').update(canonicalRequest, 'utf8').digest('hex'),
    ].join('\n');
    const kDate = hmacSha256(`AWS4${params.secretAccessKey}`, dateStamp);
    const kRegion = hmacSha256(kDate, params.region);
    const kService = hmacSha256(kRegion, params.service);
    const kSigning = hmacSha256(kService, 'aws4_request');
    const signature = createHmac('sha256', kSigning).update(stringToSign, 'utf8').digest('hex');
    const headers = {
        'Content-Type': 'application/x-amz-json-1.1',
        'X-Amz-Date': amzDate,
        'X-Amz-Target': params.target,
        Authorization: `AWS4-HMAC-SHA256 Credential=${params.accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
    };
    if (params.sessionToken) {
        headers['X-Amz-Security-Token'] = params.sessionToken;
    }
    return headers;
}
//# sourceMappingURL=index.js.map