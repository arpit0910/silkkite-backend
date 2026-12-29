import { z } from 'zod';

const itemId = z.string().min(1).max(200);
const expansionMap = z.record(itemId, z.boolean()).refine(value => Object.keys(value).length <= 5000, 'Too many sidebar items');
const workspaces = z.record(itemId, expansionMap).refine(value => Object.keys(value).length <= 200, 'Too many workspaces');

export const SidebarPreferencesSchema = z.object({
  position: z.enum(['left', 'right']).default('left'),
  theme: z.enum(['light', 'dark', 'system']).default('system'),
  density: z.enum(['compact', 'comfortable']).default('compact'),
  responseLayout: z.enum(['split', 'stacked', 'right']).default('split'),
  expandedByWorkspace: workspaces.default({}),
}).strict();
export const SidebarPreferencesPatchSchema = z.object({
  position: z.enum(['left', 'right']).optional(),
  theme: z.enum(['light', 'dark', 'system']).optional(),
  density: z.enum(['compact', 'comfortable']).optional(),
  responseLayout: z.enum(['split', 'stacked', 'right']).optional(),
  expandedByWorkspace: workspaces.optional(),
}).strict();
export type SidebarPreferences = z.infer<typeof SidebarPreferencesSchema>;
export type SidebarPreferencesPatch = z.infer<typeof SidebarPreferencesPatchSchema>;

export function mergeSidebarPreferences(current: SidebarPreferences, patch: SidebarPreferencesPatch): SidebarPreferences {
  const expandedByWorkspace = { ...current.expandedByWorkspace };
  for (const [workspaceId, items] of Object.entries(patch.expandedByWorkspace ?? {})) {
    expandedByWorkspace[workspaceId] = { ...expandedByWorkspace[workspaceId], ...items };
  }
  return SidebarPreferencesSchema.parse({ ...current, ...patch, expandedByWorkspace });
}
