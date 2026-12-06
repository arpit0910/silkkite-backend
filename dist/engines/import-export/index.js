import { createHash } from 'node:crypto';
const TEMPLATE_VAR_RE = /\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g;
function collectVarsFromText(text, found) {
    if (!text)
        return;
    for (const match of text.matchAll(TEMPLATE_VAR_RE)) {
        const name = match[1]?.trim();
        if (name && !name.startsWith('$'))
            found.add(name);
    }
}
export function extractMissingCollectionVariables(requests, existing, collectionId, inheritedAuth = []) {
    const seen = new Set(existing.map((v) => v.key));
    const discovered = new Set();
    for (const variable of existing)
        if (variable.enabled)
            collectVarsFromText(variable.value, discovered);
    for (const req of requests) {
        collectVarsFromText(req.urlTemplate, discovered);
        for (const q of req.queryParams) {
            collectVarsFromText(q.key, discovered);
            collectVarsFromText(q.value, discovered);
        }
        for (const h of req.headers) {
            collectVarsFromText(h.key, discovered);
            collectVarsFromText(h.value, discovered);
        }
        for (const val of Object.values(req.auth)) {
            if (typeof val === 'string')
                collectVarsFromText(val, discovered);
        }
        if (req.body.mode === 'raw')
            collectVarsFromText(req.body.raw, discovered);
        else if (req.body.mode === 'urlencoded') {
            for (const e of req.body.entries) {
                collectVarsFromText(e.key, discovered);
                collectVarsFromText(e.value, discovered);
            }
        }
        else if (req.body.mode === 'multipart') {
            for (const e of req.body.entries) {
                collectVarsFromText(e.key, discovered);
                if (e.fieldType === 'text')
                    collectVarsFromText(e.value, discovered);
            }
        }
        else if (req.body.mode === 'graphql') {
            collectVarsFromText(req.body.query, discovered);
            collectVarsFromText(req.body.variables, discovered);
        }
    }
    for (const auth of inheritedAuth) {
        for (const value of Object.values(auth))
            if (typeof value === 'string')
                collectVarsFromText(value, discovered);
    }
    const added = [];
    for (const name of discovered) {
        if (seen.has(name))
            continue;
        seen.add(name);
        added.push({
            id: stableId('cvar', `${collectionId}:auto:${name}`),
            key: name,
            value: '',
            enabled: true,
            isSecret: false,
        });
    }
    return [...existing, ...added];
}
function stableId(prefix, seed) {
    const digest = createHash('sha256').update(seed).digest('hex').slice(0, 16);
    return `${prefix}-${digest}`;
}
const DEFAULT_SETTINGS = {
    timeoutMs: 30_000,
    followRedirects: true,
    maxRedirects: 10,
    verifyTls: true,
    decompress: true,
    maxResponseBytes: 20_971_520,
    preserveHeaderOrder: false,
    engine: 'auto',
    sendCookies: true,
    storeCookies: true,
    forwardAuthOnCrossOriginRedirect: false,
};
export function tokenizeShellLikeCommand(input) {
    const tokens = [];
    let current = '';
    let quote = null;
    let escaped = false;
    const cleaned = input.replace(/\\\r?\n/g, ' ');
    for (let i = 0; i < cleaned.length; i += 1) {
        const ch = cleaned[i];
        if (escaped) {
            current += ch;
            escaped = false;
            continue;
        }
        if (ch === '\\' && quote !== "'") {
            escaped = true;
            continue;
        }
        if (quote) {
            if (ch === quote)
                quote = null;
            else
                current += ch;
            continue;
        }
        if (ch === "'" || ch === '"') {
            quote = ch;
            continue;
        }
        if (/\s/.test(ch)) {
            if (current.length > 0) {
                tokens.push(current);
                current = '';
            }
            continue;
        }
        current += ch;
    }
    if (quote)
        throw new Error('Unterminated quote in cURL command');
    if (current.length > 0)
        tokens.push(current);
    return tokens;
}
export function parseCurlCommand(curlInput, workspaceId, collectionId) {
    const tokens = tokenizeShellLikeCommand(curlInput.trim());
    const warnings = [];
    const unsupportedFeatures = [];
    if (tokens.length === 0 || tokens[0]?.toLowerCase() !== 'curl') {
        throw new Error('Command must start with "curl"');
    }
    let method = null;
    let url = '';
    const headers = [];
    const dataParts = [];
    const urlencodedEntries = [];
    const multipartEntries = [];
    let auth = { type: 'none' };
    let verifyTls = true;
    let followRedirects = true;
    for (let i = 1; i < tokens.length; i += 1) {
        const tok = tokens[i];
        const next = () => {
            i += 1;
            if (i >= tokens.length)
                throw new Error(`Missing value after flag ${tok}`);
            return tokens[i];
        };
        if (tok === '-X' || tok === '--request')
            method = next().toUpperCase();
        else if (tok === '-H' || tok === '--header') {
            const raw = next();
            const idx = raw.indexOf(':');
            if (idx > 0) {
                headers.push({
                    id: stableId('hdr', `${i}:${raw}`),
                    key: raw.slice(0, idx).trim(),
                    value: raw.slice(idx + 1).trim(),
                    enabled: true,
                });
            }
        }
        else if (tok === '-d' ||
            tok === '--data' ||
            tok === '--data-raw' ||
            tok === '--data-binary' ||
            tok === '--data-ascii') {
            dataParts.push(next());
        }
        else if (tok === '--data-urlencode') {
            const raw = next();
            const eq = raw.indexOf('=');
            urlencodedEntries.push({
                id: stableId('ue', `${i}:${raw}`),
                key: eq >= 0 ? raw.slice(0, eq) : raw,
                value: eq >= 0 ? raw.slice(eq + 1) : '',
                enabled: true,
            });
        }
        else if (tok === '-F' || tok === '--form') {
            const raw = next();
            const eq = raw.indexOf('=');
            multipartEntries.push({
                id: stableId('mp', `${i}:${raw}`),
                fieldType: 'text',
                key: eq >= 0 ? raw.slice(0, eq) : raw,
                value: eq >= 0 ? raw.slice(eq + 1) : '',
                enabled: true,
            });
        }
        else if (tok === '-u' || tok === '--user') {
            const raw = next();
            const colon = raw.indexOf(':');
            auth = {
                type: 'basic',
                username: colon >= 0 ? raw.slice(0, colon) : raw,
                password: colon >= 0 ? raw.slice(colon + 1) : '',
            };
        }
        else if (tok === '-k' || tok === '--insecure') {
            verifyTls = false;
            warnings.push({
                path: 'settings.verifyTls',
                severity: 'warning',
                message: 'Imported cURL had -k/--insecure; TLS verification disabled for this request.',
            });
        }
        else if (tok === '-L' || tok === '--location')
            followRedirects = true;
        else if (tok === '--compressed' || tok === '-s' || tok === '--silent' || tok === '-i') {
            // safe no-op
        }
        else if (tok === '--url')
            url = next();
        else if (!tok.startsWith('-')) {
            if (!url)
                url = tok;
        }
        else {
            unsupportedFeatures.push(tok);
            warnings.push({ path: 'curl', severity: 'info', message: `Unsupported cURL flag ignored: ${tok}` });
        }
    }
    if (!url)
        throw new Error('No target URL found in cURL command');
    let parsedUrl;
    try {
        parsedUrl = new URL(url);
    }
    catch {
        throw new Error(`Invalid URL in cURL command: ${url}`);
    }
    const queryParams = [];
    parsedUrl.searchParams.forEach((value, key) => {
        queryParams.push({
            id: stableId('qp', `${key}:${value}:${queryParams.length}`),
            key,
            value,
            enabled: true,
        });
    });
    let body = { mode: 'none' };
    if (multipartEntries.length > 0)
        body = { mode: 'multipart', entries: multipartEntries };
    else if (urlencodedEntries.length > 0)
        body = { mode: 'urlencoded', entries: urlencodedEntries };
    else if (dataParts.length > 0) {
        const joined = dataParts.join('&');
        const ct = headers.find((h) => h.key.toLowerCase() === 'content-type')?.value.toLowerCase() ?? '';
        const lang = ct.includes('xml')
            ? 'xml'
            : ct.includes('json') || joined.trim().startsWith('{') || joined.trim().startsWith('[')
                ? 'json'
                : 'text';
        body = { mode: 'raw', language: lang, raw: joined };
    }
    const effectiveMethod = method ?? (body.mode !== 'none' ? 'POST' : 'GET');
    const request = {
        id: stableId('req', `${effectiveMethod}:${url}`),
        workspaceId,
        collectionId,
        folderId: null,
        name: `${effectiveMethod} ${parsedUrl.pathname || '/'}`,
        protocol: 'http',
        method: effectiveMethod,
        urlTemplate: `${parsedUrl.origin}${parsedUrl.pathname}`,
        queryParams,
        headers,
        auth,
        body,
        scripts: {
            preRequest: { code: '', approved: true },
            postResponse: { code: '', approved: true },
        },
        settings: { ...DEFAULT_SETTINGS, verifyTls, followRedirects },
        documentation: '',
        sortOrder: 0,
        version: 1,
    };
    return {
        format: 'curl',
        folders: [],
        requests: [request],
        examples: [],
        warnings,
        unsupportedFeatures,
        quarantinedScriptCount: 0,
    };
}
function mapPostmanAuth(auth, path, warnings, unsupported, defaultFallback) {
    if (!auth || !auth.type)
        return defaultFallback;
    const pick = (arr, key) => String(arr?.find((x) => x.key === key)?.value ?? '');
    switch (auth.type) {
        case 'noauth':
            return { type: 'none' };
        case 'bearer':
            return { type: 'bearer', token: pick(auth.bearer, 'token'), prefix: 'Bearer' };
        case 'basic':
            return { type: 'basic', username: pick(auth.basic, 'username'), password: pick(auth.basic, 'password') };
        case 'apikey':
            return {
                type: 'apikey',
                key: pick(auth.apikey, 'key'),
                value: pick(auth.apikey, 'value'),
                in: pick(auth.apikey, 'in') === 'query' ? 'query' : 'header',
            };
        default:
            unsupported.push(`auth.${auth.type}`);
            warnings.push({
                path,
                severity: 'warning',
                message: `Unsupported Postman auth type "${auth.type}" downgraded to "none".`,
            });
            return { type: 'none' };
    }
}
function extractPostmanScripts(events) {
    let preRequest = '';
    let postResponse = '';
    let count = 0;
    for (const ev of events ?? []) {
        const code = Array.isArray(ev.script?.exec)
            ? ev.script.exec.join('\n')
            : String(ev.script?.exec ?? '');
        if (!code.trim())
            continue;
        if (ev.listen === 'prerequest') {
            preRequest = preRequest ? `${preRequest}\n${code}` : code;
            count += 1;
        }
        else if (ev.listen === 'test') {
            postResponse = postResponse ? `${postResponse}\n${code}` : code;
            count += 1;
        }
    }
    return { preRequest, postResponse, count };
}
export function importPostmanCollection(rawJson, workspaceId) {
    const doc = rawJson;
    if (!doc || typeof doc !== 'object' || !doc.info || !Array.isArray(doc.item)) {
        throw new Error('Invalid Postman v2.1 collection JSON: missing info or item[]');
    }
    const warnings = [];
    const unsupportedFeatures = [];
    let quarantinedScriptCount = 0;
    const colId = stableId('col', doc.info._postman_id ?? doc.info.name ?? 'postman-collection');
    const colScripts = extractPostmanScripts(doc.event);
    quarantinedScriptCount += colScripts.count;
    const collection = {
        id: colId,
        workspaceId,
        name: doc.info.name || 'Imported Collection',
        description: typeof doc.info.description === 'string' ? doc.info.description : '',
        auth: mapPostmanAuth(doc.auth, 'collection.auth', warnings, unsupportedFeatures, { type: 'none' }),
        scripts: {
            preRequest: {
                code: colScripts.preRequest,
                approved: colScripts.preRequest.length === 0,
                importedFrom: colScripts.preRequest ? 'postman-v2.1' : undefined,
            },
            postResponse: {
                code: colScripts.postResponse,
                approved: colScripts.postResponse.length === 0,
                importedFrom: colScripts.postResponse ? 'postman-v2.1' : undefined,
            },
        },
        variables: (doc.variable ?? []).map((v, idx) => ({
            id: stableId('cvar', `${colId}:${v.key ?? idx}`),
            key: v.key ?? `var_${idx}`,
            value: String(v.value ?? ''),
            enabled: !v.disabled,
            isSecret: false,
        })),
        sortOrder: 0,
        version: 1,
    };
    const folders = [];
    const requests = [];
    const examples = [];
    const walk = (items, parentFolderId, pathPrefix) => {
        items.forEach((item, idx) => {
            const itemName = item.name || `Item ${idx + 1}`;
            const currentPath = `${pathPrefix}/${itemName}`;
            if (Array.isArray(item.item)) {
                const folderId = stableId('fol', `${colId}:${currentPath}:${item.id ?? idx}`);
                const folderScripts = extractPostmanScripts(item.event);
                quarantinedScriptCount += folderScripts.count;
                folders.push({
                    id: folderId,
                    workspaceId,
                    collectionId: colId,
                    parentFolderId,
                    name: itemName,
                    description: typeof item.description === 'string' ? item.description : '',
                    auth: mapPostmanAuth(item.auth, `${currentPath}.auth`, warnings, unsupportedFeatures, { type: 'inherit' }),
                    scripts: {
                        preRequest: {
                            code: folderScripts.preRequest,
                            approved: folderScripts.preRequest.length === 0,
                            importedFrom: folderScripts.preRequest ? 'postman-v2.1' : undefined,
                        },
                        postResponse: {
                            code: folderScripts.postResponse,
                            approved: folderScripts.postResponse.length === 0,
                            importedFrom: folderScripts.postResponse ? 'postman-v2.1' : undefined,
                        },
                    },
                    sortOrder: idx,
                    version: 1,
                });
                walk(item.item, folderId, currentPath);
                return;
            }
            if (!item.request)
                return;
            const reqId = stableId('req', `${colId}:${currentPath}:${item.id ?? idx}`);
            const rawUrlObj = item.request.url;
            let urlTemplate = '';
            const queryParams = [];
            if (typeof rawUrlObj === 'string')
                urlTemplate = rawUrlObj;
            else if (rawUrlObj) {
                const rawStr = rawUrlObj.raw ?? '';
                const qIndex = rawStr.indexOf('?');
                if (qIndex >= 0)
                    urlTemplate = rawStr.slice(0, qIndex);
                else if (rawStr)
                    urlTemplate = rawStr;
                else {
                    const proto = rawUrlObj.protocol || 'https';
                    const host = Array.isArray(rawUrlObj.host) ? rawUrlObj.host.join('.') : rawUrlObj.host || '';
                    const p = Array.isArray(rawUrlObj.path) ? rawUrlObj.path.join('/') : rawUrlObj.path || '';
                    urlTemplate = host ? `${proto}://${host}/${p}` : '';
                }
                (rawUrlObj.query ?? []).forEach((q, qIdx) => {
                    queryParams.push({
                        id: stableId('qp', `${reqId}:${qIdx}:${q.key ?? ''}`),
                        key: q.key ?? '',
                        value: String(q.value ?? ''),
                        enabled: !q.disabled,
                        description: q.description,
                    });
                });
            }
            const headers = (item.request.header ?? []).map((h, hIdx) => ({
                id: stableId('hdr', `${reqId}:${hIdx}:${h.key ?? ''}`),
                key: h.key ?? '',
                value: String(h.value ?? ''),
                enabled: !h.disabled,
                description: h.description,
            }));
            let body = { mode: 'none' };
            const pmBody = item.request.body;
            if (pmBody?.mode === 'raw') {
                const lang = pmBody.options?.raw?.language;
                const mappedLang = lang === 'xml' || lang === 'html' || lang === 'javascript' || lang === 'text' ? lang : 'json';
                body = { mode: 'raw', language: mappedLang, raw: pmBody.raw ?? '' };
            }
            else if (pmBody?.mode === 'urlencoded') {
                body = {
                    mode: 'urlencoded',
                    entries: (pmBody.urlencoded ?? []).map((u, uIdx) => ({
                        id: stableId('ue', `${reqId}:${uIdx}:${u.key ?? ''}`),
                        key: u.key ?? '',
                        value: String(u.value ?? ''),
                        enabled: !u.disabled,
                        description: u.description,
                    })),
                };
            }
            else if (pmBody?.mode === 'formdata') {
                body = {
                    mode: 'multipart',
                    entries: (pmBody.formdata ?? []).map((f, fIdx) => {
                        const rawSrc = f.src;
                        const srcPath = typeof rawSrc === 'string'
                            ? rawSrc
                            : Array.isArray(rawSrc) && typeof rawSrc[0] === 'string'
                                ? rawSrc[0]
                                : undefined;
                        const desc = typeof f.description === 'string' ? f.description : undefined;
                        return f.type === 'file'
                            ? {
                                id: stableId('mp', `${reqId}:${fIdx}:${f.key ?? ''}`),
                                fieldType: 'file',
                                key: f.key ?? '',
                                fileName: srcPath ? srcPath.split(/[\\/]/).pop() || 'file.bin' : 'file.bin',
                                filePath: srcPath,
                                enabled: !f.disabled,
                                description: desc,
                            }
                            : {
                                id: stableId('mp', `${reqId}:${fIdx}:${f.key ?? ''}`),
                                fieldType: 'text',
                                key: f.key ?? '',
                                value: String(f.value ?? ''),
                                enabled: !f.disabled,
                                description: desc,
                            };
                    }),
                };
            }
            else if (pmBody?.mode === 'graphql' && pmBody.graphql) {
                body = { mode: 'graphql', query: pmBody.graphql.query ?? '', variables: pmBody.graphql.variables ?? '{}' };
            }
            else if (pmBody?.mode === 'file') {
                warnings.push({
                    path: `${currentPath}.body`,
                    severity: 'warning',
                    message: 'Binary file body imported without local file bytes; select a file before sending.',
                });
                body = { mode: 'binary', fileName: '', mimeType: 'application/octet-stream' };
            }
            const reqScripts = extractPostmanScripts(item.event);
            quarantinedScriptCount += reqScripts.count;
            requests.push({
                id: reqId,
                workspaceId,
                collectionId: colId,
                folderId: parentFolderId,
                name: itemName,
                protocol: body.mode === 'graphql' ? 'graphql' : 'http',
                method: (item.request.method || 'GET').toUpperCase(),
                urlTemplate,
                queryParams,
                headers,
                auth: mapPostmanAuth(item.request.auth, `${currentPath}.auth`, warnings, unsupportedFeatures, { type: 'inherit' }),
                body,
                scripts: {
                    preRequest: {
                        code: reqScripts.preRequest,
                        approved: reqScripts.preRequest.length === 0,
                        importedFrom: reqScripts.preRequest ? 'postman-v2.1' : undefined,
                    },
                    postResponse: {
                        code: reqScripts.postResponse,
                        approved: reqScripts.postResponse.length === 0,
                        importedFrom: reqScripts.postResponse ? 'postman-v2.1' : undefined,
                    },
                },
                settings: DEFAULT_SETTINGS,
                documentation: typeof item.request.description === 'string' ? item.request.description : '',
                sortOrder: idx,
                version: 1,
            });
            (item.response ?? []).forEach((ex, exIdx) => {
                examples.push({
                    id: stableId('ex', `${reqId}:${exIdx}:${ex.name ?? ''}`),
                    workspaceId,
                    requestId: reqId,
                    name: ex.name || `Example ${exIdx + 1}`,
                    statusCode: ex.code ?? 200,
                    statusText: ex.status ?? '',
                    headers: (ex.header ?? []).map((h, hIdx) => ({
                        id: stableId('exh', `${reqId}:${exIdx}:${hIdx}`),
                        key: h.key ?? '',
                        value: String(h.value ?? ''),
                        enabled: true,
                    })),
                    body: ex.body ?? '',
                    version: 1,
                });
            });
        });
    };
    walk(doc.item, null, doc.info.name || 'collection');
    collection.variables = extractMissingCollectionVariables(requests, collection.variables, colId);
    if (quarantinedScriptCount > 0) {
        warnings.push({
            path: 'scripts',
            severity: 'info',
            message: `${quarantinedScriptCount} imported script(s) were disabled by default until reviewed.`,
        });
    }
    return {
        format: 'postman-v2.1',
        collection,
        folders,
        requests,
        examples,
        warnings,
        unsupportedFeatures: Array.from(new Set(unsupportedFeatures)),
        quarantinedScriptCount,
    };
}
export function importPostmanEnvironment(rawJson, workspaceId) {
    const doc = rawJson;
    if (!doc || typeof doc !== 'object' || !Array.isArray(doc.values)) {
        throw new Error('Invalid Postman environment JSON: missing values[]');
    }
    const envId = stableId('env', doc.id ?? doc.name ?? 'postman-env');
    const warnings = [];
    const variables = doc.values.map((v, idx) => {
        const isSecret = v.type === 'secret';
        if (isSecret) {
            warnings.push({
                path: `values[${idx}]`,
                severity: 'info',
                message: `Secret variable "${v.key}" imported as local-only secret.`,
            });
        }
        return {
            id: stableId('evar', `${envId}:${v.key ?? idx}`),
            key: v.key ?? `var_${idx}`,
            value: String(v.value ?? ''),
            enabled: v.enabled !== false,
            isSecret,
        };
    });
    return {
        format: 'postman-environment',
        folders: [],
        requests: [],
        examples: [],
        environment: {
            id: envId,
            workspaceId,
            name: doc.name || 'Imported Environment',
            variables,
            isActive: false,
            version: 1,
        },
        warnings,
        unsupportedFeatures: [],
        quarantinedScriptCount: 0,
    };
}
function redactAuthForExport(auth) {
    switch (auth.type) {
        case 'basic':
            return { ...auth, password: auth.password ? '***REDACTED***' : '' };
        case 'bearer':
            return { ...auth, token: auth.token ? '***REDACTED***' : '' };
        case 'apikey':
            return { ...auth, value: auth.value ? '***REDACTED***' : '' };
        case 'oauth2':
            return { ...auth, accessToken: auth.accessToken ? '***REDACTED***' : '' };
        default:
            return auth;
    }
}
export function exportNativeCollection(bundle, options = {}) {
    const mask = !options.includeSecrets;
    const sortByOrder = (arr) => [...arr].sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id));
    return {
        schemaVersion: 'postpecker/v1',
        collection: {
            ...bundle.collection,
            auth: mask ? redactAuthForExport(bundle.collection.auth) : bundle.collection.auth,
            variables: bundle.collection.variables.map((v) => (mask && v.isSecret ? { ...v, value: '' } : v)),
        },
        folders: sortByOrder(bundle.folders).map((f) => ({
            ...f,
            auth: mask ? redactAuthForExport(f.auth) : f.auth,
        })),
        requests: sortByOrder(bundle.requests).map((r) => ({
            ...r,
            auth: mask ? redactAuthForExport(r.auth) : r.auth,
        })),
        examples: [...bundle.examples].sort((a, b) => a.id.localeCompare(b.id)),
    };
}
export function exportPostmanV21Collection(bundle) {
    const warnings = [];
    const safeBundle = exportNativeCollection(bundle, { includeSecrets: false });
    const toPostmanAuth = (auth) => {
        if (auth.type === 'inherit')
            return undefined;
        if (auth.type === 'none')
            return { type: 'noauth' };
        if (auth.type === 'bearer')
            return { type: 'bearer', bearer: [{ key: 'token', value: auth.token, type: 'string' }] };
        if (auth.type === 'basic') {
            return {
                type: 'basic',
                basic: [
                    { key: 'username', value: auth.username, type: 'string' },
                    { key: 'password', value: auth.password, type: 'string' },
                ],
            };
        }
        if (auth.type === 'apikey') {
            return {
                type: 'apikey',
                apikey: [
                    { key: 'key', value: auth.key, type: 'string' },
                    { key: 'value', value: auth.value, type: 'string' },
                    { key: 'in', value: auth.in, type: 'string' },
                ],
            };
        }
        warnings.push({
            path: 'auth',
            severity: 'warning',
            message: `Auth type "${auth.type}" exported as noauth in Postman v2.1 subset.`,
        });
        return { type: 'noauth' };
    };
    const toPostmanRequestItem = (req) => {
        const query = req.queryParams.map((q) => ({ key: q.key, value: q.value, disabled: !q.enabled }));
        const rawQueryStr = req.queryParams.filter((q) => q.enabled).map((q) => `${q.key}=${q.value}`).join('&');
        const rawUrl = rawQueryStr ? `${req.urlTemplate}?${rawQueryStr}` : req.urlTemplate;
        let body;
        if (req.body.mode === 'raw')
            body = { mode: 'raw', raw: req.body.raw, options: { raw: { language: req.body.language } } };
        else if (req.body.mode === 'urlencoded') {
            body = { mode: 'urlencoded', urlencoded: req.body.entries.map((e) => ({ key: e.key, value: e.value, disabled: !e.enabled })) };
        }
        else if (req.body.mode === 'multipart') {
            body = {
                mode: 'formdata',
                formdata: req.body.entries.map((e) => e.fieldType === 'file'
                    ? { key: e.key, type: 'file', src: e.filePath ?? e.fileName, disabled: !e.enabled }
                    : { key: e.key, type: 'text', value: e.value, disabled: !e.enabled }),
            };
        }
        else if (req.body.mode === 'graphql') {
            body = { mode: 'graphql', graphql: { query: req.body.query, variables: req.body.variables } };
        }
        return {
            name: req.name,
            request: {
                method: req.method,
                header: req.headers.map((h) => ({ key: h.key, value: h.value, disabled: !h.enabled })),
                url: { raw: rawUrl, query },
                body,
                auth: toPostmanAuth(req.auth),
                description: req.documentation,
            },
            response: safeBundle.examples
                .filter((ex) => ex.requestId === req.id)
                .map((ex) => ({
                name: ex.name,
                code: ex.statusCode,
                status: ex.statusText,
                header: ex.headers.map((h) => ({ key: h.key, value: h.value })),
                body: ex.body,
            })),
        };
    };
    const buildFolderTree = (parentId) => {
        const childFolders = safeBundle.folders
            .filter((f) => f.parentFolderId === parentId)
            .map((f) => ({ name: f.name, description: f.description, auth: toPostmanAuth(f.auth), item: buildFolderTree(f.id) }));
        const childRequests = safeBundle.requests.filter((r) => r.folderId === parentId).map(toPostmanRequestItem);
        return [...childFolders, ...childRequests];
    };
    return {
        document: {
            info: {
                _postman_id: safeBundle.collection.id,
                name: safeBundle.collection.name,
                description: safeBundle.collection.description,
                schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
            },
            auth: toPostmanAuth(safeBundle.collection.auth),
            variable: safeBundle.collection.variables.map((v) => ({ key: v.key, value: v.value, disabled: !v.enabled })),
            item: buildFolderTree(null),
        },
        warnings,
    };
}
export function exportPostmanEnvironment(env, options = {}) {
    return {
        id: env.id,
        name: env.name,
        _postman_variable_scope: 'environment',
        values: env.variables.map((v) => ({
            key: v.key,
            value: !options.includeSecrets && v.isSecret ? '' : v.value,
            type: v.isSecret ? 'secret' : 'default',
            enabled: v.enabled,
        })),
    };
}
export function exportOpenApi3Collection(bundle, options = {}) {
    const safeBundle = exportNativeCollection(bundle, options);
    const paths = {};
    const warnings = [];
    for (const req of safeBundle.requests) {
        let rawPath = req.urlTemplate.trim() || '/';
        try {
            if (/^https?:\/\//i.test(rawPath)) {
                rawPath = new URL(rawPath).pathname || '/';
            }
            else {
                rawPath = rawPath.replace(/^\{\{[^}]+\}\}/, '') || '/';
            }
        }
        catch {
            rawPath = rawPath.replace(/^\{\{[^}]+\}\}/, '') || '/';
        }
        const cleanPath = (rawPath.split('?')[0] || '/').replace(/\/:([a-zA-Z_][a-zA-Z0-9_]*)/g, '/{$1}');
        const normalizedPath = cleanPath.startsWith('/') ? cleanPath : `/${cleanPath}`;
        const method = req.method.toLowerCase();
        const parameters = [];
        for (const m of cleanPath.matchAll(/\{([a-zA-Z_][a-zA-Z0-9_]*)\}/g)) {
            parameters.push({ name: m[1], in: 'path', required: true, schema: { type: 'string' } });
        }
        for (const q of req.queryParams.filter((x) => x.enabled && x.key)) {
            parameters.push({ name: q.key, in: 'query', required: false, schema: { type: 'string' }, example: q.value });
        }
        for (const h of req.headers.filter((x) => x.enabled && x.key)) {
            parameters.push({ name: h.key, in: 'header', required: false, schema: { type: 'string' }, example: h.value });
        }
        let requestBody;
        if (req.body.mode === 'raw') {
            requestBody = {
                content: {
                    [req.body.language === 'json' ? 'application/json' : 'text/plain']: {
                        schema: { type: req.body.language === 'json' ? 'object' : 'string' },
                        example: req.body.raw,
                    },
                },
            };
        }
        else if (req.body.mode === 'urlencoded') {
            requestBody = {
                content: {
                    'application/x-www-form-urlencoded': {
                        schema: {
                            type: 'object',
                            properties: Object.fromEntries(req.body.entries.map((e) => [e.key, { type: 'string' }])),
                        },
                    },
                },
            };
        }
        if (!paths[normalizedPath])
            paths[normalizedPath] = {};
        paths[normalizedPath][method] = {
            summary: req.name,
            description: req.documentation || undefined,
            ...(parameters.length > 0 ? { parameters } : {}),
            ...(requestBody ? { requestBody } : {}),
            responses: {
                '200': { description: 'Successful response' },
            },
        };
    }
    return {
        document: {
            openapi: '3.0.3',
            info: {
                title: safeBundle.collection.name,
                version: '1.0.0',
                ...(safeBundle.collection.description ? { description: safeBundle.collection.description } : {}),
            },
            paths,
        },
        warnings,
    };
}
const SECRET_PATTERNS = [
    { kind: 'AWS Access Key', re: /AKIA[0-9A-Z]{16}/g },
    { kind: 'JWT Token', re: /eyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g },
    { kind: 'Private Key PEM', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/g },
    { kind: 'GitHub Token', re: /gh[pousr]_[A-Za-z0-9_]{20,}/g },
];
export function scanCollectionSecrets(collection, requests) {
    const findings = [];
    const checkText = (location, text) => {
        if (!text)
            return;
        for (const { kind, re } of SECRET_PATTERNS) {
            re.lastIndex = 0;
            const m = re.exec(text);
            if (m) {
                findings.push({ location, kind, snippet: `${m[0].slice(0, 12)}…` });
            }
        }
    };
    for (const v of collection.variables) {
        if (!v.isSecret && /key|token|secret|password/i.test(v.key) && v.value.trim() && !v.value.includes('{{')) {
            findings.push({ location: `collection.variables.${v.key}`, kind: 'Unmasked Secret Variable', snippet: `${v.value.slice(0, 6)}…` });
        }
        checkText(`collection.variables.${v.key}`, v.value);
    }
    for (const r of requests) {
        checkText(`${r.name}.url`, r.urlTemplate);
        for (const h of r.headers)
            checkText(`${r.name}.header.${h.key}`, h.value);
        if (r.auth.type === 'bearer' && r.auth.token && !r.auth.token.includes('{{')) {
            findings.push({ location: `${r.name}.auth.bearer`, kind: 'Hardcoded Bearer Token', snippet: `${r.auth.token.slice(0, 8)}…` });
        }
        if (r.body.mode === 'raw')
            checkText(`${r.name}.body`, r.body.raw);
        checkText(`${r.name}.preRequest`, r.scripts.preRequest.code);
        checkText(`${r.name}.postResponse`, r.scripts.postResponse.code);
    }
    return findings;
}
//# sourceMappingURL=index.js.map