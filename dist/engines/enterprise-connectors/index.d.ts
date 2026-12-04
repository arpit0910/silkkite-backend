export interface SpecValidationIssue {
    path: string;
    severity: 'error' | 'warning';
    message: string;
}
export interface SpecEndpointOutline {
    method: string;
    path: string;
    summary: string;
    description?: string;
    tags: string[];
    operationId?: string;
    parameters: Array<{
        name: string;
        in: string;
        required?: boolean;
        type?: string;
        description?: string;
    }>;
    requestBodySchema?: unknown;
    responses: Array<{
        status: string;
        description: string;
        schema?: unknown;
    }>;
}
export interface SpecValidationSummary {
    valid: boolean;
    title: string;
    version: string;
    openApiVersion: string;
    servers: string[];
    schemas: Array<{
        name: string;
        schema: unknown;
    }>;
    endpoints: SpecEndpointOutline[];
    issues: SpecValidationIssue[];
}
export declare function validateAndOutlineOpenApi(rawContent: string): SpecValidationSummary;
export declare function parseGitRepoCoordinates(provider: 'github' | 'gitlab' | 'bitbucket', repoUrl: string): {
    owner: string;
    repo: string;
    apiBase: string;
};
export declare function computeSimpleLineDiff(beforeText: string, afterText: string): {
    added: number;
    removed: number;
    unchanged: number;
    hunks: Array<{
        type: 'add' | 'remove' | 'context';
        line: string;
    }>;
};
export declare function buildAwsSigV4Headers(params: {
    method: string;
    host: string;
    path: string;
    service: string;
    region: string;
    accessKeyId: string;
    secretAccessKey: string;
    sessionToken?: string;
    target: string;
    body: string;
    now?: Date;
}): Record<string, string>;
