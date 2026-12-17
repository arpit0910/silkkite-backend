import { z } from 'zod';
import type { CollectionRunSummary } from '../engines/collection-runner/index.js';
export declare const HttpMonitorSchema: z.ZodObject<{
    kind: z.ZodEnum<{
        website: "website";
        api: "api";
    }>;
    url: z.ZodString;
    method: z.ZodDefault<z.ZodEnum<{
        GET: "GET";
        HEAD: "HEAD";
        POST: "POST";
        PUT: "PUT";
        DELETE: "DELETE";
        PATCH: "PATCH";
    }>>;
    headers: z.ZodDefault<z.ZodArray<z.ZodObject<{
        key: z.ZodString;
        value: z.ZodString;
    }, z.core.$strip>>>;
    body: z.ZodDefault<z.ZodString>;
    bearerToken: z.ZodDefault<z.ZodString>;
    expectedStatus: z.ZodDefault<z.ZodNumber>;
    maxResponseMs: z.ZodDefault<z.ZodNumber>;
    keyword: z.ZodDefault<z.ZodString>;
    jsonPointer: z.ZodDefault<z.ZodString>;
    expectedJson: z.ZodDefault<z.ZodString>;
    expectedHeader: z.ZodDefault<z.ZodString>;
    expectedHeaderValue: z.ZodDefault<z.ZodString>;
    acknowledgeSideEffects: z.ZodDefault<z.ZodBoolean>;
}, z.core.$strip>;
export type HttpMonitor = z.infer<typeof HttpMonitorSchema>;
export declare function evaluateHttpMonitor(config: HttpMonitor, result: {
    statusCode: number | null;
    totalMs: number;
    bodyText: string;
    headers: Array<{
        name: string;
        value: string;
    }>;
    truncated: boolean;
    error?: {
        category: string;
    } | null;
}): string[];
export declare function runHttpMonitor(id: string, workspaceId: string, config: HttpMonitor, signal: AbortSignal): Promise<{
    summary: CollectionRunSummary;
    reason: string;
    statusCode: number | null;
}>;
