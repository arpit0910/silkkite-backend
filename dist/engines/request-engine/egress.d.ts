import type { LookupFunction } from 'node:net';
export declare function validateExecutionTarget(url: URL): Promise<void>;
export declare function assertExecutionAddress(hostname: string, address: string): void;
export declare const executionLookup: LookupFunction;
