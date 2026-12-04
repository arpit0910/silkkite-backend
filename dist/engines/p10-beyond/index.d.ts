import type { Collection, RequestDefinition } from '../../contracts/index.js';
export interface VariableDependencyNode {
    requestId: string;
    name: string;
    method: string;
    produces: string[];
    consumes: string[];
}
export interface VariableDependencyEdge {
    fromRequestId: string;
    toRequestId: string;
    variable: string;
}
export interface CollectionDependencyGraph {
    collectionId: string;
    collectionName: string;
    nodes: VariableDependencyNode[];
    edges: VariableDependencyEdge[];
    orphanedConsumers: Array<{
        variable: string;
        requestIds: string[];
    }>;
}
export declare function buildCollectionDependencyGraph(collection: Collection, requests: RequestDefinition[]): CollectionDependencyGraph;
export interface SecurityAuditFinding {
    severity: 'high' | 'medium' | 'low';
    category: 'owasp-header' | 'pii-leak' | 'cors' | 'fingerprint';
    message: string;
}
export declare function auditResponseSecurityAndPii(params: {
    headers: Array<{
        name: string;
        value: string;
    }>;
    bodyText: string | null;
}): SecurityAuditFinding[];
export interface ContractDriftItem {
    path: string;
    kind: 'breaking' | 'non-breaking';
    message: string;
}
export declare function detectContractDrift(baseline: {
    statusCode: number | null;
    bodyText: string | null;
}, live: {
    statusCode: number | null;
    bodyText: string | null;
}): ContractDriftItem[];
