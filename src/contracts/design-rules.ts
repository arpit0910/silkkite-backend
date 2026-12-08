import { z } from 'zod';
export const DesignRulesSchema = z.object({
  summarySeverity: z.enum(['off', 'warning', 'error']).default('warning'),
  operationIdSeverity: z.enum(['off', 'warning', 'error']).default('warning'),
  requireAuthentication: z.boolean().default(false),
  requireTags: z.boolean().default(false),
  requireHttps: z.boolean().default(false),
  requiredResponses: z.array(z.string().regex(/^[1-5][0-9X]{2}$/)).max(10).default([]),
});
export type DesignRules = z.infer<typeof DesignRulesSchema>;
