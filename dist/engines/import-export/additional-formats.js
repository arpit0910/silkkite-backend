import { randomUUID } from 'node:crypto';
function defaultRequest(workspaceId, collectionId, folderId, sortOrder) {
    return {
        id: `req-${randomUUID().slice(0, 8)}`,
        workspaceId,
        collectionId,
        folderId,
        name: 'Imported Request',
        protocol: 'http',
        method: 'GET',
        urlTemplate: 'https://api.example.com',
        queryParams: [],
        headers: [],
        auth: { type: 'inherit' },
        body: { mode: 'none' },
        scripts: {
            preRequest: { code: '', approved: true },
            postResponse: { code: '', approved: true },
        },
        settings: {
            timeoutMs: 30_000,
            followRedirects: true,
            maxRedirects: 10,
            verifyTls: true,
            decompress: true,
            maxResponseBytes: 10 * 1024 * 1024,
            preserveHeaderOrder: false,
            engine: 'auto',
            sendCookies: true,
            storeCookies: true,
            forwardAuthOnCrossOriginRedirect: false,
        },
        documentation: '',
        sortOrder,
        version: 1,
    };
}
export function importHarCollection(rawJson, workspaceId) {
    const doc = rawJson;
    if (!doc?.log || !Array.isArray(doc.log.entries)) {
        throw new Error('HAR document must contain log.entries[]');
    }
    const collectionId = `col-${randomUUID().slice(0, 8)}`;
    const collection = {
        id: collectionId,
        workspaceId,
        name: 'HAR Import',
        description: 'Imported from HAR 1.2',
        auth: { type: 'none' },
        scripts: { preRequest: { code: '', approved: true }, postResponse: { code: '', approved: true } },
        variables: [],
        sortOrder: 0,
        version: 1,
    };
    const requests = doc.log.entries
        .filter((e) => e.request?.url)
        .map((entry, idx) => {
        const r = entry.request;
        const base = defaultRequest(workspaceId, collectionId, null, idx);
        const parsedUrl = new URL(r.url);
        const cleanUrl = `${parsedUrl.origin}${parsedUrl.pathname}`;
        const queryParams = (r.queryString ?? []).map((q) => ({
            id: `qp-${randomUUID().slice(0, 8)}`,
            key: q.name ?? '',
            value: q.value ?? '',
            enabled: true,
        }));
        const headers = (r.headers ?? [])
            .filter((h) => h.name && !h.name.startsWith(':'))
            .map((h) => ({
            id: `hd-${randomUUID().slice(0, 8)}`,
            key: h.name ?? '',
            value: h.value ?? '',
            enabled: true,
        }));
        let body = { mode: 'none' };
        if (r.postData?.params?.length) {
            body = {
                mode: 'urlencoded',
                entries: r.postData.params.map((p) => ({
                    id: `ue-${randomUUID().slice(0, 8)}`,
                    key: p.name ?? '',
                    value: p.value ?? '',
                    enabled: true,
                })),
            };
        }
        else if (r.postData?.text) {
            body = {
                mode: 'raw',
                language: r.postData.mimeType?.includes('json') ? 'json' : 'text',
                raw: r.postData.text,
            };
        }
        return {
            ...base,
            name: `${(r.method ?? 'GET').toUpperCase()} ${parsedUrl.pathname}`,
            method: (r.method ?? 'GET').toUpperCase(),
            urlTemplate: cleanUrl,
            queryParams,
            headers,
            body,
        };
    });
    return {
        format: 'har',
        collection,
        folders: [],
        requests,
        examples: [],
        warnings: [],
        unsupportedFeatures: [],
        quarantinedScriptCount: 0,
    };
}
export function importInsomniaCollection(rawJson, workspaceId) {
    const doc = rawJson;
    if (!doc || !Array.isArray(doc.resources)) {
        throw new Error('Insomnia export must contain resources[]');
    }
    const wsRes = doc.resources.find((r) => r._type === 'workspace');
    const collectionId = `col-${randomUUID().slice(0, 8)}`;
    const collection = {
        id: collectionId,
        workspaceId,
        name: String(wsRes?.name || 'Insomnia Import'),
        description: String(wsRes?.description || ''),
        auth: { type: 'none' },
        scripts: { preRequest: { code: '', approved: true }, postResponse: { code: '', approved: true } },
        variables: [],
        sortOrder: 0,
        version: 1,
    };
    const folderIdMap = new Map();
    const folders = [];
    for (const res of doc.resources) {
        if (res._type !== 'request_group')
            continue;
        const newId = `fol-${randomUUID().slice(0, 8)}`;
        folderIdMap.set(String(res._id), newId);
    }
    for (const res of doc.resources) {
        if (res._type !== 'request_group')
            continue;
        const id = folderIdMap.get(String(res._id));
        const parentId = folderIdMap.get(String(res.parentId ?? '')) ?? null;
        folders.push({
            id,
            workspaceId,
            collectionId,
            parentFolderId: parentId,
            name: String(res.name || 'Folder'),
            description: String(res.description || ''),
            auth: { type: 'inherit' },
            scripts: { preRequest: { code: '', approved: true }, postResponse: { code: '', approved: true } },
            sortOrder: folders.length,
            version: 1,
        });
    }
    const requests = [];
    for (const res of doc.resources) {
        if (res._type !== 'request')
            continue;
        const folderId = folderIdMap.get(String(res.parentId ?? '')) ?? null;
        const base = defaultRequest(workspaceId, collectionId, folderId, requests.length);
        const rawHeaders = Array.isArray(res.headers) ? res.headers : [];
        const rawParams = Array.isArray(res.parameters) ? res.parameters : [];
        const rawBody = res.body;
        let body = { mode: 'none' };
        if (rawBody?.text) {
            body = {
                mode: 'raw',
                language: rawBody.mimeType?.includes('json') ? 'json' : 'text',
                raw: rawBody.text,
            };
        }
        requests.push({
            ...base,
            name: String(res.name || 'Insomnia Request'),
            method: String(res.method || 'GET').toUpperCase(),
            urlTemplate: String(res.url || 'https://api.example.com'),
            headers: rawHeaders.map((h) => ({
                id: `hd-${randomUUID().slice(0, 8)}`,
                key: h.name ?? '',
                value: h.value ?? '',
                enabled: !h.disabled,
            })),
            queryParams: rawParams.map((q) => ({
                id: `qp-${randomUUID().slice(0, 8)}`,
                key: q.name ?? '',
                value: q.value ?? '',
                enabled: !q.disabled,
            })),
            body,
        });
    }
    const envRes = doc.resources.find((r) => r._type === 'environment' && r.data && typeof r.data === 'object');
    const environment = envRes
        ? {
            id: `env-${randomUUID().slice(0, 8)}`,
            workspaceId,
            name: String(envRes.name || `${collection.name} Env`),
            isActive: false,
            variables: Object.entries(envRes.data).map(([key, val]) => ({
                id: `evar-${randomUUID().slice(0, 8)}`,
                key,
                value: typeof val === 'string' ? val : JSON.stringify(val ?? ''),
                enabled: true,
                isSecret: /secret|token|password|key/i.test(key),
            })),
            version: 1,
        }
        : undefined;
    return {
        format: 'insomnia',
        collection,
        folders,
        requests,
        environment,
        examples: [],
        warnings: [],
        unsupportedFeatures: [],
        quarantinedScriptCount: 0,
    };
}
export function importBrunoFile(content, workspaceId) {
    const nameMatch = /meta\s*\{[\s\S]*?name:\s*([^\n}]+)/i.exec(content);
    const methodMatch = /\n?(get|post|put|patch|delete|head|options)\s*\{([\s\S]*?)\}/i.exec(content);
    if (!methodMatch) {
        throw new Error('Bruno (.bru) file must contain an HTTP method block (e.g. get { url: ... })');
    }
    const method = methodMatch[1].toUpperCase();
    const urlMatch = /url:\s*([^\n}]+)/i.exec(methodMatch[2]);
    const headersMatch = /headers\s*\{([\s\S]*?)\}/i.exec(content);
    const bodyJsonMatch = /body:json\s*\{([\s\S]*?)\n\}/i.exec(content);
    const headers = [];
    if (headersMatch) {
        for (const line of headersMatch[1].split(/\r?\n/)) {
            const idx = line.indexOf(':');
            if (idx > 0) {
                const key = line.slice(0, idx).trim();
                const value = line.slice(idx + 1).trim();
                if (key)
                    headers.push({ id: `hd-${randomUUID().slice(0, 8)}`, key, value, enabled: true });
            }
        }
    }
    const collectionId = `col-${randomUUID().slice(0, 8)}`;
    const req = defaultRequest(workspaceId, collectionId, null, 0);
    req.name = nameMatch?.[1]?.trim() || `${method} Bruno Request`;
    req.method = method;
    req.urlTemplate = urlMatch?.[1]?.trim() || 'https://api.example.com';
    req.headers = headers;
    if (bodyJsonMatch) {
        req.body = { mode: 'raw', language: 'json', raw: `{${bodyJsonMatch[1]}\n}` };
    }
    return {
        format: 'bruno',
        folders: [],
        requests: [req],
        examples: [],
        warnings: [],
        unsupportedFeatures: [],
        quarantinedScriptCount: 0,
    };
}
//# sourceMappingURL=additional-formats.js.map