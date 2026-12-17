import type { RequestDefinition } from '../../contracts/index.js';
import type { DesignRules } from '../../contracts/design-rules.js';
export declare function reviewSpecChanges(saved: string, draft: string, rules?: DesignRules): {
    comparable: boolean;
    changes: {
        endpoint: string;
        kind: "added" | "removed" | "changed";
        attention: boolean;
        details: string[];
    }[];
    governance: import("./schema-review.js").GovernanceRule[];
    gate: {
        passed: boolean;
        attentionCount: number;
        errorCount: number;
    };
    message: string;
};
export declare function affectedRequestsForSpec(changes: Array<{
    endpoint: string;
}>, requests: RequestDefinition[]): {
    id: string;
    name: string;
    method: string;
    collectionId: string | null;
    hasAssertions: boolean;
}[];
