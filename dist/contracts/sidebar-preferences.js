import { z } from 'zod';
const itemId = z.string().min(1).max(200);
const expansionMap = z.record(itemId, z.boolean()).refine(value => Object.keys(value).length <= 5000, 'Too many sidebar items');
const workspaces = z.record(itemId, expansionMap).refine(value => Object.keys(value).length <= 200, 'Too many workspaces');
export const SidebarPreferencesSchema = z.object({
    position: z.enum(['left', 'right']).default('left'),
    expandedByWorkspace: workspaces.default({}),
}).strict();
export const SidebarPreferencesPatchSchema = z.object({
    position: z.enum(['left', 'right']).optional(),
    expandedByWorkspace: workspaces.optional(),
}).strict();
export function mergeSidebarPreferences(current, patch) {
    const expandedByWorkspace = { ...current.expandedByWorkspace };
    for (const [workspaceId, items] of Object.entries(patch.expandedByWorkspace ?? {})) {
        expandedByWorkspace[workspaceId] = { ...expandedByWorkspace[workspaceId], ...items };
    }
    return SidebarPreferencesSchema.parse({ position: patch.position ?? current.position, expandedByWorkspace });
}
//# sourceMappingURL=sidebar-preferences.js.map