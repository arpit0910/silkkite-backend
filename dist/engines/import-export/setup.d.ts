import { z } from 'zod';
import type { Collection } from '../../contracts/index.js';
export declare const ImportSetupSchema: z.ZodEffects<z.ZodArray<z.ZodObject<{
    key: z.ZodString;
    value: z.ZodString;
    isSecret: z.ZodDefault<z.ZodBoolean>;
}, "strip", z.ZodTypeAny, {
    value: string;
    key: string;
    isSecret: boolean;
}, {
    value: string;
    key: string;
    isSecret?: boolean | undefined;
}>, "many">, {
    value: string;
    key: string;
    isSecret: boolean;
}[], {
    value: string;
    key: string;
    isSecret?: boolean | undefined;
}[]>;
export declare function applyImportSetup(variables: Collection['variables'], setup: z.infer<typeof ImportSetupSchema>, allowedKeys?: string[]): Collection['variables'];
