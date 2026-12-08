import { z } from 'zod';
export declare const AiDiagnosticsSchema: z.ZodObject<{
    previousSuccess: z.ZodOptional<z.ZodObject<{
        statusCode: z.ZodNumber;
        totalMs: z.ZodNumber;
        byteCount: z.ZodNumber;
        executionMode: z.ZodEnum<{
            "browser-direct": "browser-direct";
            "backend-runner": "backend-runner";
            "local-agent": "local-agent";
            "remote-runner": "remote-runner";
            cli: "cli";
        }>;
    }, z.core.$strip>>;
    method: z.ZodString;
    executionMode: z.ZodEnum<{
        "browser-direct": "browser-direct";
        "backend-runner": "backend-runner";
        "local-agent": "local-agent";
        "remote-runner": "remote-runner";
        cli: "cli";
    }>;
    statusCode: z.ZodNullable<z.ZodNumber>;
    errorCode: z.ZodOptional<z.ZodString>;
    errorCategory: z.ZodOptional<z.ZodString>;
    localTarget: z.ZodBoolean;
    hasAuth: z.ZodBoolean;
    verifyTls: z.ZodBoolean;
    timeoutMs: z.ZodNumber;
    totalMs: z.ZodNumber;
    failedAssertions: z.ZodNumber;
}, z.core.$strip>;
export type AiDiagnostics = z.infer<typeof AiDiagnosticsSchema>;
export declare function diagnoseRequest(context?: AiDiagnostics): string;
