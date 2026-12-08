import { z } from 'zod';
export const MonitorPolicySchema = z.object({ runnerId: z.string().max(200).nullable().default(null), runnerTokenRef: z.string().regex(/^vault:\/\/team\/[A-Za-z0-9_.-]{1,100}$/).nullable().default(null), failureThreshold: z.number().int().min(1).max(10).default(2), cooldownMinutes: z.number().int().min(0).max(10080).default(60), notifyRecovery: z.boolean().default(true), maintenanceUntil: z.string().datetime().nullable().default(null) });
export type MonitorPolicy = z.infer<typeof MonitorPolicySchema>;
export function evaluateMonitorAlert(policy: MonitorPolicy, state: { failures: number; incidentOpen: boolean; lastNotifiedAt: string | null }, failed: boolean, now = Date.now()) {
  const failures = failed ? state.failures + 1 : 0;
  const maintenance = policy.maintenanceUntil !== null && Date.parse(policy.maintenanceUntil) > now;
  const cooldown = state.lastNotifiedAt !== null && now - Date.parse(state.lastNotifiedAt) < policy.cooldownMinutes * 60_000;
  const event = maintenance ? null : failed && failures >= policy.failureThreshold && (!state.incidentOpen || !cooldown) ? 'failure' : !failed && state.incidentOpen && policy.notifyRecovery ? 'recovery' : null;
  return { failures, event, maintenance, incidentOpen: !failed && !policy.notifyRecovery ? false : state.incidentOpen };
}
