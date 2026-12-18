import type { Response } from 'express';
import { type AuthedRequest } from '../auth/auth.guard.js';
import { ControlPlaneStore } from '../storage/control-plane-store.js';
import { EmailSandboxService } from './email-sandbox.service.js';
export declare class EmailSandboxController {
    private readonly emails;
    private readonly store;
    constructor(emails: EmailSandboxService, store: ControlPlaneStore);
    list(req: AuthedRequest, workspaceId: string): {
        id: unknown;
        name: unknown;
        address: unknown;
        createdAt: unknown;
        messageCount: number;
        storageBytes: number;
        storageLimitBytes: number;
    }[];
    create(req: AuthedRequest, body: unknown): Promise<{
        id: `${string}-${string}-${string}-${string}-${string}`;
        name: string;
        address: string;
        smtp: {
            host: string;
            port: number;
            secure: boolean;
            requireStartTls: boolean;
            username: string | undefined;
        };
        password: string;
        storageLimitBytes: number;
        retentionDays: number;
    }>;
    settings(req: AuthedRequest, id: string): {
        id: unknown;
        name: unknown;
        address: unknown;
        smtp: {
            host: string;
            port: number;
            secure: boolean;
            requireStartTls: boolean;
            username: string | undefined;
        };
        password: string | null;
        storageBytes: number;
        storageLimitBytes: number;
        retentionDays: number;
    };
    rename(req: AuthedRequest, id: string, body: unknown): {
        ok: boolean;
    };
    rotate(req: AuthedRequest, id: string): Promise<{
        smtp: {
            host: string;
            port: number;
            secure: boolean;
            requireStartTls: boolean;
            username: string | undefined;
        };
        password: string;
    }>;
    remove(req: AuthedRequest, id: string): {
        ok: boolean;
    };
    messages(req: AuthedRequest, id: string, q?: string, limit?: string, offset?: string): {
        items: {
            id: unknown;
            from: {
                name: string;
                address: string;
            }[];
            to: {
                name: string;
                address: string;
            }[];
            cc: {
                name: string;
                address: string;
            }[];
            envelopeRecipients: string[];
            subject: unknown;
            receivedAt: unknown;
        }[];
        total: number;
        limit: number;
        offset: number;
    };
    clear(req: AuthedRequest, id: string): {
        deleted: number;
    };
    message(req: AuthedRequest, id: string, messageId: string): {
        id: unknown;
        from: {
            name: string;
            address: string;
        }[];
        to: {
            name: string;
            address: string;
        }[];
        cc: {
            name: string;
            address: string;
        }[];
        envelopeRecipients: string[];
        subject: unknown;
        headers: {
            key: string;
            line: string;
        }[];
        text: unknown;
        html: string;
        messageId: unknown;
        receivedAt: unknown;
        attachments: {
            id: unknown;
            filename: unknown;
            contentType: unknown;
            sizeBytes: unknown;
            contentId: unknown;
            isInline: boolean;
        }[];
    };
    removeMessage(req: AuthedRequest, id: string, messageId: string): {
        ok: boolean;
    };
    source(req: AuthedRequest, id: string, messageId: string, res: Response): Promise<void>;
    attachment(req: AuthedRequest, id: string, messageId: string, attachmentId: string, res: Response): Promise<void>;
}
