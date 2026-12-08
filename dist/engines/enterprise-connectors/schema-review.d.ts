import { type DesignRules } from '../../contracts/design-rules.js';
type Doc = Record<string, unknown>;
declare const record: (value: unknown) => Doc;
declare const canonical: (value: unknown) => string;
export declare function compareSchemas(before: unknown, after: unknown, beforeDoc: Doc, afterDoc: Doc, direction: 'request' | 'response', path?: string, depth?: number, seen?: Set<string>): string[];
export interface GovernanceRule {
    path: string;
    rule: string;
    severity: 'error' | 'warning';
    message: string;
}
export declare function lintApiDesign(doc: Doc, rules?: DesignRules): GovernanceRule[];
export { record, canonical };
