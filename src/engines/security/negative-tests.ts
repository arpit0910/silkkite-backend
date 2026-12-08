import type { AuthConfig, RequestDefinition, SecretProvider, VariableEntry } from '../../contracts/index.js';
import { parseOpenApiText } from '../import-export/openapi.js';
import { record } from '../enterprise-connectors/schema-review.js';
import { prepareAndExecuteHttpRequest } from '../request-engine/index.js';
export function buildNegativeCases(request: RequestDefinition, content: string): Array<{ name: string; request: RequestDefinition }> {
  if (request.protocol !== 'http' || request.method.toUpperCase() !== 'GET') throw new Error('Negative validation supports saved HTTP GET requests.');
  const doc = record(parseOpenApiText(content)), path = request.urlTemplate.replace(/^https?:\/\/[^/]+|^\{\{[^}]+\}\}/, '').split('?')[0] || '/';
  const entry = Object.entries(record(doc.paths)).find(([candidate]) => candidate.split('/').length === path.split('/').length && candidate.split('/').every((part, index) => part.startsWith('{') && part.endsWith('}') || part === path.split('/')[index]));
  if (!entry) throw new Error('No matching path was found in this specification.');
  const item = record(entry[1]), operation = record(item.get);
  if (!item.get) throw new Error('The specification has no matching GET operation.');
  const parameters = [...(Array.isArray(item.parameters) ? item.parameters : []), ...(Array.isArray(operation.parameters) ? operation.parameters : [])];
  const cases: Array<{ name: string; request: RequestDefinition }> = [];
  for (const raw of parameters) {
    const parameter = record(raw), schema = record(parameter.schema);
    if (parameter.in !== 'query' && parameter.in !== 'header' || typeof parameter.name !== 'string' || /token|secret|password|authorization|api.?key|cookie/i.test(parameter.name)) continue;
    const name = parameter.name, field = parameter.in === 'query' ? 'queryParams' : 'headers';
    const url = request.urlTemplate.split('?'), query = new URLSearchParams(url.slice(1).join('?'));
    if (field === 'queryParams') query.delete(name);
    const urlTemplate = url[0]! + (query.size ? `?${query}` : '');
    const entries = request[field].filter(entry => field === 'headers' ? entry.key.toLowerCase() !== name.toLowerCase() : entry.key !== name);
    if (parameter.required) cases.push({ name: `Missing required ${parameter.in}: ${name}`, request: { ...request, urlTemplate, [field]: entries } });
    let invalid: string | undefined;
    if (schema.type === 'integer' || schema.type === 'number') invalid = 'not-a-number';
    else if (schema.type === 'boolean') invalid = 'not-a-boolean';
    else if (Array.isArray(schema.enum)) { invalid = '__silkkite_invalid__'; while (schema.enum.includes(invalid)) invalid += '_'; }
    else if (typeof schema.maxLength === 'number' && schema.maxLength >= 0 && schema.maxLength < 1000) invalid = 'x'.repeat(schema.maxLength + 1);
    if (invalid !== undefined) cases.push({ name: `Invalid ${parameter.in} value: ${name}`, request: { ...request, urlTemplate, [field]: [...entries, { id: crypto.randomUUID(), key: name, value: invalid, enabled: true }] } });
  }
  return cases.slice(0, 10);
}
export async function runNegativeChecks(input: { request: RequestDefinition; content: string; environment: VariableEntry[]; collectionVariables: VariableEntry[]; collectionAuth: AuthConfig; workspaceAuth: AuthConfig; signal: AbortSignal; allowUrlHost: (url: URL) => Promise<void> | void; secretRuntime?: () => { provider: SecretProvider; checkTarget: (url: URL) => void } }) {
  const cases = buildNegativeCases(input.request, input.content);
  const run = (request: RequestDefinition) => { const vault = input.secretRuntime?.(); return prepareAndExecuteHttpRequest({ runId: `negative-${crypto.randomUUID()}`, executionMode: 'backend-runner', request: { ...request, scripts: { preRequest: { code: '', approved: true }, postResponse: { code: '', approved: true } }, settings: { ...request.settings, followRedirects: false, sendCookies: false, storeCookies: false, retryCount: 0, verifyTls: true, timeoutMs: Math.min(request.settings.timeoutMs, 5000), maxResponseBytes: 65536 } }, scopes: { environment: input.environment, collection: input.collectionVariables }, collectionAuth: input.collectionAuth, workspaceAuth: input.workspaceAuth, signal: input.signal, secretProvider: vault?.provider, allowUrlHost: async url => { await input.allowUrlHost(url); vault?.checkTarget(url); } }); };
  const baseline = await run(input.request);
  const healthy = baseline.status === 'completed' && baseline.statusCode !== null && baseline.statusCode >= 200 && baseline.statusCode < 300;
  const results: Array<{ name: string; statusCode: number | null; outcome: 'passed' | 'failed' | 'inconclusive'; message: string }> = [];
  if (healthy) for (const candidate of cases) {
    if (input.signal.aborted) break;
    const result = await run(candidate.request), status = result.statusCode;
    const rejected = status !== null && status >= 400 && status < 500 && ![401, 403, 404, 429].includes(status);
    results.push({ name: candidate.name, statusCode: status, outcome: rejected ? 'passed' : status !== null && (status >= 200 && status < 300 || status >= 500) ? 'failed' : 'inconclusive', message: rejected ? 'Invalid input was rejected.' : status !== null && status >= 500 ? 'Invalid input caused a server error.' : status !== null && status >= 200 && status < 300 ? 'The API accepted input inconsistent with the selected schema. Check validation and specification accuracy.' : 'No validation decision established; check authentication, routing and rate limits.' });
  }
  return { baselinePassed: healthy, baselineStatusCode: baseline.statusCode, results, generatedCases: cases.length, message: healthy ? 'Bounded GET validation checks. Findings need manual confirmation against your API specification.' : 'The baseline did not return a successful response. No negative cases were sent.' };
}
