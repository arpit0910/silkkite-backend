import type { BodyConfig } from '../../contracts/index.js';
import { type BuiltVariableTable } from '../variable-engine/index.js';
export declare const MAX_UPLOAD_BYTES: number;
export interface BuiltRequestBody {
    buffer: Buffer | null;
    contentType: string | null;
    boundary?: string;
}
export declare function buildRequestBody(body: BodyConfig, table: BuiltVariableTable): BuiltRequestBody;
export declare function buildUrlWithQuery(baseUrl: string, queryParams: Array<{
    key: string;
    value: string;
}>): URL;
