import { z } from 'zod';
import type { RequestDefinition } from '../../contracts/index.js';
import { type HttpExecuteOptions } from '../request-engine/index.js';
import type { ScopedVariableMap } from '../variable-engine/index.js';
export declare const AccessControlInputSchema: z.ZodObject<{
    requestId: z.ZodString;
    environmentId: z.ZodOptional<z.ZodString>;
    authorized: z.ZodLiteral<true>;
    identities: z.ZodEffects<z.ZodArray<z.ZodObject<{
        name: z.ZodString;
        token: z.ZodDefault<z.ZodString>;
        tokenVariable: z.ZodOptional<z.ZodString>;
        expected: z.ZodEnum<["allow", "deny"]>;
        pathVariables: z.ZodOptional<z.ZodEffects<z.ZodRecord<z.ZodString, z.ZodString>, Record<string, string>, Record<string, string>>>;
        expectedJson: z.ZodOptional<z.ZodObject<{
            path: z.ZodEffects<z.ZodString, string, string>;
            equals: z.ZodUnion<[z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>;
        }, "strip", z.ZodTypeAny, {
            path: string;
            equals: string | number | boolean | null;
        }, {
            path: string;
            equals: string | number | boolean | null;
        }>>;
    }, "strip", z.ZodTypeAny, {
        expected: "allow" | "deny";
        token: string;
        name: string;
        tokenVariable?: string | undefined;
        pathVariables?: Record<string, string> | undefined;
        expectedJson?: {
            path: string;
            equals: string | number | boolean | null;
        } | undefined;
    }, {
        expected: "allow" | "deny";
        name: string;
        token?: string | undefined;
        tokenVariable?: string | undefined;
        pathVariables?: Record<string, string> | undefined;
        expectedJson?: {
            path: string;
            equals: string | number | boolean | null;
        } | undefined;
    }>, "many">, {
        expected: "allow" | "deny";
        token: string;
        name: string;
        tokenVariable?: string | undefined;
        pathVariables?: Record<string, string> | undefined;
        expectedJson?: {
            path: string;
            equals: string | number | boolean | null;
        } | undefined;
    }[], {
        expected: "allow" | "deny";
        name: string;
        token?: string | undefined;
        tokenVariable?: string | undefined;
        pathVariables?: Record<string, string> | undefined;
        expectedJson?: {
            path: string;
            equals: string | number | boolean | null;
        } | undefined;
    }[]>;
}, "strip", z.ZodTypeAny, {
    requestId: string;
    authorized: true;
    identities: {
        expected: "allow" | "deny";
        token: string;
        name: string;
        tokenVariable?: string | undefined;
        pathVariables?: Record<string, string> | undefined;
        expectedJson?: {
            path: string;
            equals: string | number | boolean | null;
        } | undefined;
    }[];
    environmentId?: string | undefined;
}, {
    requestId: string;
    authorized: true;
    identities: {
        expected: "allow" | "deny";
        name: string;
        token?: string | undefined;
        tokenVariable?: string | undefined;
        pathVariables?: Record<string, string> | undefined;
        expectedJson?: {
            path: string;
            equals: string | number | boolean | null;
        } | undefined;
    }[];
    environmentId?: string | undefined;
}>;
export declare function resolveAccessIdentities(identities: z.infer<typeof AccessControlInputSchema>['identities'], scopes: ScopedVariableMap): {
    expected: "allow" | "deny";
    token: string;
    name: string;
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
