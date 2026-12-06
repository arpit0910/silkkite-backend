import { z } from 'zod';
import type { Collection } from '../../contracts/index.js';

export const ImportSetupSchema = z.array(z.object({
  key: z.string().trim().min(1).max(200),
  value: z.string().max(65_536),
  isSecret: z.boolean().default(false),
})).max(200).superRefine((values, ctx) => {
  if (new Set(values.map((v) => v.key)).size !== values.length) ctx.addIssue({ code: 'custom', message: 'Setup variable names must be unique' });
});

export function applyImportSetup(variables: Collection['variables'], setup: z.infer<typeof ImportSetupSchema>, allowedKeys = variables.map((v) => v.key)): Collection['variables'] {
  const known = new Set(allowedKeys);
  for (const variable of setup) if (!known.has(variable.key)) throw new Error(`Variable "${variable.key}" is not referenced by this import`);
  const updates = new Map(setup.map((v) => [v.key, v]));
  const scopeKeys = new Set(variables.map((v) => v.key));
  const missing = setup.filter((v) => !scopeKeys.has(v.key)).map((v) => ({ id: `setup-${v.key}`, key: v.key, value: '', enabled: true, isSecret: false }));
  return [...variables, ...missing].map((variable) => {
    const update = updates.get(variable.key);
    if (!update) return variable;
    // A newly supplied value replaces an imported reference, rather than leaving a stale secretRef.
    const result: Collection['variables'][number] = { ...variable, value: update.value, isSecret: update.isSecret, enabled: true };
    delete result.secretRef;
    return result;
  });
}
