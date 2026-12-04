import { randomUUID } from 'node:crypto';
import YAML from 'yaml';
const HTTP_METHODS = ['get', 'post', 'put', 'patch', 'delete', 'head', 'options'];
const MAX_OPENAPI_INPUT_CHARS = 5 * 1024 * 1024;
const MAX_YAML_DEPTH = 45;
function checkMaxDepth(val, depth = 0) {
    if (depth > MAX_YAML_DEPTH) {
        throw new Error(`OpenAPI document exceeds maximum nesting depth (${MAX_YAML_DEPTH})`);
    }
    if (Array.isArray(val)) {
        for (const item of val)
            checkMaxDepth(item, depth + 1);
    }
    else if (val && typeof val === 'object') {
        for (const v of Object.values(val)) {
            checkMaxDepth(v, depth + 1);
        }
    }
}
export function parseOpenApiText(rawText) {
    if (rawText.length > MAX_OPENAPI_INPUT_CHARS) {
        throw new Error(`OpenAPI document exceeds maximum size (${MAX_OPENAPI_INPUT_CHARS} bytes)`);
    }
    const trimmed = rawText.trim();
    if (!trimmed)
        throw new Error('OpenAPI document is empty');
    let parsed;
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
        parsed = JSON.parse(trimmed);
    }
    else {
        parsed = YAML.parse(trimmed, { maxAliasCount: 50 });
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('OpenAPI document must parse to an object');
    }
    checkMaxDepth(parsed);
    return parsed;
}
function rewriteSwaggerRefs(val) {
    if (Array.isArray(val))
        return val.map(rewriteSwaggerRefs);
    if (val && typeof val === 'object') {
        const out = {};
        for (const [k, v] of Object.entries(val)) {
            if (k === '$ref' && typeof v === 'string' && v.startsWith('#/definitions/')) {
                out[k] = `#/components/schemas/${v.slice('#/definitions/'.length)}`;
            }
            else {
                out[k] = rewriteSwaggerRefs(v);
            }
        }
        return out;
    }
    return val;
}
function convertSwagger2ToOpenApi3(swagger, warnings, unsupportedFeatures) {
    const scheme = Array.isArray(swagger.schemes) && swagger.schemes[0] ? swagger.schemes[0] : 'https';
    const host = swagger.host?.trim();
    const basePath = swagger.basePath?.trim() || '';
    if (!host) {
        warnings.push({
            path: 'host',
            severity: 'warning',
            message: 'Swagger 2.0 document has no "host"; defaulted server URL to https://api.example.com.',
        });
    }
    const serverUrl = host ? `${scheme}://${host}${basePath}` : `https://api.example.com${basePath}`;
    const securitySchemes = {};
    for (const [name, rawDef] of Object.entries(swagger.securityDefinitions ?? {})) {
        if (!rawDef || typeof rawDef !== 'object')
            continue;
        const def = rawDef;
        if (def.type === 'basic') {
            securitySchemes[name] = { type: 'http', scheme: 'basic' };
        }
        else if (def.type === 'apiKey') {
            securitySchemes[name] = { type: 'apiKey', in: def.in ?? 'header', name: def.name ?? 'X-API-Key' };
        }
        else if (def.type === 'oauth2') {
            const flow = String(def.flow ?? 'accessCode');
            const flowKey = flow === 'application' ? 'clientCredentials' : flow === 'implicit' ? 'implicit' : 'authorizationCode';
            securitySchemes[name] = {
                type: 'oauth2',
                flows: {
                    [flowKey]: {
                        authorizationUrl: def.authorizationUrl ?? '',
                        tokenUrl: def.tokenUrl ?? '',
                        scopes: def.scopes ?? {},
                    },
                },
            };
        }
        else {
            if (!unsupportedFeatures.includes(`swagger-security-${String(def.type)}`)) {
                unsupportedFeatures.push(`swagger-security-${String(def.type)}`);
            }
            warnings.push({
                path: `securityDefinitions.${name}`,
                severity: 'warning',
                message: `Unsupported Swagger 2.0 security scheme "${name}" (${String(def.type)}).`,
            });
        }
    }
    const convertedPaths = {};
    for (const [pathKey, rawPathItem] of Object.entries(swagger.paths ?? {})) {
        if (!rawPathItem || typeof rawPathItem !== 'object')
            continue;
        const newPathItem = {};
        if (Array.isArray(rawPathItem.parameters)) {
            newPathItem.parameters = rewriteSwaggerRefs(rawPathItem.parameters);
        }
        for (const methodKey of HTTP_METHODS) {
            const rawOp = rawPathItem[methodKey];
            if (!rawOp || typeof rawOp !== 'object')
                continue;
            const op = { ...rawOp };
            const params = Array.isArray(op.parameters) ? op.parameters : [];
            const nonBodyParams = [];
            const consumes = Array.isArray(op.consumes)
                ? op.consumes.map(String)
                : Array.isArray(swagger.consumes)
                    ? swagger.consumes.map(String)
                    : ['application/json'];
            const formFields = {};
            let bodyParam = null;
            for (const p of params) {
                if (p.in === 'body') {
                    bodyParam = p;
                }
                else if (p.in === 'formData') {
                    formFields[String(p.name ?? 'field')] = {
                        type: p.type === 'file' ? 'string' : (p.type ?? 'string'),
                        format: p.type === 'file' ? 'binary' : p.format,
                        example: p['x-example'] ?? p.default,
                    };
                }
                else {
                    nonBodyParams.push(rewriteSwaggerRefs(p));
                }
            }
            op.parameters = nonBodyParams;
            if (bodyParam) {
                const mediaType = consumes[0] || 'application/json';
                op.requestBody = {
                    content: {
                        [mediaType]: {
                            schema: rewriteSwaggerRefs(bodyParam.schema ?? {}),
                        },
                    },
                };
            }
            else if (Object.keys(formFields).length > 0) {
                const mediaType = consumes.includes('multipart/form-data')
                    ? 'multipart/form-data'
                    : 'application/x-www-form-urlencoded';
                op.requestBody = {
                    content: {
                        [mediaType]: {
                            schema: { type: 'object', properties: formFields },
                        },
                    },
                };
            }
            convertedPaths[pathKey] = convertedPaths[pathKey] ?? newPathItem;
            newPathItem[methodKey] = op;
        }
        convertedPaths[pathKey] = newPathItem;
    }
    return {
        openapi: '3.0.3',
        info: swagger.info,
        servers: [{ url: serverUrl }],
        paths: convertedPaths,
        security: swagger.security,
        components: {
            schemas: rewriteSwaggerRefs(swagger.definitions ?? {}) ?? {},
            securitySchemes,
        },
    };
}
function resolveLocalRef(doc, ref) {
    if (!ref.startsWith('#/'))
        return null;
    const parts = ref.slice(2).split('/').map((p) => p.replace(/~1/g, '/').replace(/~0/g, '~'));
    let cur = doc;
    for (const part of parts) {
        if (!cur || typeof cur !== 'object')
            return null;
        cur = cur[part];
    }
    return cur ?? null;
}
function resolveServerUrl(server, warnings, warnPath = 'servers') {
    const raw = server?.url?.trim() || 'https://api.example.com';
    return raw.replace(/\{([a-zA-Z0-9_.-]+)\}/g, (_full, varName) => {
        const def = server?.variables?.[varName]?.default;
        if (def !== undefined)
            return def;
        warnings?.push({
            path: warnPath,
            severity: 'warning',
            message: `Server variable "{${varName}}" has no default value; preserved as {{${varName}}}.`,
        });
        return `{{${varName}}}`;
    }).replace(/\/+$/, '');
}
function mapSecuritySchemeToAuth(schemeName, schemeDef, warnings, unsupportedFeatures, warnPath) {
    if (!schemeDef || typeof schemeDef !== 'object')
        return null;
    const s = schemeDef;
    const type = String(s.type ?? '');
    if (type === 'http') {
        const scheme = String(s.scheme ?? '').toLowerCase();
        if (scheme === 'bearer') {
            return { type: 'bearer', token: `{{${schemeName}_token}}`, prefix: 'Bearer' };
        }
        if (scheme === 'basic') {
            return { type: 'basic', username: `{{${schemeName}_username}}`, password: `{{${schemeName}_password}}` };
        }
    }
    if (type === 'apiKey') {
        const loc = s.in === 'query' ? 'query' : 'header';
        return {
            type: 'apikey',
            key: String(s.name ?? 'X-API-Key'),
            value: `{{${schemeName}_apiKey}}`,
            in: loc,
        };
    }
    if (type === 'oauth2' && s.flows && typeof s.flows === 'object') {
        const flows = s.flows;
        const authCode = flows.authorizationCode;
        const clientCreds = flows.clientCredentials;
        if (authCode) {
            return {
                type: 'oauth2',
                grantType: 'authorization_code_pkce',
                authorizationUrl: String(authCode.authorizationUrl ?? ''),
                tokenUrl: String(authCode.tokenUrl ?? ''),
                clientId: `{{${schemeName}_clientId}}`,
                scope: Object.keys(authCode.scopes ?? {}).join(' '),
                accessToken: '',
                headerPrefix: 'Bearer',
            };
        }
        if (clientCreds) {
            return {
                type: 'oauth2',
                grantType: 'client_credentials',
                authorizationUrl: '',
                tokenUrl: String(clientCreds.tokenUrl ?? ''),
                clientId: `{{${schemeName}_clientId}}`,
                scope: Object.keys(clientCreds.scopes ?? {}).join(' '),
                accessToken: '',
                headerPrefix: 'Bearer',
            };
        }
    }
    if (!unsupportedFeatures.includes(`security-${type}`))
        unsupportedFeatures.push(`security-${type}`);
    warnings.push({
        path: warnPath,
        severity: 'warning',
        message: `Unsupported OpenAPI security scheme "${schemeName}" (${type || 'unknown'}).`,
    });
    return null;
}
function resolveSecurityListToAuth(doc, securityList, fallbackAuth, warnings, unsupportedFeatures, warnPath) {
    if (!securityList)
        return fallbackAuth;
    if (securityList.length === 0)
        return { type: 'none' };
    if (securityList.length > 1) {
        warnings.push({
            path: warnPath,
            severity: 'warning',
            message: `Multiple alternative security requirements found at ${warnPath}; selected the first scheme.`,
        });
    }
    const firstReq = securityList[0] ?? {};
    const keys = Object.keys(firstReq);
    if (keys.length === 0)
        return { type: 'none' };
    if (keys.length > 1) {
        warnings.push({
            path: warnPath,
            severity: 'warning',
            message: `Conjunctive security schemes (${keys.join(' + ')}) at ${warnPath} are not simultaneously supported; selected "${keys[0]}".`,
        });
    }
    const schemeName = keys[0];
    const schemeDef = doc.components?.securitySchemes?.[schemeName];
    return mapSecuritySchemeToAuth(schemeName, schemeDef, warnings, unsupportedFeatures, warnPath) ?? fallbackAuth;
}
function buildExampleFromSchema(doc, schema, depth = 0) {
    if (!schema || typeof schema !== 'object' || depth > 5)
        return {};
    const s = schema;
    if (typeof s.$ref === 'string') {
        const target = resolveLocalRef(doc, s.$ref);
        return target ? buildExampleFromSchema(doc, target, depth + 1) : {};
    }
    if (s.example !== undefined)
        return s.example;
    if (Array.isArray(s.enum) && s.enum.length > 0)
        return s.enum[0];
    if (s.type === 'string')
        return s.format === 'email' ? 'user@example.com' : 'string';
    if (s.type === 'integer' || s.type === 'number')
        return 0;
    if (s.type === 'boolean')
        return true;
    if (s.type === 'array')
        return [buildExampleFromSchema(doc, s.items, depth + 1)];
    if (s.type === 'object' || s.properties) {
        const out = {};
        const props = (s.properties ?? {});
        for (const [k, v] of Object.entries(props)) {
            out[k] = buildExampleFromSchema(doc, v, depth + 1);
        }
        return out;
    }
    return {};
}
export function importOpenApi3(rawInput, workspaceId) {
    const warnings = [];
    const unsupportedFeatures = [];
    let doc;
    if (typeof rawInput === 'string') {
        doc = parseOpenApiText(rawInput);
    }
    else if (rawInput && typeof rawInput === 'object') {
        doc = rawInput;
    }
    else {
        throw new Error('OpenAPI document must be a JSON or YAML object');
    }
    if (doc.swagger && String(doc.swagger).startsWith('2.')) {
        doc = convertSwagger2ToOpenApi3(doc, warnings, unsupportedFeatures);
    }
    else if (!doc.openapi || !String(doc.openapi).startsWith('3.')) {
        throw new Error('Only OpenAPI 3.x and Swagger 2.0 documents are supported');
    }
    if (!doc.paths || typeof doc.paths !== 'object') {
        throw new Error('OpenAPI document is missing "paths"');
    }
    if (doc.webhooks) {
        unsupportedFeatures.push('webhooks');
        warnings.push({
            path: 'webhooks',
            severity: 'warning',
            message: 'OpenAPI webhooks are not imported as client requests.',
        });
    }
    const baseUrl = resolveServerUrl(doc.servers?.[0], warnings, 'servers[0]');
    if ((doc.servers?.length ?? 0) > 1) {
        warnings.push({
            path: 'servers',
            severity: 'warning',
            message: `Multiple servers found (${doc.servers.length}); defaulted {{baseUrl}} to "${baseUrl}" and saved additional servers as collection variables.`,
        });
    }
    const collectionAuth = resolveSecurityListToAuth(doc, doc.security, { type: 'none' }, warnings, unsupportedFeatures, 'security');
    const collectionId = `col-${randomUUID().slice(0, 8)}`;
    const serverVars = [
        {
            id: `var-${randomUUID().slice(0, 8)}`,
            key: 'baseUrl',
            value: baseUrl,
            enabled: true,
            isSecret: false,
        },
        ...(doc.servers ?? []).slice(1).map((srv, idx) => ({
            id: `var-${randomUUID().slice(0, 8)}`,
            key: `server_${idx + 2}`,
            value: resolveServerUrl(srv, warnings, `servers[${idx + 1}]`),
            enabled: true,
            isSecret: false,
        })),
    ];
    const collection = {
        id: collectionId,
        workspaceId,
        name: doc.info?.title?.trim() || 'OpenAPI Import',
        description: doc.info?.description ?? '',
        auth: collectionAuth,
        scripts: {
            preRequest: { code: '', approved: true },
            postResponse: { code: '', approved: true },
        },
        variables: serverVars,
        sortOrder: 0,
        version: 1,
    };
    const folderByTag = new Map();
    const requests = [];
    const examples = [];
    for (const [pathKey, pathItem] of Object.entries(doc.paths)) {
        if (!pathItem || typeof pathItem !== 'object')
            continue;
        const pathParams = Array.isArray(pathItem.parameters) ? pathItem.parameters : [];
        const pathServers = Array.isArray(pathItem.servers) ? pathItem.servers : undefined;
        for (const methodKey of HTTP_METHODS) {
            const op = pathItem[methodKey];
            if (!op || typeof op !== 'object')
                continue;
            if (op.callbacks) {
                if (!unsupportedFeatures.includes('callbacks'))
                    unsupportedFeatures.push('callbacks');
                warnings.push({
                    path: `${pathKey}.${methodKey}.callbacks`,
                    severity: 'warning',
                    message: `Skipped unsupported OpenAPI callbacks on ${methodKey.toUpperCase()} ${pathKey}`,
                });
            }
            const tags = Array.isArray(op.tags) ? op.tags.map(String) : [];
            let folderId = null;
            if (tags[0]) {
                let folder = folderByTag.get(tags[0]);
                if (!folder) {
                    folder = {
                        id: `fol-${randomUUID().slice(0, 8)}`,
                        workspaceId,
                        collectionId,
                        parentFolderId: null,
                        name: tags[0],
                        description: '',
                        auth: { type: 'inherit' },
                        scripts: {
                            preRequest: { code: '', approved: true },
                            postResponse: { code: '', approved: true },
                        },
                        sortOrder: folderByTag.size,
                        version: 1,
                    };
                    folderByTag.set(tags[0], folder);
                }
                folderId = folder.id;
            }
            const opParams = Array.isArray(op.parameters) ? op.parameters : [];
            const mergedParams = [...pathParams, ...opParams];
            const queryParams = [];
            const headers = [];
            for (const rawParam of mergedParams) {
                if (!rawParam || typeof rawParam !== 'object')
                    continue;
                const paramObj = rawParam;
                if (typeof paramObj.$ref === 'string' && !paramObj.$ref.startsWith('#/')) {
                    if (!unsupportedFeatures.includes('remote-$ref'))
                        unsupportedFeatures.push('remote-$ref');
                    warnings.push({
                        path: `${pathKey}.${methodKey}.parameters`,
                        severity: 'warning',
                        message: `Skipped remote $ref "${paramObj.$ref}" (remote ref fetching is disabled by default)`,
                    });
                    continue;
                }
                const resolved = typeof paramObj.$ref === 'string'
                    ? resolveLocalRef(doc, paramObj.$ref)
                    : paramObj;
                if (!resolved)
                    continue;
                const name = String(resolved.name ?? '');
                const loc = String(resolved.in ?? '');
                const exampleVal = resolved.example !== undefined ? String(resolved.example) : '';
                if (loc === 'query' && name) {
                    queryParams.push({ id: `qp-${randomUUID().slice(0, 8)}`, key: name, value: exampleVal, enabled: true });
                }
                else if (loc === 'header' && name) {
                    headers.push({ id: `hd-${randomUUID().slice(0, 8)}`, key: name, value: exampleVal, enabled: true });
                }
            }
            const requestId = `req-${randomUUID().slice(0, 8)}`;
            let body = { mode: 'none' };
            const reqBody = op.requestBody;
            if (reqBody && typeof reqBody === 'object') {
                const content = reqBody.content;
                const jsonMediaKey = Object.keys(content ?? {}).find((k) => k === 'application/json' || k.endsWith('+json'));
                const formUrlMedia = content?.['application/x-www-form-urlencoded'];
                const multipartMedia = content?.['multipart/form-data'];
                if (jsonMediaKey && content?.[jsonMediaKey]) {
                    const jsonMedia = content[jsonMediaKey];
                    let exampleObj = jsonMedia.example;
                    const namedExamples = jsonMedia.examples;
                    if (namedExamples && typeof namedExamples === 'object') {
                        for (const [exName, exDef] of Object.entries(namedExamples)) {
                            if (exDef?.externalValue) {
                                warnings.push({
                                    path: `${pathKey}.${methodKey}.requestBody.examples.${exName}`,
                                    severity: 'warning',
                                    message: `Skipped externalValue example "${exName}" on ${methodKey.toUpperCase()} ${pathKey}.`,
                                });
                            }
                            else if (exDef && exDef.value !== undefined) {
                                if (exampleObj === undefined)
                                    exampleObj = exDef.value;
                                examples.push({
                                    id: `ex-${randomUUID().slice(0, 8)}`,
                                    workspaceId,
                                    requestId,
                                    name: exName,
                                    statusCode: 200,
                                    statusText: 'OK',
                                    headers: [{ id: `hd-${randomUUID().slice(0, 8)}`, key: 'Content-Type', value: jsonMediaKey, enabled: true }],
                                    body: typeof exDef.value === 'string' ? exDef.value : JSON.stringify(exDef.value, null, 2),
                                    version: 1,
                                });
                            }
                        }
                    }
                    if (exampleObj === undefined && jsonMedia.schema) {
                        const schemaObj = jsonMedia.schema;
                        if (typeof schemaObj.$ref === 'string' && !schemaObj.$ref.startsWith('#/')) {
                            if (!unsupportedFeatures.includes('remote-$ref'))
                                unsupportedFeatures.push('remote-$ref');
                            warnings.push({
                                path: `${pathKey}.${methodKey}.requestBody`,
                                severity: 'warning',
                                message: `Skipped remote schema $ref "${schemaObj.$ref}"`,
                            });
                        }
                        else {
                            exampleObj = buildExampleFromSchema(doc, jsonMedia.schema);
                        }
                    }
                    body = {
                        mode: 'raw',
                        language: 'json',
                        raw: typeof exampleObj === 'string' ? exampleObj : JSON.stringify(exampleObj ?? {}, null, 2),
                    };
                    if (!headers.some((h) => h.key.toLowerCase() === 'content-type')) {
                        headers.push({ id: `hd-${randomUUID().slice(0, 8)}`, key: 'Content-Type', value: jsonMediaKey, enabled: true });
                    }
                }
                else if (formUrlMedia) {
                    const schema = (formUrlMedia.schema ?? {});
                    const resolvedSchema = typeof schema.$ref === 'string' ? resolveLocalRef(doc, schema.$ref) : schema;
                    const props = (resolvedSchema?.properties ?? {});
                    body = {
                        mode: 'urlencoded',
                        entries: Object.entries(props).map(([k, v]) => ({
                            id: `ue-${randomUUID().slice(0, 8)}`,
                            key: k,
                            value: v.example !== undefined ? String(v.example) : '',
                            enabled: true,
                        })),
                    };
                }
                else if (multipartMedia) {
                    const schema = (multipartMedia.schema ?? {});
                    const resolvedSchema = typeof schema.$ref === 'string' ? resolveLocalRef(doc, schema.$ref) : schema;
                    const props = (resolvedSchema?.properties ?? {});
                    body = {
                        mode: 'multipart',
                        entries: Object.entries(props).map(([k, v]) => v.format === 'binary' || v.type === 'file'
                            ? {
                                id: `mp-${randomUUID().slice(0, 8)}`,
                                key: k,
                                fieldType: 'file',
                                fileName: 'file.bin',
                                contentBase64: '',
                                enabled: true,
                            }
                            : {
                                id: `mp-${randomUUID().slice(0, 8)}`,
                                key: k,
                                fieldType: 'text',
                                value: v.example !== undefined ? String(v.example) : '',
                                enabled: true,
                            }),
                    };
                }
                else if (content && Object.keys(content).length > 0) {
                    const firstMedia = Object.keys(content)[0];
                    if (!unsupportedFeatures.includes(`media-${firstMedia}`))
                        unsupportedFeatures.push(`media-${firstMedia}`);
                    warnings.push({
                        path: `${pathKey}.${methodKey}.requestBody`,
                        severity: 'warning',
                        message: `Unsupported requestBody media type "${firstMedia}" on ${methodKey.toUpperCase()} ${pathKey}.`,
                    });
                }
            }
            const opServers = Array.isArray(op.servers) ? op.servers : pathServers;
            const opBaseUrl = opServers?.[0]
                ? resolveServerUrl(opServers[0], warnings, `${pathKey}.${methodKey}.servers`)
                : '{{baseUrl}}';
            const opSecurity = Array.isArray(op.security)
                ? op.security
                : undefined;
            const opAuth = resolveSecurityListToAuth(doc, opSecurity, { type: 'inherit' }, warnings, unsupportedFeatures, `${pathKey}.${methodKey}.security`);
            const normalizedPath = pathKey.replace(/\{([a-zA-Z0-9_.-]+)\}/g, '{{$1}}');
            requests.push({
                id: requestId,
                workspaceId,
                collectionId,
                folderId,
                name: String(op.summary || op.operationId || `${methodKey.toUpperCase()} ${pathKey}`),
                protocol: 'http',
                method: methodKey.toUpperCase(),
                urlTemplate: `${opBaseUrl}${normalizedPath.startsWith('/') ? '' : '/'}${normalizedPath}`,
                queryParams,
                headers,
                auth: opAuth,
                body,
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
                documentation: String(op.description ?? ''),
                sortOrder: requests.length,
                version: 1,
            });
        }
    }
    return {
        format: 'openapi-3',
        collection,
        folders: Array.from(folderByTag.values()),
        requests,
        examples,
        warnings,
        unsupportedFeatures,
        quarantinedScriptCount: 0,
    };
}
export function importAsyncApi(rawInput, workspaceId) {
    const warnings = [];
    const unsupportedFeatures = [];
    let doc;
    if (typeof rawInput === 'string') {
        doc = parseOpenApiText(rawInput);
    }
    else if (rawInput && typeof rawInput === 'object') {
        doc = rawInput;
    }
    else {
        throw new Error('AsyncAPI document must be a JSON or YAML object');
    }
    if (!doc.asyncapi || (!String(doc.asyncapi).startsWith('2.') && !String(doc.asyncapi).startsWith('3.'))) {
        throw new Error('Only AsyncAPI 2.x and 3.x documents are supported (missing "asyncapi")');
    }
    const info = (doc.info ?? {});
    const servers = (doc.servers ?? {});
    const firstServer = Object.values(servers)[0];
    const proto = String(firstServer?.protocol ?? 'wss').toLowerCase();
    const baseUrl = firstServer?.url || (firstServer?.host ? `${proto}://${firstServer.host}` : 'wss://events.example.com');
    const isWs = proto.startsWith('ws');
    const collectionId = `col-${randomUUID().slice(0, 8)}`;
    const collection = {
        id: collectionId,
        workspaceId,
        name: info.title?.trim() || 'AsyncAPI Import',
        description: info.description ?? '',
        auth: { type: 'none' },
        scripts: { preRequest: { code: '', approved: true }, postResponse: { code: '', approved: true } },
        variables: [{ id: `var-${randomUUID().slice(0, 8)}`, key: 'baseUrl', value: baseUrl.replace(/\/+$/, ''), enabled: true, isSecret: false }],
        sortOrder: 0,
        version: 1,
    };
    const channels = (doc.channels ?? {});
    const requests = [];
    for (const [channelName, ch] of Object.entries(channels)) {
        if (!ch || typeof ch !== 'object')
            continue;
        const address = String(ch.address ?? channelName);
        const normalizedPath = address.startsWith('/') ? address : `/${address}`;
        const payload = ch.subscribe?.message ??
            ch.publish?.message ??
            (ch.messages ? Object.values(ch.messages)[0] : undefined);
        const payloadObj = payload && typeof payload === 'object' ? payload.payload : undefined;
        const sampleBody = payloadObj ? buildExampleFromSchema(doc, payloadObj) : { channel: channelName };
        requests.push({
            id: `req-${randomUUID().slice(0, 8)}`,
            workspaceId,
            collectionId,
            folderId: null,
            name: String(ch.summary || ch.description || channelName),
            protocol: isWs ? 'websocket' : 'http',
            method: isWs ? 'GET' : 'POST',
            urlTemplate: `{{baseUrl}}${normalizedPath}`,
            queryParams: [],
            headers: [],
            auth: { type: 'inherit' },
            body: { mode: 'raw', language: 'json', raw: JSON.stringify(sampleBody ?? {}, null, 2) },
            scripts: { preRequest: { code: '', approved: true }, postResponse: { code: '', approved: true } },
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
            documentation: String(ch.description ?? ''),
            sortOrder: requests.length,
            version: 1,
        });
    }
    return {
        format: 'openapi-3',
        collection,
        folders: [],
        requests,
        examples: [],
        warnings,
        unsupportedFeatures,
        quarantinedScriptCount: 0,
    };
}
export function lintCollectionGovernance(collection, requests) {
    const findings = [];
    let deductions = 0;
    if (collection.auth.type === 'none' && requests.every((r) => r.auth.type === 'inherit' || r.auth.type === 'none')) {
        deductions += 15;
        findings.push({
            severity: 'warning',
            rule: 'collection-auth',
            location: collection.name,
            message: 'No collection-level or request-level authentication scheme is configured.',
        });
    }
    if (!collection.description.trim()) {
        deductions += 5;
        findings.push({
            severity: 'info',
            rule: 'collection-description',
            location: collection.name,
            message: 'Collection is missing a top-level description.',
        });
    }
    for (const r of requests) {
        if (/^(new request|untitled)/i.test(r.name.trim())) {
            deductions += 5;
            findings.push({
                severity: 'warning',
                rule: 'operation-naming',
                location: r.name,
                message: `Request "${r.name}" uses a generic placeholder name.`,
            });
        }
        if (!r.documentation.trim()) {
            deductions += 3;
            findings.push({
                severity: 'info',
                rule: 'operation-description',
                location: r.name,
                message: `Request "${r.name}" has no endpoint documentation.`,
            });
        }
        if (r.urlTemplate.startsWith('http://') && !r.urlTemplate.includes('127.0.0.1') && !r.urlTemplate.includes('localhost')) {
            deductions += 10;
            findings.push({
                severity: 'error',
                rule: 'https-preferred',
                location: r.name,
                message: `Request "${r.name}" uses unencrypted http:// instead of https://.`,
            });
        }
        if (!r.scripts.postResponse.code.includes('pm.test')) {
            deductions += 4;
            findings.push({
                severity: 'warning',
                rule: 'test-assertions',
                location: r.name,
                message: `Request "${r.name}" has no pm.test assertions.`,
            });
        }
    }
    return { score: Math.max(0, 100 - deductions), findings };
}
//# sourceMappingURL=openapi.js.map