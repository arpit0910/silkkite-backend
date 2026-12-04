import type { SecretProvider, VariableEntry, VariableScope } from '../../contracts/index.js';
export declare const DYNAMIC_VARIABLE_CATALOG: readonly [{
    readonly token: "$timestamp";
    readonly description: "Unix epoch timestamp in seconds";
}, {
    readonly token: "$isoTimestamp";
    readonly description: "ISO-8601 UTC timestamp";
}, {
    readonly token: "$guid";
    readonly description: "Random UUID v4";
}, {
    readonly token: "$uuid";
    readonly description: "Random UUID v4";
}, {
    readonly token: "$randomUUID";
    readonly description: "Random UUID v4";
}, {
    readonly token: "$randomInt";
    readonly description: "Random integer (0..1000)";
}, {
    readonly token: "$randomEmail";
    readonly description: "Synthetic email address";
}, {
    readonly token: "$randomBoolean";
    readonly description: "Random true or false";
}, {
    readonly token: "$randomHexColor";
    readonly description: "Random 6-digit hex color";
}];
export interface ScopedVariableMap {
    global?: VariableEntry[];
    collection?: VariableEntry[];
    environment?: VariableEntry[];
    iterationData?: Record<string, string>;
    localRuntime?: Record<string, string>;
}
export interface ResolvedVariable {
    key: string;
    value: string;
    scope: VariableScope;
    isSecret: boolean;
}
export declare class VariableResolutionError extends Error {
    readonly code: 'VARIABLE_CYCLE' | 'VARIABLE_UNRESOLVED' | 'SECRET_MISSING';
    readonly variableName: string;
    readonly chain: string[];
    constructor(code: 'VARIABLE_CYCLE' | 'VARIABLE_UNRESOLVED' | 'SECRET_MISSING', variableName: string, message: string, chain?: string[]);
}
export interface BuiltVariableTable {
    entries: Map<string, ResolvedVariable>;
    secretValues: Set<string>;
}
export declare function buildVariableTable(scopes: ScopedVariableMap, secretProvider?: SecretProvider): Promise<BuiltVariableTable>;
export interface ResolveTemplateOptions {
    strictUnresolved?: boolean;
}
export declare function resolveTemplate(template: string, table: BuiltVariableTable, options?: ResolveTemplateOptions): string;
export declare function redactText(input: string, secretValues: Iterable<string>): string;
export declare function redactHeaders<T extends {
    key?: string;
    name?: string;
    value: string;
}>(headers: T[], secretValues: Iterable<string>): T[];
