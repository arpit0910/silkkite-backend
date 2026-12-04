import type { ExecutionContext, ExecutionError, ProtocolAdapter, RunResult } from '../../contracts/index.js';
import { type ScopedVariableMap } from '../variable-engine/index.js';
import { CookieJar } from './cookie-jar.js';
export { CookieJar };
export interface ClientCertificateConfig {
    hostPattern: string;
    certPem?: string;
    keyPem?: string;
    caPem?: string;
    pfxBase64?: string;
    passphrase?: string;
    enabled?: boolean;
}
export interface HttpExecuteOptions {
    scopes?: ScopedVariableMap;
    cookieJar?: CookieJar;
    folderAuths?: ExecutionContext['request']['auth'][];
    collectionAuth?: ExecutionContext['request']['auth'];
    workspaceAuth?: ExecutionContext['request']['auth'];
    allowUrlHost?: (url: URL) => Promise<void> | void;
    clientCertificates?: ClientCertificateConfig[];
}
export declare function classifyTransportError(err: unknown, secretValues: Iterable<string>): ExecutionError;
export declare class HttpProtocolAdapter implements ProtocolAdapter {
    private readonly defaultOptions;
    readonly protocols: readonly ["http", "graphql"];
    constructor(defaultOptions?: HttpExecuteOptions);
    execute(context: ExecutionContext, options?: HttpExecuteOptions): Promise<RunResult>;
}
export declare function prepareAndExecuteHttpRequest(params: {
    runId: string;
    request: ExecutionContext['request'];
    scopes?: ScopedVariableMap;
    folderAuths?: ExecutionContext['request']['auth'][];
    collectionAuth?: ExecutionContext['request']['auth'];
    workspaceAuth?: ExecutionContext['request']['auth'];
    executionMode: ExecutionContext['executionMode'];
    secretProvider?: ExecutionContext['secretProvider'];
    cookieJar?: CookieJar;
    signal?: AbortSignal;
    allowUrlHost?: (url: URL) => Promise<void> | void;
    clientCertificates?: ClientCertificateConfig[];
    onEvent?: ExecutionContext['onEvent'];
    onScriptVariables?: (mutations: {
        collectionUpdates: Record<string, string>;
        collectionUnsets: string[];
        environmentUpdates: Record<string, string>;
        environmentUnsets: string[];
    }) => void | Promise<void>;
    onNextRequest?: (target: string | null) => void;
}): Promise<RunResult>;
