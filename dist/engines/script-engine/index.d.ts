import type { RunResult } from '../../contracts/index.js';
type AssertionResult = RunResult['assertions'][number];
type ConsoleEntry = RunResult['consoleOutput'][number];
export interface ScriptExecutionInput {
    phase: 'preRequest' | 'postResponse';
    code: string;
    approved: boolean;
    requestContext: {
        name?: string;
        url: string;
        method: string;
        headers: Array<{
            key: string;
            value: string;
        }>;
    };
    responseContext?: {
        code: number;
        status: string;
        responseTime?: number;
        headers: Array<{
            name: string;
            value: string;
        }>;
        cookies?: Array<{
            name: string;
            value: string;
        }>;
        bodyText: string | null;
    };
    variables: Record<string, string>;
    sendRequest?: (req: {
        url: string;
        method?: string;
        headers?: Record<string, string>;
        body?: string;
    }) => Promise<{
        code: number;
        status: string;
        headers: Array<{
            key: string;
            value: string;
        }>;
        bodyText: string;
    }>;
    timeoutMs?: number;
    memoryLimitBytes?: number;
}
export interface ScriptExecutionOutput {
    assertions: AssertionResult[];
    consoleOutput: ConsoleEntry[];
    updatedVariables: Record<string, string>;
    collectionUpdates?: Record<string, string>;
    globalUpdates?: Record<string, string>;
    environmentUnsets?: string[];
    collectionUnsets?: string[];
    globalUnsets?: string[];
    nextRequest?: string | null;
    headerMutations?: Array<{
        action: 'add' | 'upsert' | 'remove';
        key: string;
        value?: string;
    }>;
    visualizer?: {
        template: string;
        data?: unknown;
    };
    error: string | null;
}
/**
 * Executes a user or imported script inside an isolated QuickJS WebAssembly runtime
 * with CPU timeout, stack limit, memory limit, and no host/filesystem/network access.
 */
export declare function executeSandboxedScript(input: ScriptExecutionInput): Promise<ScriptExecutionOutput>;
export declare function attachScriptResults(result: RunResult, assertions: AssertionResult[], consoleOutput: ConsoleEntry[], visualizer?: {
    template: string;
    data?: unknown;
}): RunResult;
export {};
