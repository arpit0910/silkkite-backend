import { type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import type { SMTPServerSession } from 'smtp-server';
import type { Role } from '../contracts/index.js';
import { ControlPlaneStore } from '../storage/control-plane-store.js';
import { SyncGateway } from '../modules/sync.gateway.js';
export declare const EMAIL_MAX_MESSAGE_BYTES: number;
export declare const EMAIL_MAX_INBOX_BYTES: number;
export declare const EMAIL_RETENTION_DAYS: number;
export declare const EMAIL_MAX_MESSAGES_PER_HOUR: number;
export declare const EMAIL_SMTP_PORT: number;
type Address = {
    name: string;
    address: string;
};
export declare class EmailSandboxService implements OnModuleInit, OnModuleDestroy {
    private readonly store;
    private readonly gateway;
    private cleanupTimer;
    private readonly domain;
    constructor(store: ControlPlaneStore, gateway: SyncGateway);
    onModuleInit(): void;
    onModuleDestroy(): void;
    private cleanupExpired;
    smtpSettings(username?: string): {
        host: string;
        port: number;
        secure: boolean;
        requireStartTls: boolean;
        username: string | undefined;
    };
    createInbox(organisationId: string, workspaceId: string, createdBy: string, name: string): Promise<{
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
    authenticate(username: string, password: string): Promise<string | null>;
    listInboxes(organisationId: string, workspaceId: string): {
        id: unknown;
        name: unknown;
        address: unknown;
        createdAt: unknown;
        messageCount: number;
        storageBytes: number;
        storageLimitBytes: number;
    }[] | null;
    settings(organisationId: string, inboxId: string): {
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
    } | null;
    renameInbox(organisationId: string, inboxId: string, name: string): boolean;
    rotateCredentials(organisationId: string, inboxId: string): Promise<{
        smtp: {
            host: string;
            port: number;
            secure: boolean;
            requireStartTls: boolean;
            username: string | undefined;
        };
        password: string;
    } | null>;
    deleteInbox(organisationId: string, inboxId: string): boolean;
    inboxRole(organisationId: string, inboxId: string): Role | null;
    listMessages(organisationId: string, inboxId: string, query: string, limit: number, offset: number): {
        items: {
            id: unknown;
            from: Address[];
            to: Address[];
            cc: Address[];
            envelopeRecipients: string[];
            subject: unknown;
            receivedAt: unknown;
        }[];
        total: number;
        limit: number;
        offset: number;
    } | null;
    getMessage(organisationId: string, inboxId: string, messageId: string): {
        id: unknown;
        from: Address[];
        to: Address[];
        cc: Address[];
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
    } | null;
    attachment(organisationId: string, inboxId: string, messageId: string, attachmentId: string): {
        filename: string;
        contentType: string;
        data: Buffer<ArrayBufferLike>;
    } | null;
    source(organisationId: string, inboxId: string, messageId: string): Buffer<ArrayBufferLike> | null;
    deleteMessage(organisationId: string, inboxId: string, messageId: string): boolean;
    clearMessages(organisationId: string, inboxId: string): number;
    private emitUpdate;
    storeMessage(inboxId: string, raw: Buffer, session: SMTPServerSession): Promise<void>;
}
export {};
