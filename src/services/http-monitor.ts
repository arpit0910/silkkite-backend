import { isDeepStrictEqual } from 'node:util';
import { parseComparableJson } from './json-comparison.js';
import { z } from 'zod';
import { RequestDefinitionSchema } from '../contracts/index.js';
import { prepareAndExecuteHttpRequest } from '../engines/request-engine/index.js';
import { validateExecutionTarget } from '../engines/request-engine/egress.js';
import type { CollectionRunSummary } from '../engines/collection-runner/index.js';

export const HttpMonitorSchema = z.object({
  kind: z.enum(['website', 'api']),
  url: z.string().url().max(4096).refine(value => { const u = new URL(value); return ['https:', 'http:'].includes(u.protocol) && !u.username && !u.password; }, 'Use an HTTP(S) URL without embedded credentials.'),
  method: z.enum(['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE']).default('GET'),
  headers: z.array(z.object({ key: z.string().regex(/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/).max(200), value: z.string().max(8192).refine(value => !/[\r\n]/.test(value)) })).max(30).default([]),
  body: z.string().max(100_000).default(''),
  bearerToken: z.string().max(8192).refine(value => !/[\r\n]/.test(value)).default(''),
  expectedStatus: z.number().int().min(100).max(599).default(200),
  maxResponseMs: z.number().int().min(100).max(60_000).default(10_000),
  keyword: z.string().max(1000).default(''),
  jsonPointer: z.string().max(500).refine(value => !value || value.startsWith('/'), 'Use a JSON Pointer such as /status.').default(''),
  expectedJson: z.string().max(10_000).default(''),
  expectedHeader: z.string().max(200).default(''),
  expectedHeaderValue: z.string().max(1000).default(''),
  acknowledgeSideEffects: z.boolean().default(false),
}).superRefine((value, ctx) => {
  if (value.kind === 'website' && value.method !== 'GET' && value.method !== 'HEAD') ctx.addIssue({ code: 'custom', path: ['method'], message: 'Website checks use GET or HEAD.' });
  if (!['GET', 'HEAD'].includes(value.method) && !value.acknowledgeSideEffects) ctx.addIssue({ code: 'custom', path: ['acknowledgeSideEffects'], message: 'Acknowledge that scheduled requests may run more than once.' });
  if (value.jsonPointer) { try { JSON.parse(value.expectedJson); } catch { ctx.addIssue({ code: 'custom', path: ['expectedJson'], message: 'Enter a valid JSON value to compare.' }); } }
});
export type HttpMonitor = z.infer<typeof HttpMonitorSchema>;

export function evaluateHttpMonitor(config: HttpMonitor, result: { statusCode: number | null; totalMs: number; bodyText: string; headers: Array<{ name: string; value: string }>; truncated: boolean; error?: { category: string } | null }) {
  const failures: string[] = [];
  if (result.error) failures.push(`Request failed (${['timeout', 'dns', 'tls', 'policy_blocked', 'cancelled'].includes(result.error.category) ? result.error.category : 'transport'}).`);
  if (result.statusCode !== config.expectedStatus) failures.push(`Expected HTTP ${config.expectedStatus}; received ${result.statusCode ?? 'no response'}.`);
  if (result.totalMs > config.maxResponseMs) failures.push('Response exceeded the configured time limit.');
  if (result.truncated && (config.keyword || config.jsonPointer)) failures.push('Response exceeded the 2 MB inspection limit.');
  if (config.keyword && !result.bodyText.includes(config.keyword)) failures.push('Expected text was not found.');
  if (config.expectedHeader && !result.headers.some(h => h.name.toLowerCase() === config.expectedHeader.toLowerCase() && h.value === config.expectedHeaderValue)) failures.push('Expected response header did not match.');
  if (config.jsonPointer) {
    try {
      let value: unknown = parseComparableJson(result.bodyText);
      for (const segment of config.jsonPointer.slice(1).split('/').map(part => part.replace(/~1/g, '/').replace(/~0/g, '~'))) {
        value = value !== null && typeof value === 'object' && (Array.isArray(value) || Object.getPrototypeOf(value) === Object.prototype) && Object.hasOwn(value, segment) ? (value as Record<string, unknown>)[segment] : undefined;
      }
      if (!isDeepStrictEqual(value, parseComparableJson(config.expectedJson))) failures.push('JSON value did not match.');
    } catch { failures.push('Response is not valid JSON.'); }
  }
  return failures;
}

export async function runHttpMonitor(id: string, workspaceId: string, config: HttpMonitor, signal: AbortSignal): Promise<{ summary: CollectionRunSummary; reason: string; statusCode: number | null }> {
  const startedAt = new Date().toISOString();
  const request = RequestDefinitionSchema.parse({ id, workspaceId, collectionId: id, name: 'Scheduled endpoint check', method: config.method, urlTemplate: config.url,
    headers: config.headers.map((h, i) => ({ id: String(i), key: h.key, value: h.value, enabled: true })),
    auth: config.bearerToken ? { type: 'bearer', token: config.bearerToken, prefix: 'Bearer' } : { type: 'none' },
    body: config.body && !['GET', 'HEAD'].includes(config.method) ? { mode: 'raw', raw: config.body, language: 'json' } : { mode: 'none' },
    settings: { timeoutMs: config.maxResponseMs, maxResponseBytes: 2_097_152, verifyTls: true, followRedirects: true, maxRedirects: 5, sendCookies: false, storeCookies: false },
  });
  const result = await prepareAndExecuteHttpRequest({ runId: id, request, executionMode: 'backend-runner', signal, allowUrlHost: validateExecutionTarget });
  const failures = evaluateHttpMonitor(config, { ...result, bodyText: result.bodyText ?? '', totalMs: result.timings.totalMs });
  const passed = failures.length === 0;
  return { reason: passed ? 'All checks passed.' : failures.join(' '), statusCode: result.statusCode,
    summary: { runId: id, status: passed ? 'completed' : 'failed', totalIterations: 1, totalRequests: 1, passedRequests: passed ? 1 : 0, failedRequests: passed ? 0 : 1, totalAssertions: 1, passedAssertions: passed ? 1 : 0, failedAssertions: passed ? 0 : 1, items: [], startedAt, finishedAt: new Date().toISOString() } };
}
