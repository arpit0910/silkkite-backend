import { z } from 'zod';
export declare const SidebarPreferencesSchema: z.ZodObject<{
    position: z.ZodDefault<z.ZodEnum<{
        left: "left";
        right: "right";
    }>>;
    theme: z.ZodDefault<z.ZodEnum<{
        light: "light";
        dark: "dark";
        system: "system";
    }>>;
    density: z.ZodDefault<z.ZodEnum<{
        compact: "compact";
        comfortable: "comfortable";
    }>>;
    responseLayout: z.ZodDefault<z.ZodEnum<{
        split: "split";
        right: "right";
        stacked: "stacked";
    }>>;
    expandedByWorkspace: z.ZodDefault<z.ZodRecord<z.ZodString, z.ZodRecord<z.ZodString, z.ZodBoolean>>>;
}, z.core.$strict>;
export declare const SidebarPreferencesPatchSchema: z.ZodObject<{
    position: z.ZodOptional<z.ZodEnum<{
        left: "left";
        right: "right";
    }>>;
    theme: z.ZodOptional<z.ZodEnum<{
        light: "light";
        dark: "dark";
        system: "system";
    }>>;
    density: z.ZodOptional<z.ZodEnum<{
        compact: "compact";
        comfortable: "comfortable";
    }>>;
    responseLayout: z.ZodOptional<z.ZodEnum<{
        split: "split";
        right: "right";
        stacked: "stacked";
    }>>;
    expandedByWorkspace: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodRecord<z.ZodString, z.ZodBoolean>>>;
}, z.core.$strict>;
export type SidebarPreferences = z.infer<typeof SidebarPreferencesSchema>;
export type SidebarPreferencesPatch = z.infer<typeof SidebarPreferencesPatchSchema>;
export declare function mergeSidebarPreferences(current: SidebarPreferences, patch: SidebarPreferencesPatch): SidebarPreferences;
