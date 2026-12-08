import { z } from 'zod';
import type { Collection } from '../../contracts/index.js';
export declare const ImportSetupSchema: z.ZodArray<z.ZodObject<{
    key: z.ZodString;
    value: z.ZodString;
    isSecret: z.ZodDefault<z.ZodBoolean>;
}, z.core.$strip>>;
export declare function applyImportSetup(variables: Collection['variables'], setup: z.infer<typeof ImportSetupSchema>, allowedKeys?: string[]): Collection['variables'];
