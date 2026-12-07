import { BackupService } from '../services/backup.service.js';
import { DiagnosticsService } from '../services/diagnostics.service.js';
import { type AuthedRequest } from '../auth/auth.guard.js';
import { ControlPlaneStore } from '../storage/control-plane-store.js';
export declare class PlatformAdminController {
    private readonly store;
    private readonly backups;
    private readonly diagnostics;
    private readonly reportBuckets;
    constructor(store: ControlPlaneStore, backups: BackupService, diagnostics: DiagnosticsService);
    me(req: AuthedRequest): {
        email: string;
        displayName: string;
        mfaEnabled: boolean;
        mfaVerified: boolean;
    };
    overview(): {
        users: number;
        verifiedUsers: number;
        newUsers7d: number;
        teams: number;
        workspaces: number;
        collections: number;
        requests: number;
        runs24h: number;
        failedRuns24h: number;
        crashes24h: number;
    };
    users(search: unknown, offset: unknown): {
        items: {
            id: string;
            email: string;
            displayName: string;
            createdAt: string;
            verifiedAt: string | null;
            teamCount: number;
        }[];
        total: number;
    };
    crashes(offset: unknown): {
        total: number;
        items: {
            frames: string[];
            id: string;
            source: "browser" | "backend";
            errorName: string;
            location: string;
            createdAt: string;
            releaseId: string;
            requestId: string | null;
        }[];
    };
    setupMfa(req: AuthedRequest): {
        secret: string;
        uri: string;
    };
    confirmMfa(req: AuthedRequest, body: unknown): {
        accessToken: string;
        recoveryCodes: string[];
    };
    health(): Promise<{
        diskFreeBytes: number;
        email: Record<string, import("node:sqlite").SQLOutputValue> | undefined;
        monitors: {
            total: number;
            running: number;
            failed: number;
        };
        database: string;
        process: {
            startedAt: string;
            requests: number;
            serverErrors: number;
            avgMs: number;
            maxMs: number;
            memoryBytes: number;
            uptimeSeconds: number;
            releaseId: string;
            recentRequests: {
                requestId: string;
                route: string;
                status: number;
                milliseconds: number;
                at: string;
            }[];
        };
        backups: {
            lastSuccess: string | null;
            lastFailure: string | null;
            files: {
                name: string;
                bytes: number;
            }[];
        };
    }>;
    audit(offset: unknown): {
        items: Record<string, import("node:sqlite").SQLOutputValue>[];
        total: number;
    };
    incidents(offset: unknown): {
        items: Record<string, import("node:sqlite").SQLOutputValue>[];
        total: number;
    };
    resolveIncident(req: AuthedRequest, id: string): {
        resolved: boolean;
    };
    backup(req: AuthedRequest): Promise<{
        name: string;
    }>;
    reportCrash(req: AuthedRequest, body: unknown): {
        ok: boolean;
    };
}
