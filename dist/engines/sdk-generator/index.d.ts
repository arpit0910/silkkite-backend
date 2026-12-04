import type { Collection, RequestDefinition } from '../../contracts/index.js';
export type SdkLanguage = 'typescript' | 'python' | 'go';
export interface GeneratedSdkFile {
    path: string;
    content: string;
}
export interface GeneratedSdkResult {
    language: SdkLanguage;
    packageName: string;
    files: GeneratedSdkFile[];
}
export declare function generateCollectionSdk(collection: Collection, requests: RequestDefinition[], language: SdkLanguage, customPackageName?: string): GeneratedSdkResult;
