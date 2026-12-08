import type { SecretProvider } from '../contracts/index.js';
import type { SqliteStorage } from '../storage/sqlite-storage.js';
export declare function secretContext(workspaceId: string, ownerId: string, name: string): string;
export declare function resolveManagedSecret(store: SqliteStorage, workspaceId: string, userId: string, reference: string): {
    value: string;
    origins: string[];
};
export declare function createManagedSecretProvider(store: SqliteStorage, workspaceId: string, userId: string): {
    provider: SecretProvider;
    sensitiveValues: Set<string>;
    checkTarget(url: URL): void;
};
