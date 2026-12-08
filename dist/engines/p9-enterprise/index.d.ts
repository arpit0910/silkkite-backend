import { type AiDiagnostics } from './ai-diagnostics.js';
import http from 'node:http';
import type { Collection, RequestDefinition } from '../../contracts/index.js';
export interface CapturedExchange {
    id: string;
    method: string;
    url: string;
    headers: Record<string, string>;
    requestBody: string;
    requestBodyBase64?: string;
    statusCode: number;
    durationMs: number;
    capturedAt: string;
}
export interface CaptureSession {
    id: string;
    workspaceId: string;
    port: number;
    running: boolean;
    startedAt: string;
    stoppedAt?: string;
    exchanges: CapturedExchange[];
    server?: http.Server;
}
export declare class ProxyCaptureManager {
    private readonly sessions;
    private activeRequests;
    listSessions(workspaceId: string): {
        id: string;
        workspaceId: string;
        port: number;
        running: boolean;
        startedAt: string;
        stoppedAt: string | undefined;
        exchanges: CapturedExchange[];
    }[];
    getSession(id: string): CaptureSession | null;
    startSession(workspaceId: string, requestedPort?: number): Promise<Omit<CaptureSession, 'server'>>;
    stopSession(id: string): Promise<{
        id: string;
        workspaceId: string;
        port: number;
        running: boolean;
        startedAt: string;
        stoppedAt: string;
        exchanges: CapturedExchange[];
    } | null>;
}
export declare function generateStaticDocsHtml(params: {
    collection: Collection;
    requests: RequestDefinition[];
    branding?: {
        title?: string;
        logoUrl?: string;
        accentColor?: string;
        customCss?: string;
        footerText?: string;
    };
}): string;
export declare function generateAiArtifact(params: {
    mode: 'request' | 'tests' | 'openapi' | 'debug';
    prompt: string;
    apiKey?: string;
    baseUrl?: string;
    model?: string;
    diagnostics?: AiDiagnostics;
}): Promise<{
    mode: 'request' | 'tests' | 'openapi' | 'debug';
    provider: 'openai-compatible' | 'builtin';
    warning?: string;
    output: string;
    requestDraft?: {
        name: string;
        method: string;
        urlTemplate: string;
        bodyRaw?: string;
    };
}>;
export declare function verifySamlAssertionCertAndSig(decodedXml: string, idpCertPem?: string): {
    verified: boolean;
    reason?: string;
};
