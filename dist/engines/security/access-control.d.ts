import { z } from 'zod';
import type { RequestDefinition } from '../../contracts/index.js';
import { type HttpExecuteOptions } from '../request-engine/index.js';
import type { ScopedVariableMap } from '../variable-engine/index.js';
export declare const AccessControlInputSchema: z.ZodObject<{
    requestId: z.ZodString;
    environmentId: z.ZodOptional<z.ZodString>;
    authorized: z.ZodLiteral<true>;
    identities: z.ZodArray<z.ZodObject<{
        name: z.ZodString;
        token: z.ZodDefault<z.ZodString>;
        tokenVariable: z.ZodOptional<z.ZodString>;
        expected: z.ZodEnum<{
            allow: "allow";
            deny: "deny";
        }>;
        pathVariables: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodString>>;
        expectedJson: z.ZodOptional<z.ZodObject<{
            path: z.ZodString;
            equals: z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>;
        }, z.core.$strip>>;
    }, z.core.$strip>>;
}, z.core.$strip>;
export declare function resolveAccessIdentities(identities: z.infer<typeof AccessControlInputSchema>['identities'], scopes: ScopedVariableMap): {
    name: string;
    token: string;
    expected: "allow" | "deny";
    tokenVariable?: string | undefined;
    pathVariables?: Record<string, string> | undefined;
    expectedJson?: {
        path: string;
        equals: string | number | boolean | null;
    } | undefined;
}[];
export interface AccessControlReport {
    requestId: string;
    testedAt: string;
    results: Array<{
        identity: string;
        expected: 'allow' | 'deny';
        statusCode: number | null;
        outcome: 'passed' | 'failed' | 'inconclusive';
        message: string;
    }>;
}
/** Bearer-only GET checks. Do not inherit credentials or return response bodies. */
export declare function runAccessControlChecks(params: {
    request: RequestDefinition;
    identities: z.infer<typeof AccessControlInputSchema>['identities'];
    scopes: ScopedVariableMap;
    signal: AbortSignal;
    allowUrlHost: NonNullable<HttpExecuteOptions['allowUrlHost']>;
}): Promise<AccessControlReport>;
