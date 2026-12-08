import { z } from 'zod';
export declare const MonitorPolicySchema: z.ZodObject<{
    runnerId: z.ZodDefault<z.ZodNullable<z.ZodString>>;
    runnerTokenRef: z.ZodDefault<z.ZodNullable<z.ZodString>>;
    failureThreshold: z.ZodDefault<z.ZodNumber>;
    cooldownMinutes: z.ZodDefault<z.ZodNumber>;
    notifyRecovery: z.ZodDefault<z.ZodBoolean>;
    maintenanceUntil: z.ZodDefault<z.ZodNullable<z.ZodString>>;
}, z.core.$strip>;
export type MonitorPolicy = z.infer<typeof MonitorPolicySchema>;
export declare function evaluateMonitorAlert(policy: MonitorPolicy, state: {
    failures: number;
    incidentOpen: boolean;
    lastNotifiedAt: string | null;
}, failed: boolean, now?: number): {
    failures: number;
    event: string | null;
    maintenance: boolean;
    incidentOpen: boolean;
};
