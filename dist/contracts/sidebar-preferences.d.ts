import { z } from 'zod';
export declare const SidebarPreferencesSchema: z.ZodObject<{
    position: z.ZodDefault<z.ZodEnum<{
        left: "left";
        right: "right";
    }>>;
    expandedByWorkspace: z.ZodDefault<z.ZodRecord<z.ZodString, z.ZodRecord<z.ZodString, z.ZodBoolean>>>;
}, z.core.$strict>;
export declare const SidebarPreferencesPatchSchema: z.ZodObject<{
    position: z.ZodOptional<z.ZodEnum<{
        left: "left";
        right: "right";
    }>>;
    expandedByWorkspace: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodRecord<z.ZodString, z.ZodBoolean>>>;
}, z.core.$strict>;
export type SidebarPreferences = z.infer<typeof SidebarPreferencesSchema>;
export type SidebarPreferencesPatch = z.infer<typeof SidebarPreferencesPatchSchema>;
export declare function mergeSidebarPreferences(current: SidebarPreferences, patch: SidebarPreferencesPatch): SidebarPreferences;
