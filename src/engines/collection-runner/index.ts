import type { AuthConfig, RequestDefinition, RunResult, SecretProvider } from '../../contracts/index.js';
import { CookieJar, prepareAndExecuteHttpRequest } from '../request-engine/index.js';
import type { ScopedVariableMap } from '../variable-engine/index.js';

export const MAX_RUNNER_ITERATIONS = 100;

export interface CollectionRunItem {
  iteration: number;
  requestId: string;
  requestName: string;
  method: string;
  result: RunResult;
}

export interface CollectionRunSummary {
  runId: string;
  status: 'completed' | 'failed' | 'cancelled';
  totalIterations: number;
  totalRequests: number;
  passedRequests: number;
  failedRequests: number;
  totalAssertions: number;
  passedAssertions: number;
  failedAssertions: number;
  items: CollectionRunItem[];
  startedAt: string;
  finishedAt: string;
}

export function parseIterationData(
  format: 'json' | 'csv',
  content: string,
): Array<Record<string, string>> {
  const trimmed = content.trim();
  if (!trimmed) return [{}];

  if (format === 'json') {
    const parsed = JSON.parse(trimmed) as unknown;
    if (!Array.isArray(parsed)) {
      throw new Error('JSON iteration data must be an array of objects');
    }
    if (parsed.length > MAX_RUNNER_ITERATIONS) {
      throw new Error(`Iteration data exceeds maximum of ${MAX_RUNNER_ITERATIONS} rows`);
    }
    if (parsed.length === 0) return [{}];
    return parsed.map((row, idx) => {
      if (!row || typeof row !== 'object' || Array.isArray(row)) {
        throw new Error(`Iteration row ${idx + 1} must be an object`);
      }
      const out: Record<string, string> = {};
      for (const [k, v] of Object.entries(row)) {
        out[k] = v === null || v === undefined ? '' : String(v);
      }
      return out;
    });
  }

  const lines = trimmed.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) {
    throw new Error('CSV iteration data must include a header row and at least one data row');
  }
  const headers = splitCsvLine(lines[0]!);
  if (headers.length === 0 || headers.some((h) => !h)) {
    throw new Error('CSV header row contains empty column names');
  }
  const dataLines = lines.slice(1);
  if (dataLines.length > MAX_RUNNER_ITERATIONS) {
    throw new Error(`CSV iteration data exceeds maximum of ${MAX_RUNNER_ITERATIONS} rows`);
  }
  return dataLines.map((line) => {
    const cells = splitCsvLine(line);
    const record: Record<string, string> = {};
    headers.forEach((h, i) => {
      record[h] = cells[i] ?? '';
    });
    return record;
  });
}

function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i]!;
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      out.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  out.push(current.trim());
  return out;
}

export async function runCollection(params: {
  runId: string;
  requests: RequestDefinition[];
  secretRuntime?: () => { provider: SecretProvider; checkTarget: (url: URL) => void };
  setupRequest?: RequestDefinition;
  cleanupRequest?: RequestDefinition;
  scopes?: Omit<ScopedVariableMap, 'iterationData'>;
  workspaceAuth?: AuthConfig;
  collectionAuth?: AuthConfig;
  iterations?: Array<Record<string, string>>;
  stopOnError?: boolean;
  signal?: AbortSignal;
  allowUrlHost?: (url: URL) => Promise<void> | void;
}): Promise<CollectionRunSummary> {
  const startedAt = new Date().toISOString();
  const iterations = params.iterations && params.iterations.length > 0 ? params.iterations : [{}];
  if (iterations.length > MAX_RUNNER_ITERATIONS) {
    throw new Error(`Iteration count exceeds maximum of ${MAX_RUNNER_ITERATIONS}`);
  }

  const items: CollectionRunItem[] = [];
  let status: 'completed' | 'failed' | 'cancelled' = 'completed';

  outer: for (let iterIdx = 0; iterIdx < iterations.length; iterIdx += 1) {
    const iterationData = iterations[iterIdx]!;
    // Fresh cookie jar per iteration for run isolation
    const cookieJar = new CookieJar();

    const scopes = { ...params.scopes, collection: (params.scopes?.collection ?? []).map((v) => ({ ...v })), environment: (params.scopes?.environment ?? []).map((v) => ({ ...v })) };
    const applyVariables = (scope: 'collection' | 'environment', updates: Record<string, string>, unsets: string[]) => {
      scopes[scope] = scopes[scope].filter((variable) => !unsets.includes(variable.key));
      for (const [key, value] of Object.entries(updates)) {
        const existing = scopes[scope].find((variable) => variable.key === key);
        if (existing) { existing.value = value; existing.enabled = true; delete existing.secretRef; }
        else scopes[scope].push({ id: `run-${key}`, key, value, enabled: true, isSecret: /token|secret|password|api.?key/i.test(key) });
      }
    };
    const execute = async (req: RequestDefinition, phase: 'setup' | 'test' | 'cleanup', step: number, onNextRequest?: (target: string | null) => void) => {
      const vault = params.secretRuntime?.();
      const result = await prepareAndExecuteHttpRequest({
        runId: `${params.runId}-i${iterIdx + 1}-${phase}-${step}`,
        request: req, scopes: { ...scopes, iterationData },
        workspaceAuth: params.workspaceAuth, collectionAuth: params.collectionAuth,
        executionMode: 'backend-runner', cookieJar, signal: params.signal, secretProvider: vault?.provider, allowUrlHost: async url => { vault?.checkTarget(url); await params.allowUrlHost?.(url); },
        onNextRequest,
        onScriptVariables: (updates) => {
          applyVariables('collection', updates.collectionUpdates, updates.collectionUnsets);
          applyVariables('environment', updates.environmentUpdates, updates.environmentUnsets);
        },
      });
      if (phase !== 'test' && result.assertions.length === 0) {
        const passed = result.status === 'completed' && result.statusCode !== null && result.statusCode < 400;
        result.assertions.push({ id: 'lifecycle-http-status', name: `${phase}: HTTP status below 400`, passed, durationMs: 0, ...(passed ? {} : { error: `${phase} did not return a successful HTTP response` }) });
      }
      items.push({ iteration: iterIdx + 1, requestId: req.id, requestName: phase === 'test' ? req.name : `[${phase}] ${req.name}`, method: req.method, result });
      const failed = result.status === 'failed' || result.assertions.some((assertion) => !assertion.passed);
      if (result.status === 'cancelled') status = 'cancelled';
      else if (failed && status !== 'cancelled') status = 'failed';
      return { result, failed };
    };
    try {
      if (params.signal?.aborted) { status = 'cancelled'; break outer; }
      if (params.setupRequest) {
        const setup = await execute(params.setupRequest, 'setup', 1);
        if (setup.result.status === 'cancelled') break outer;
        if (setup.failed) { if (params.stopOnError) break outer; continue outer; }
      }
      let reqIdx = 0;
      let steps = 0;
      const maxSteps = Math.max(params.requests.length * 3, 1);
      while (reqIdx < params.requests.length && steps < maxSteps) {
        if (params.signal?.aborted) { status = 'cancelled'; break outer; }
        let nextOverride: string | null | undefined;
        const { result, failed } = await execute(params.requests[reqIdx]!, 'test', ++steps, (target) => { nextOverride = target; });
        if (result.status === 'cancelled') break outer;
        if (failed && params.stopOnError) break outer;
        if (nextOverride === null) break;
        if (typeof nextOverride === 'string') {
          const next = params.requests.findIndex((request) => request.name === nextOverride || request.id === nextOverride);
          if (next >= 0) { reqIdx = next; continue; }
        }
        reqIdx++;
      }
    } finally {
      // Cancellation is a request to stop network traffic, including cleanup.
      if (params.cleanupRequest && !params.signal?.aborted && status !== 'cancelled') await execute(params.cleanupRequest, 'cleanup', 1);
    }
  }

  const totalAssertions = items.reduce((acc, it) => acc + it.result.assertions.length, 0);
  const passedAssertions = items.reduce(
    (acc, it) => acc + it.result.assertions.filter((a) => a.passed).length,
    0,
  );
  const failedAssertions = totalAssertions - passedAssertions;
  const passedRequests = items.filter(
    (it) => it.result.status === 'completed' && it.result.assertions.every((a) => a.passed),
  ).length;

  return {
    runId: params.runId,
    status,
    totalIterations: iterations.length,
    totalRequests: items.length,
    passedRequests,
    failedRequests: items.length - passedRequests,
    totalAssertions,
    passedAssertions,
    failedAssertions,
    items,
    startedAt,
    finishedAt: new Date().toISOString(),
  };
}

export type LoadTestProfile = 'steady' | 'burst-spam' | 'spike' | 'ramp-up';

export interface LoadTestSummary {
  latencySamplesMs?: number[];
  runId: string;
  profile: LoadTestProfile;
  virtualUsers: number;
  totalRequests: number;
  passedRequests: number;
  failedRequests: number;
  rateLimitedCount: number;
  statusBreakdown: Record<string, number>;
  durationMs: number;
  rps: number;
  latencyMs: { min: number; avg: number; p50: number; p95: number; p99: number; max: number };
  slaPassed: boolean;
  slaFailures: string[];
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Math.round(sorted[idx]!);
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0 || signal?.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export async function runLoadTest(params: {
  runId: string;
  requests: RequestDefinition[];
  scopes?: ScopedVariableMap;
  workspaceAuth?: AuthConfig;
  collectionAuth?: AuthConfig;
  virtualUsers: number;
  iterationsPerVu: number;
  profile?: LoadTestProfile;
  thinkTimeMs?: number;
  maxRequests?: number;
  maxP95Ms?: number;
  includeLatencySamples?: boolean;
  minPassRate?: number;
  signal?: AbortSignal;
  allowUrlHost?: (url: URL) => Promise<void> | void;
}): Promise<LoadTestSummary> {
  const profile: LoadTestProfile = params.profile ?? 'steady';
  const vus = Math.min(Math.max(1, params.virtualUsers), 50);
  const iters = Math.min(Math.max(1, params.iterationsPerVu), 100);
  const thinkTimeMs = profile === 'burst-spam' ? 0 : Math.min(Math.max(0, params.thinkTimeMs ?? 0), 10_000);
  const maxRequests =
    params.maxRequests !== undefined ? Math.min(Math.max(1, params.maxRequests), 5000) : undefined;
  const startMs = performance.now();
  const latencies: number[] = [];
  const statusBreakdown: Record<string, number> = {};
  let passedRequests = 0;
  let failedRequests = 0;
  let rateLimitedCount = 0;
  let dispatchedRequests = 0;

  const rampWindowMs = profile === 'ramp-up' ? Math.min(2000, vus * 40) : 0;
  const spikeBaselineVUs = Math.max(1, Math.floor(vus / 3));
  const spikeDelayMs = profile === 'spike' ? Math.min(1200, Math.max(150, iters * 40)) : 0;

  await Promise.all(
    Array.from({ length: vus }, async (_, vuIdx) => {
      if (profile === 'ramp-up' && vus > 1 && vuIdx > 0) {
        await sleep(Math.round((vuIdx / (vus - 1)) * rampWindowMs), params.signal);
      } else if (profile === 'spike' && vuIdx >= spikeBaselineVUs) {
        await sleep(spikeDelayMs, params.signal);
      }

      const cookieJar = new CookieJar();
      for (let i = 0; i < iters; i += 1) {
        if (params.signal?.aborted) break;
        for (let r = 0; r < params.requests.length; r += 1) {
          if (params.signal?.aborted) break;
          if (maxRequests !== undefined) {
            if (dispatchedRequests >= maxRequests) return;
            dispatchedRequests += 1;
          }
          const req = params.requests[r]!;
          const result = await prepareAndExecuteHttpRequest({
            runId: `${params.runId}-vu${vuIdx + 1}-i${i + 1}-r${r + 1}`,
            request: req,
            scopes: params.scopes,
            workspaceAuth: params.workspaceAuth,
            collectionAuth: params.collectionAuth,
            executionMode: 'backend-runner',
            cookieJar,
            signal: params.signal,
            allowUrlHost: params.allowUrlHost,
          });
          latencies.push(result.timings.totalMs);
          const statusKey = result.statusCode ? String(result.statusCode) : 'error';
          statusBreakdown[statusKey] = (statusBreakdown[statusKey] ?? 0) + 1;
          if (result.statusCode === 429) {
            rateLimitedCount += 1;
          }
          if (result.status === 'completed' && result.assertions.every((a) => a.passed)) {
            passedRequests += 1;
          } else {
            failedRequests += 1;
          }
        }
        if (thinkTimeMs > 0 && i + 1 < iters) {
          await sleep(thinkTimeMs, params.signal);
        }
      }
    }),
  );

  const durationMs = Math.max(1, Math.round(performance.now() - startMs));
  const totalRequests = passedRequests + failedRequests;
  const sorted = [...latencies].sort((a, b) => a - b);
  const avg = sorted.length > 0 ? Math.round(sorted.reduce((a, b) => a + b, 0) / sorted.length) : 0;
  const latencyMs = {
    min: sorted.length > 0 ? Math.round(sorted[0]!) : 0,
    avg,
    p50: percentile(sorted, 50),
    p95: percentile(sorted, 95),
    p99: percentile(sorted, 99),
    max: sorted.length > 0 ? Math.round(sorted[sorted.length - 1]!) : 0,
  };
  const passRate = totalRequests > 0 ? (passedRequests / totalRequests) * 100 : 100;
  const slaFailures: string[] = [];
  if (params.maxP95Ms !== undefined && latencyMs.p95 > params.maxP95Ms) {
    slaFailures.push(`p95 latency ${latencyMs.p95}ms exceeded SLA ${params.maxP95Ms}ms`);
  }
  if (params.minPassRate !== undefined && passRate < params.minPassRate) {
    slaFailures.push(`Pass rate ${passRate.toFixed(1)}% below SLA ${params.minPassRate}%`);
  }

  return {
    runId: params.runId,
    profile,
    virtualUsers: vus,
    totalRequests,
    passedRequests,
    failedRequests,
    rateLimitedCount,
    statusBreakdown,
    durationMs,
    rps: Number(((totalRequests / durationMs) * 1000).toFixed(2)),
    latencyMs,
    ...(params.includeLatencySamples ? { latencySamplesMs: latencies } : {}),
    slaPassed: slaFailures.length === 0,
    slaFailures,
  };
}
