import type { SqliteStorage } from '../storage/sqlite-storage.js';
export declare function seedPlatformAdmin(storage: SqliteStorage): {
    email: string;
    status: "created" | "provisioned" | "unchanged";
};
