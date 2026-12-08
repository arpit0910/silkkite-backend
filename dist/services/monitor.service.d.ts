import type { CollectionRunSummary } from '../engines/collection-runner/index.js';
import { type OnModuleInit, type OnModuleDestroy } from '@nestjs/common';
import { ControlPlaneStore } from '../storage/control-plane-store.js';
export declare class MonitorService implements OnModuleInit, OnModuleDestroy {
    private readonly store;
    private timer?;
    private ticking;
    private stopped;
    private readonly controllers;
    constructor(store: ControlPlaneStore);
    onModuleInit(): void;
    onModuleDestroy(): void;
    tick(): Promise<void>;
    execute(id: string, scheduled: boolean): Promise<{
        monitorId: string;
        summary: CollectionRunSummary;
        alertDispatched: boolean;
    }>;
}
