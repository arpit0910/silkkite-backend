import type { AuthConfig, RequestDefinition, SecretProvider, VariableEntry } from '../../contracts/index.js';
export declare function buildNegativeCases(request: RequestDefinition, content: string): Array<{
    name: string;
    request: RequestDefinition;
}>;
export declare function runNegativeChecks(input: {
    request: RequestDefinition;
    content: string;
    environment: VariableEntry[];
    collectionVariables: VariableEntry[];
    collectionAuth: AuthConfig;
    workspaceAuth: AuthConfig;
    signal: AbortSignal;
    allowUrlHost: (url: URL) => Promise<void> | void;
    secretRuntime?: () => {
        provider: SecretProvider;
        checkTarget: (url: URL) => void;
    };
}): Promise<{
    baselinePassed: boolean;
    baselineStatusCode: number | null;
    results: {
        name: string;
        statusCode: number | null;
        outcome: "passed" | "failed" | "inconclusive";
        message: string;
    }[];
    generatedCases: number;
    message: string;
}>;
