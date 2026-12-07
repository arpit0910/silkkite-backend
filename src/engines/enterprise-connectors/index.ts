import { createHash, createHmac } from 'node:crypto';
import { parseOpenApiText } from '../import-export/openapi.js';

export interface SpecValidationIssue {
  path: string;
  severity: 'error' | 'warning';
  message: string;
}

export interface SpecEndpointOutline {
  method: string;
  path: string;
  summary: string;
  description?: string;
  tags: string[];
  operationId?: string;
  parameters: Array<{ name: string; in: string; required?: boolean; type?: string; description?: string }>;
  requestBodySchema?: unknown;
  responses: Array<{ status: string; description: string; schema?: unknown }>;
}

export interface SpecValidationSummary {
  valid: boolean;
  title: string;
  version: string;
  openApiVersion: string;
  servers: string[];
  schemas: Array<{ name: string; schema: unknown }>;
  endpoints: SpecEndpointOutline[];
  issues: SpecValidationIssue[];
}

function resolveLocalRef(doc: Record<string, unknown>, ref: string, seen = new Set<string>()): unknown {
  if (!ref.startsWith('#/') || seen.has(ref)) return undefined;
  seen.add(ref);
  const parts = ref.slice(2).split('/').map((p) => p.replace(/~1/g, '/').replace(/~0/g, '~'));
  let cur: unknown = doc;
  for (const part of parts) {
    if (!cur || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string, unknown>)[part];
  }
  if (cur && typeof cur === 'object' && '$ref' in (cur as Record<string, unknown>)) {
    const nestedRef = (cur as Record<string, unknown>).$ref;
    if (typeof nestedRef === 'string') return resolveLocalRef(doc, nestedRef, seen);
  }
  return cur;
}

function collectRefs(node: unknown, path: string, out: Array<{ ref: string; path: string }>): void {
  if (Array.isArray(node)) {
    node.forEach((item, idx) => collectRefs(item, `${path}[${idx}]`, out));
    return;
  }
  if (node && typeof node === 'object') {
    const rec = node as Record<string, unknown>;
    if (typeof rec.$ref === 'string') {
      out.push({ ref: rec.$ref, path });
    }
    for (const [k, v] of Object.entries(rec)) {
      if (k !== '$ref') collectRefs(v, path ? `${path}.${k}` : k, out);
    }
  }
}

export function validateAndOutlineOpenApi(rawContent: string): SpecValidationSummary {
  const issues: SpecValidationIssue[] = [];
  let doc: Record<string, unknown>;
  try {
    doc = parseOpenApiText(rawContent) as unknown as Record<string, unknown>;
  } catch (err) {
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

  const openApiVersion =
    typeof doc.openapi === 'string'
      ? doc.openapi
      : typeof doc.swagger === 'string'
        ? `swagger ${doc.swagger}`
        : 'missing';

  if (openApiVersion === 'missing') {
    issues.push({ path: 'openapi', severity: 'error', message: 'Missing top-level "openapi" (or "swagger") version field.' });
  }

  const info = (doc.info && typeof doc.info === 'object' ? doc.info : {}) as Record<string, unknown>;
  const title = typeof info.title === 'string' && info.title.trim() ? info.title : 'Untitled API';
  const version = typeof info.version === 'string' && info.version.trim() ? info.version : '1.0.0';
  if (typeof info.title !== 'string' || !info.title.trim()) {
    issues.push({ path: 'info.title', severity: 'warning', message: 'info.title should be a non-empty string.' });
  }

  // Validate $ref targets
  const refs: Array<{ ref: string; path: string }> = [];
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
        .map((s) => (s && typeof s === 'object' ? (s as Record<string, unknown>).url : undefined))
        .filter((u): u is string => typeof u === 'string')
    : [];

  const components = (doc.components && typeof doc.components === 'object'
    ? doc.components
    : {}) as Record<string, unknown>;
  const rawSchemas = (components.schemas && typeof components.schemas === 'object'
    ? components.schemas
    : doc.definitions && typeof doc.definitions === 'object'
      ? doc.definitions
      : {}) as Record<string, unknown>;

  const schemas = Object.entries(rawSchemas).map(([name, schema]) => ({ name, schema }));

  const endpoints: SpecEndpointOutline[] = [];
  const paths = (doc.paths && typeof doc.paths === 'object' ? doc.paths : {}) as Record<string, unknown>;
  const HTTP_METHODS = ['get', 'post', 'put', 'patch', 'delete', 'head', 'options'];

  for (const [pathKey, pathItem] of Object.entries(paths)) {
    if (!pathItem || typeof pathItem !== 'object') continue;
    const pathObj = pathItem as Record<string, unknown>;
    for (const method of HTTP_METHODS) {
      const op = pathObj[method];
      if (!op || typeof op !== 'object') continue;
      const opObj = op as Record<string, unknown>;
      const paramsRaw = [...(Array.isArray(pathObj.parameters) ? pathObj.parameters : []), ...(Array.isArray(opObj.parameters) ? opObj.parameters : [])];
      const resolvedParams = paramsRaw
        .map((p) => (p && typeof p === 'object' && '$ref' in (p as Record<string, unknown>) ? resolveLocalRef(doc, String((p as Record<string, unknown>).$ref)) : p))
        .filter((p): p is Record<string, unknown> => Boolean(p && typeof p === 'object'));
      const parameters = [...new Map(resolvedParams.map(p => [`${p.in}:${p.name}`, p])).values()].map((p) => ({
          name: String(p.name ?? 'param'),
          in: String(p.in ?? 'query'),
          required: Boolean(p.required),
          type:
            p.schema && typeof p.schema === 'object'
              ? String((p.schema as Record<string, unknown>).type ?? 'string')
              : 'string',
          description: typeof p.description === 'string' ? p.description : undefined,
        }));

      let requestBodySchema: unknown;
      if (opObj.requestBody && typeof opObj.requestBody === 'object') {
        const rb = opObj.requestBody as Record<string, unknown>;
        const content = (rb.content && typeof rb.content === 'object' ? rb.content : {}) as Record<string, unknown>;
        const jsonMedia = (content['application/json'] ?? Object.values(content)[0]) as Record<string, unknown> | undefined;
        if (jsonMedia?.schema && typeof jsonMedia.schema === 'object' && '$ref' in (jsonMedia.schema as Record<string, unknown>)) {
          requestBodySchema = resolveLocalRef(doc, String((jsonMedia.schema as Record<string, unknown>).$ref)) ?? jsonMedia.schema;
        } else {
          requestBodySchema = jsonMedia?.schema;
        }
      }

      const rawResponses = (opObj.responses && typeof opObj.responses === 'object' ? opObj.responses : {}) as Record<string, unknown>;
      const responses = Object.entries(rawResponses).map(([status, respVal]) => {
        const resp = (respVal && typeof respVal === 'object' ? respVal : {}) as Record<string, unknown>;
        const content = (resp.content && typeof resp.content === 'object' ? resp.content : {}) as Record<string, unknown>;
        const jsonMedia = (content['application/json'] ?? Object.values(content)[0]) as Record<string, unknown> | undefined;
        const schema =
          jsonMedia?.schema && typeof jsonMedia.schema === 'object' && '$ref' in (jsonMedia.schema as Record<string, unknown>)
            ? resolveLocalRef(doc, String((jsonMedia.schema as Record<string, unknown>).$ref)) ?? jsonMedia.schema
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
export function parseGitRepoCoordinates(provider: 'github' | 'gitlab' | 'bitbucket', repoUrl: string): {
  owner: string;
  repo: string;
  apiBase: string;
} {
  const cleaned = repoUrl.trim().replace(/\.git$/, '');
  const u = new URL(cleaned);
  const parts = u.pathname.replace(/^\/+/, '').split('/').filter(Boolean);
  if (parts.length < 2) {
    throw new Error('Repository URL must include owner and repository name (e.g. https://github.com/org/repo)');
  }
  const owner = parts[0]!;
  const repo = parts.slice(1).join('/');
  if (provider === 'github') {
    return {
      owner,
      repo: parts[1]!,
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
    repo: parts[1]!,
    apiBase: 'https://api.bitbucket.org/2.0',
  };
}

export function computeSimpleLineDiff(beforeText: string, afterText: string): {
  added: number;
  removed: number;
  unchanged: number;
  hunks: Array<{ type: 'add' | 'remove' | 'context'; line: string }>;
} {
  const beforeLines = beforeText.split('\n');
  const afterLines = afterText.split('\n');
  const beforeSet = new Set(beforeLines);
  const afterSet = new Set(afterLines);

  const hunks: Array<{ type: 'add' | 'remove' | 'context'; line: string }> = [];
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
    } else {
      unchanged += 1;
      if (hunks.length < 120) {
        hunks.push({ type: 'context', line });
      }
    }
  }
  return { added, removed, unchanged, hunks: hunks.slice(0, 200) };
}

// --- P8-07: Cloud Secret Manager Connectors (AWS SigV4, Azure Key Vault, GCP Secret Manager) ---
function hmacSha256(key: Buffer | string, data: string): Buffer {
  return createHmac('sha256', key).update(data, 'utf8').digest();
}

export function buildAwsSigV4Headers(params: {
  method: string;
  host: string;
  path: string;
  service: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  sessionToken?: string;
  target: string;
  body: string;
  now?: Date;
}): Record<string, string> {
  const now = params.now ?? new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = createHash('sha256').update(params.body, 'utf8').digest('hex');

  const canonicalHeaders =
    `content-type:application/x-amz-json-1.1\n` +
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

  const headers: Record<string, string> = {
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
