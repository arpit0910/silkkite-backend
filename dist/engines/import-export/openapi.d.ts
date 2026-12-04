import type { Collection, RequestDefinition } from '../../contracts/index.js';
import type { ImportPreviewResult } from './index.js';
export interface OpenApiDocument {
    openapi?: string;
    swagger?: string;
    info?: {
        title?: string;
        description?: string;
        version?: string;
    };
    host?: string;
    basePath?: string;
    schemes?: string[];
    consumes?: string[];
    produces?: string[];
    servers?: Array<{
        url?: string;
        description?: string;
        variables?: Record<string, {
            default?: string;
        }>;
    }>;
    paths?: Record<string, Record<string, unknown>>;
    definitions?: Record<string, unknown>;
    securityDefinitions?: Record<string, unknown>;
    security?: Array<Record<string, unknown>>;
    components?: {
        schemas?: Record<string, unknown>;
        securitySchemes?: Record<string, unknown>;
    };
    webhooks?: unknown;
}
export declare function parseOpenApiText(rawText: string): OpenApiDocument;
export declare function importOpenApi3(rawInput: unknown, workspaceId: string): ImportPreviewResult;
export declare function importAsyncApi(rawInput: unknown, workspaceId: string): ImportPreviewResult;
export interface GovernanceFinding {
    severity: 'error' | 'warning' | 'info';
    rule: string;
    location: string;
    message: string;
}
export declare function lintCollectionGovernance(collection: Collection, requests: RequestDefinition[]): {
    score: number;
    findings: GovernanceFinding[];
};
