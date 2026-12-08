import { z } from 'zod';
import { RunResultSchema } from '../contracts/index.js';
import type { CollectionRunSummary } from '../engines/collection-runner/index.js';
import { validateExecutionTarget } from '../engines/request-engine/egress.js';
import type { SqliteStorage } from '../storage/sqlite-storage.js';
import { resolveManagedSecret } from './managed-vault.js';
import type { MonitorPolicy } from './monitor-policy.js';
const SummarySchema = z.object({ runId: z.string().max(200), status: z.enum(['completed', 'failed', 'cancelled']), totalIterations: z.literal(1), totalRequests: z.number().int().min(0).max(1000), passedRequests: z.number().int().nonnegative(), failedRequests: z.number().int().nonnegative(), totalAssertions: z.number().int().nonnegative(), passedAssertions: z.number().int().nonnegative(), failedAssertions: z.number().int().nonnegative(), startedAt: z.string().datetime(), finishedAt: z.string().datetime(), items: z.array(z.object({ iteration: z.literal(1), requestId: z.string(), requestName: z.string(), method: z.string(), result: RunResultSchema })).max(1000) });
export async function runRemoteMonitor(store: SqliteStorage, workspaceId: string, collectionId: string, requestIds: string[], policy: MonitorPolicy, signal: AbortSignal): Promise<CollectionRunSummary> {
  const runner = store.listRunnerNodes(workspaceId).find(item => item.id === policy.runnerId);
  if (!runner || runner.status !== 'online' || !(Date.now() - Date.parse(runner.lastHeartbeatAt) < 120000)) throw new Error('Runner unavailable');
  const endpoint = new URL(runner.endpointUrl), origins = (process.env.REMOTE_RUNNER_ALLOWED_ORIGINS || '').split(',').map(value => value.trim());
  if (!['http:', 'https:'].includes(endpoint.protocol) || endpoint.username || endpoint.password || endpoint.search || endpoint.hash || !origins.includes(endpoint.origin)) throw new Error('Runner origin is not trusted');
  await validateExecutionTarget(endpoint);
  let token = process.env.REMOTE_RUNNER_SERVICE_TOKEN || '';
  if (policy.runnerTokenRef) { const secret = resolveManagedSecret(store, workspaceId, '', policy.runnerTokenRef); if (!secret.origins.includes(endpoint.origin)) throw new Error('Runner secret origin is not allowed'); token = secret.value; }
  if (!token) throw new Error('Configure a runner service token');
  const response = await fetch(`${runner.endpointUrl.replace(/\/+$/, '')}/api/v1/collections/${encodeURIComponent(collectionId)}/run`, { method: 'POST', redirect: 'error', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, signal: AbortSignal.any([signal, AbortSignal.timeout(110000)]), body: JSON.stringify({ requestIds, summaryOnly: true, stopOnError: false }) });
  if (!response.ok || !response.body) throw new Error('Remote check failed');
  const reader = response.body.getReader(), chunks: Uint8Array[] = []; let size = 0;
  try { while (true) { const chunk = await reader.read(); if (chunk.done) break; size += chunk.value.byteLength; if (size > 8 * 1024 * 1024) throw new Error('Remote summary is too large'); chunks.push(chunk.value); } } finally { await reader.cancel().catch(() => {}); }
  const summary = SummarySchema.parse(JSON.parse(Buffer.concat(chunks).toString('utf8')));
  const expected = new Set(requestIds);
  if (summary.items.length !== summary.totalRequests || summary.items.length === 0 || summary.items.length > Math.max(1, expected.size * 3) || summary.passedRequests + summary.failedRequests !== summary.totalRequests || summary.items.some(item => !expected.has(item.requestId))) throw new Error('Remote runner returned incomplete or unexpected checks');
  const assertions = summary.items.flatMap(item => item.result.assertions);
  if (summary.totalAssertions !== assertions.length || summary.failedAssertions !== assertions.filter(assertion => !assertion.passed).length || summary.totalAssertions !== summary.passedAssertions + summary.failedAssertions) throw new Error('Remote assertion counts are inconsistent');
  return summary;
}
