import type { Collection, Environment, Folder, RequestDefinition, SavedExample } from '../../contracts/index.js';
export interface ImportWarning {
    path: string;
    severity: 'info' | 'warning';
    message: string;
}
export interface ImportPreviewResult {
    format: 'postman-v2.1' | 'postman-environment' | 'postpecker-native' | 'curl' | 'openapi-3' | 'har' | 'insomnia' | 'bruno';
    collection?: Collection;
    folders: Folder[];
    requests: RequestDefinition[];
    examples: SavedExample[];
    environment?: Environment;
    warnings: ImportWarning[];
    unsupportedFeatures: string[];
    quarantinedScriptCount: number;
}
export declare function extractMissingCollectionVariables(requests: RequestDefinition[], existing: Collection['variables'], collectionId: string, inheritedAuth?: RequestDefinition['auth'][]): Collection['variables'];
export declare function tokenizeShellLikeCommand(input: string): string[];
export declare function parseCurlCommand(curlInput: string, workspaceId: string, collectionId: string): ImportPreviewResult;
export declare function importPostmanCollection(rawJson: unknown, workspaceId: string): ImportPreviewResult;
export declare function importPostmanEnvironment(rawJson: unknown, workspaceId: string): ImportPreviewResult;
export interface NativeExportBundle {
    schemaVersion: 'postpecker/v1';
    collection: Collection;
    folders: Folder[];
    requests: RequestDefinition[];
    examples: SavedExample[];
}
export declare function exportNativeCollection(bundle: Omit<NativeExportBundle, 'schemaVersion'>, options?: {
    includeSecrets?: boolean;
}): NativeExportBundle;
export declare function exportPostmanV21Collection(bundle: Omit<NativeExportBundle, 'schemaVersion'>): {
    document: {
        info: {
            _postman_id: string;
            name: string;
            description: string;
            schema: string;
        };
        auth: Record<string, unknown> | undefined;
        variable: {
            key: string;
            value: string;
            disabled: boolean;
        }[];
        item: unknown[];
    };
    warnings: ImportWarning[];
};
export declare function exportPostmanEnvironment(env: Environment, options?: {
    includeSecrets?: boolean;
}): {
    id: string;
    name: string;
    _postman_variable_scope: string;
    values: {
        key: string;
        value: string;
        type: string;
        enabled: boolean;
    }[];
};
export declare function exportOpenApi3Collection(bundle: Omit<NativeExportBundle, 'schemaVersion'>, options?: {
    includeSecrets?: boolean;
}): {
    document: {
        openapi: string;
        info: {
            description?: string | undefined;
            title: string;
            version: string;
        };
        paths: Record<string, Record<string, unknown>>;
    };
    warnings: ImportWarning[];
};
export interface SecretFinding {
    location: string;
    kind: string;
    snippet: string;
}
export declare function scanCollectionSecrets(collection: Collection, requests: RequestDefinition[]): SecretFinding[];
