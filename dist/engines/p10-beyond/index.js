function extractSetVars(scriptCode) {
    const found = new Set();
    const re = /pm\.(?:environment|collectionVariables|globals|variables)\.set\(\s*['"`]([^'"`]+)['"`]/g;
    for (const m of scriptCode.matchAll(re)) {
        if (m[1])
            found.add(m[1]);
    }
    return [...found];
}
function extractConsumedVars(req) {
    const found = new Set();
    const chunks = [
        req.urlTemplate,
        ...req.headers.map((h) => `${h.key} ${h.value}`),
        ...req.queryParams.map((q) => `${q.key} ${q.value}`),
        JSON.stringify(req.auth),
        JSON.stringify(req.body),
        req.scripts.preRequest.code,
        req.scripts.postResponse.code,
    ];
    const combined = chunks.join('\n');
    for (const m of combined.matchAll(/\{\{\s*([^${}\s]+)\s*\}\}/g)) {
        if (m[1])
            found.add(m[1]);
    }
    for (const m of combined.matchAll(/pm\.(?:environment|collectionVariables|globals|variables)\.get\(\s*['"`]([^'"`]+)['"`]/g)) {
        if (m[1])
            found.add(m[1]);
    }
    return [...found];
}
export function buildCollectionDependencyGraph(collection, requests) {
    const collectionDefinedVars = new Set(collection.variables.map((v) => v.key));
    const nodes = requests.map((req) => {
        const produces = Array.from(new Set([
            ...extractSetVars(req.scripts.preRequest.code),
            ...extractSetVars(req.scripts.postResponse.code),
        ]));
        const consumes = extractConsumedVars(req);
        return {
            requestId: req.id,
            name: req.name,
            method: req.method,
            produces,
            consumes,
        };
    });
    const producerMap = new Map();
    for (const n of nodes) {
        for (const v of n.produces) {
            const list = producerMap.get(v) ?? [];
            list.push(n.requestId);
            producerMap.set(v, list);
        }
    }
    const edges = [];
    const orphanMap = new Map();
    for (const n of nodes) {
        for (const v of n.consumes) {
            const producers = producerMap.get(v);
            if (producers && producers.length > 0) {
                for (const fromId of producers) {
                    if (fromId !== n.requestId) {
                        edges.push({ fromRequestId: fromId, toRequestId: n.requestId, variable: v });
                    }
                }
            }
            else if (!collectionDefinedVars.has(v)) {
                const set = orphanMap.get(v) ?? new Set();
                set.add(n.requestId);
                orphanMap.set(v, set);
            }
        }
    }
    return {
        collectionId: collection.id,
        collectionName: collection.name,
        nodes,
        edges,
        orphanedConsumers: [...orphanMap.entries()].map(([variable, reqIds]) => ({
            variable,
            requestIds: [...reqIds],
        })),
    };
}
export function auditResponseSecurityAndPii(params) {
    const findings = [];
    const headerMap = new Map(params.headers.map((h) => [h.name.toLowerCase(), h.value]));
    if (!headerMap.has('x-content-type-options')) {
        findings.push({
            severity: 'low',
            category: 'owasp-header',
            message: 'Missing X-Content-Type-Options: nosniff header.',
        });
    }
    if (!headerMap.has('strict-transport-security')) {
        findings.push({
            severity: 'low',
            category: 'owasp-header',
            message: 'Missing Strict-Transport-Security (HSTS) header.',
        });
    }
    if (headerMap.get('access-control-allow-origin') === '*') {
        findings.push({
            severity: 'medium',
            category: 'cors',
            message: 'Wildcard CORS header (Access-Control-Allow-Origin: *) detected.',
        });
    }
    if (headerMap.has('x-powered-by')) {
        findings.push({
            severity: 'low',
            category: 'fingerprint',
            message: `Server technology disclosed via X-Powered-By: ${headerMap.get('x-powered-by')}.`,
        });
    }
    const body = params.bodyText ?? '';
    if (/eyJ[a-zA-Z0-9_-]{10,}\.eyJ[a-zA-Z0-9_-]{10,}\.[a-zA-Z0-9_-]{10,}/.test(body)) {
        findings.push({ severity: 'medium', category: 'pii-leak', message: 'JWT token detected in response body.' });
    }
    if (/(?:SQLSTATE|syntax error at or near|ORA-\d{4,5}|MongoServerError)/i.test(body)) {
        findings.push({ severity: 'high', category: 'pii-leak', message: 'Database/SQL error details exposed in response body.' });
    }
    if (/\n\s+at\s+[A-Za-z0-9_.$]+\s+\([^)]+:\d+:\d+\)/.test(body)) {
        findings.push({ severity: 'high', category: 'pii-leak', message: 'Stack trace exposed in response body.' });
    }
    return findings;
}
export function detectContractDrift(baseline, live) {
    const items = [];
    if (baseline.statusCode !== null && live.statusCode !== null && baseline.statusCode !== live.statusCode) {
        items.push({
            path: 'status',
            kind: 'breaking',
            message: `Status changed from ${baseline.statusCode} to ${live.statusCode}`,
        });
    }
    let baseJson;
    let liveJson;
    try {
        baseJson = JSON.parse(baseline.bodyText ?? '');
        liveJson = JSON.parse(live.bodyText ?? '');
    }
    catch {
        return items;
    }
    const compare = (b, l, path) => {
        const bType = Array.isArray(b) ? 'array' : b === null ? 'null' : typeof b;
        const lType = Array.isArray(l) ? 'array' : l === null ? 'null' : typeof l;
        if (bType !== lType) {
            items.push({ path, kind: 'breaking', message: `Type changed from ${bType} to ${lType}` });
            return;
        }
        if (bType === 'object' && b && l) {
            const bRec = b;
            const lRec = l;
            for (const k of Object.keys(bRec)) {
                if (!(k in lRec)) {
                    items.push({ path: `${path}.${k}`, kind: 'breaking', message: `Removed field "${k}"` });
                }
                else {
                    compare(bRec[k], lRec[k], `${path}.${k}`);
                }
            }
            for (const k of Object.keys(lRec)) {
                if (!(k in bRec)) {
                    items.push({ path: `${path}.${k}`, kind: 'non-breaking', message: `Added new field "${k}"` });
                }
            }
        }
        else if (bType === 'array' && Array.isArray(b) && Array.isArray(l) && b.length > 0 && l.length > 0) {
            compare(b[0], l[0], `${path}[0]`);
        }
    };
    compare(baseJson, liveJson, '$');
    return items;
}
//# sourceMappingURL=index.js.map