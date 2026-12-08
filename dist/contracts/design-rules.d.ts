import { z } from 'zod';
export declare const DesignRulesSchema: z.ZodObject<{
    summarySeverity: z.ZodDefault<z.ZodEnum<{
        error: "error";
        off: "off";
        warning: "warning";
    }>>;
    operationIdSeverity: z.ZodDefault<z.ZodEnum<{
        error: "error";
        off: "off";
        warning: "warning";
    }>>;
    requireAuthentication: z.ZodDefault<z.ZodBoolean>;
    requireTags: z.ZodDefault<z.ZodBoolean>;
    requireHttps: z.ZodDefault<z.ZodBoolean>;
    requiredResponses: z.ZodDefault<z.ZodArray<z.ZodString>>;
}, z.core.$strip>;
export type DesignRules = z.infer<typeof DesignRulesSchema>;
