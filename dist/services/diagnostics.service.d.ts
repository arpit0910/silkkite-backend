export declare class DiagnosticsService {
    readonly startedAt: string;
    requests: number;
    serverErrors: number;
    totalMs: number;
    maxMs: number;
    private recent;
    record(status: number, milliseconds: number, requestId?: string, route?: string): void;
    snapshot(): {
        startedAt: string;
        requests: number;
        serverErrors: number;
        avgMs: number;
        maxMs: number;
        memoryBytes: number;
        uptimeSeconds: number;
        releaseId: string;
        recentRequests: {
            requestId: string;
            route: string;
            status: number;
            milliseconds: number;
            at: string;
        }[];
    };
}
