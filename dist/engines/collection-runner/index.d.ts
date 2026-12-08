import type { AuthConfig, RequestDefinition, RunResult, SecretProvider } from '../../contracts/index.js';
import type { ScopedVariableMap } from '../variable-engine/index.js';
export declare const MAX_RUNNER_ITERATIONS = 100;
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
export declare function parseIterationData(format: 'json' | 'csv', content: string): Array<Record<string, string>>;
export declare function runCollection(params: {
    runId: string;
    requests: RequestDefinition[];
    secretRuntime?: () => {
        provider: SecretProvider;
        checkTarget: (url: URL) => void;
    };
    setupRequest?: RequestDefinition;
    cleanupRequest?: RequestDefinition;
    scopes?: Omit<ScopedVariableMap, 'iterationData'>;
    workspaceAuth?: AuthConfig;
    collectionAuth?: AuthConfig;
    iterations?: Array<Record<string, string>>;
    stopOnError?: boolean;
    signal?: AbortSignal;
    allowUrlHost?: (url: URL) => Promise<void> | void;
}): Promise<CollectionRunSummary>;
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
    latencyMs: {
        min: number;
        avg: number;
        p50: number;
        p95: number;
        p99: number;
        max: number;
    };
    slaPassed: boolean;
    slaFailures: string[];
}
export declare function runLoadTest(params: {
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
}): Promise<LoadTestSummary>;
