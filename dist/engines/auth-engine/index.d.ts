import type { AuthConfig } from '../../contracts/index.js';
import { type BuiltVariableTable } from '../variable-engine/index.js';
export interface AuthHierarchy {
    requestAuth: AuthConfig;
    folderAuths?: AuthConfig[];
    collectionAuth?: AuthConfig;
    workspaceAuth?: AuthConfig;
}
export declare function resolveEffectiveAuth(hierarchy: AuthHierarchy): AuthConfig;
export interface AppliedAuthResult {
    headers: Array<{
        key: string;
        value: string;
    }>;
    queryParams: Array<{
        key: string;
        value: string;
    }>;
    secretValues: string[];
}
export declare function applyAuthToRequest(auth: AuthConfig, table: BuiltVariableTable, requestContext?: {
    method: string;
    url: URL;
    body?: Buffer | null;
    headers?: Array<{
        key: string;
        value: string;
    }>;
}): AppliedAuthResult;
