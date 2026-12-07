import { type OnModuleInit, type OnModuleDestroy } from '@nestjs/common';
import { ControlPlaneStore } from '../storage/control-plane-store.js';
export declare class BackupService implements OnModuleInit, OnModuleDestroy {
    private readonly store;
    private timer?;
    private active;
    lastSuccess: string | null;
    lastFailure: string | null;
    constructor(store: ControlPlaneStore);
    get directory(): string;
    onModuleInit(): void;
    onModuleDestroy(): Promise<void>;
    list(): Promise<{
        name: string;
        bytes: number;
    }[]>;
    create(): Promise<string>;
}
