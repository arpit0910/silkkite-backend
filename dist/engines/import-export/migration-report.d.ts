import type { ImportWarning } from './index.js';
export declare function inspectPostmanCompatibility(document: unknown): {
    warnings: ImportWarning[];
    unsupportedFeatures: string[];
};
