import { z } from 'zod';
export declare const DesignRulesSchema: z.ZodObject<{
    summarySeverity: z.ZodDefault<z.ZodEnum<["off", "warning", "error"]>>;
    operationIdSeverity: z.ZodDefault<z.ZodEnum<["off", "warning", "error"]>>;
    requireAuthentication: z.ZodDefault<z.ZodBoolean>;
    requireTags: z.ZodDefault<z.ZodBoolean>;
    requireHttps: z.ZodDefault<z.ZodBoolean>;
    requiredResponses: z.ZodDefault<z.ZodArray<z.ZodString, "many">>;
}, "strip", z.ZodTypeAny, {
    summarySeverity: "error" | "off" | "warning";
    operationIdSeverity: "error" | "off" | "warning";
    requireAuthentication: boolean;
    requireTags: boolean;
    requireHttps: boolean;
    requiredResponses: string[];
}, {
    summarySeverity?: "error" | "off" | "warning" | undefined;
    operationIdSeverity?: "error" | "off" | "warning" | undefined;
    requireAuthentication?: boolean | undefined;
    requireTags?: boolean | undefined;
    requireHttps?: boolean | undefined;
    requiredResponses?: string[] | undefined;
}>;
export type DesignRules = z.infer<typeof DesignRulesSchema>;
