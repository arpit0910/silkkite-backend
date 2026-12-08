import { z } from 'zod';
export declare const AiDiagnosticsSchema: z.ZodObject<{
    previousSuccess: z.ZodOptional<z.ZodObject<{
        statusCode: z.ZodNumber;
        totalMs: z.ZodNumber;
        byteCount: z.ZodNumber;
        executionMode: z.ZodEnum<["backend-runner", "browser-direct", "local-agent", "remote-runner", "cli"]>;
    }, "strip", z.ZodTypeAny, {
        statusCode: number;
        totalMs: number;
        executionMode: "browser-direct" | "backend-runner" | "local-agent" | "remote-runner" | "cli";
        byteCount: number;
    }, {
        statusCode: number;
        totalMs: number;
        executionMode: "browser-direct" | "backend-runner" | "local-agent" | "remote-runner" | "cli";
        byteCount: number;
    }>>;
    method: z.ZodString;
    executionMode: z.ZodEnum<["backend-runner", "browser-direct", "local-agent", "remote-runner", "cli"]>;
    statusCode: z.ZodNullable<z.ZodNumber>;
    errorCode: z.ZodOptional<z.ZodString>;
    errorCategory: z.ZodOptional<z.ZodString>;
    localTarget: z.ZodBoolean;
    hasAuth: z.ZodBoolean;
    verifyTls: z.ZodBoolean;
    timeoutMs: z.ZodNumber;
    totalMs: z.ZodNumber;
    failedAssertions: z.ZodNumber;
}, "strip", z.ZodTypeAny, {
    timeoutMs: number;
    verifyTls: boolean;
    method: string;
    statusCode: number | null;
    totalMs: number;
    executionMode: "browser-direct" | "backend-runner" | "local-agent" | "remote-runner" | "cli";
    failedAssertions: number;
    localTarget: boolean;
    hasAuth: boolean;
    previousSuccess?: {
        statusCode: number;
        totalMs: number;
        executionMode: "browser-direct" | "backend-runner" | "local-agent" | "remote-runner" | "cli";
        byteCount: number;
    } | undefined;
    errorCode?: string | undefined;
    errorCategory?: string | undefined;
}, {
    timeoutMs: number;
    verifyTls: boolean;
    method: string;
    statusCode: number | null;
    totalMs: number;
    executionMode: "browser-direct" | "backend-runner" | "local-agent" | "remote-runner" | "cli";
    failedAssertions: number;
    localTarget: boolean;
    hasAuth: boolean;
    previousSuccess?: {
        statusCode: number;
        totalMs: number;
        executionMode: "browser-direct" | "backend-runner" | "local-agent" | "remote-runner" | "cli";
        byteCount: number;
    } | undefined;
    errorCode?: string | undefined;
    errorCategory?: string | undefined;
}>;
export type AiDiagnostics = z.infer<typeof AiDiagnosticsSchema>;
export declare function diagnoseRequest(context?: AiDiagnostics): string;
