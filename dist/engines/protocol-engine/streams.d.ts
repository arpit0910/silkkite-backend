export interface SseEventRecord {
    id?: string;
    event: string;
    data: string;
    timestamp: string;
}
export declare function inspectSseStream(params: {
    url: string;
    headers?: Record<string, string>;
    maxEvents?: number;
    timeoutMs?: number;
    signal?: AbortSignal;
    allowUrlHost?: (url: URL) => Promise<void> | void;
}): Promise<{
    statusCode: number;
    events: SseEventRecord[];
    truncated: boolean;
}>;
export interface WsMessageRecord {
    direction: 'sent' | 'received';
    data: string;
    timestamp: string;
}
export declare function inspectWebSocket(params: {
    url: string;
    messages?: string[];
    maxMessages?: number;
    timeoutMs?: number;
    signal?: AbortSignal;
    allowUrlHost?: (url: URL) => Promise<void> | void;
}): Promise<{
    connected: boolean;
    messages: WsMessageRecord[];
    closeCode?: number;
}>;
export interface GrpcServiceDefinition {
    packageName: string;
    services: Array<{
        name: string;
        methods: Array<{
            name: string;
            inputType: string;
            outputType: string;
        }>;
    }>;
}
export declare function parseProtoSchema(protoText: string): GrpcServiceDefinition;
export declare function invokeGrpcUnary(params: {
    url: string;
    service: string;
    method: string;
    payload: string;
    timeoutMs?: number;
    signal?: AbortSignal;
    allowUrlHost?: (url: URL) => Promise<void> | void;
}): Promise<{
    grpcStatus: string;
    responseText: string;
    headers: Record<string, string>;
}>;
