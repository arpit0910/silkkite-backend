import type { CollectionRunSummary } from '../engines/collection-runner/index.js';
import type { SqliteStorage } from '../storage/sqlite-storage.js';
import type { MonitorPolicy } from './monitor-policy.js';
export declare function runRemoteMonitor(store: SqliteStorage, workspaceId: string, collectionId: string, requestIds: string[], policy: MonitorPolicy, signal: AbortSignal): Promise<CollectionRunSummary>;
