import type { LoadTestSummary } from './index.js';
export declare function allocateLoadWorkers<T extends {
    id: string;
    maxVUs: number;
}>(workers: T[], virtualUsers: number): {
    worker: T;
    virtualUsers: number;
}[];
export declare function aggregateLoadResults(results: LoadTestSummary[], durationMs: number, maxP95Ms?: number, minPassRate?: number): {
    totalRequests: number;
    passedRequests: number;
    failedRequests: number;
    passRate: number;
    latencyMs: {
        min: number;
        max: number;
        avg: number;
        p50: number;
        p95: number;
        p99: number;
    };
    avgMs: number;
    p95Ms: number;
    durationMs: number;
    rps: number;
    statusBreakdown: Record<string, number>;
    rateLimitedCount: number;
    slaPassed: boolean;
    slaFailures: string[];
};
export declare function validateWorkerResult(value: unknown, virtualUsers: number, maxRequests: number): LoadTestSummary;
