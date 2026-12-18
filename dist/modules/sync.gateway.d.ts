import { type OnModuleInit } from '@nestjs/common';
import { type OnGatewayConnection, type OnGatewayDisconnect } from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';
import { type AuthSessionUser } from '../auth/session.js';
import { ControlPlaneStore } from '../storage/control-plane-store.js';
interface AuthedSocket extends Socket {
    data: {
        authUser?: AuthSessionUser;
        workspaceId?: string;
        tunnelToken?: string;
        authExpiresAt?: number;
    };
}
export declare class SyncGateway implements OnGatewayConnection, OnGatewayDisconnect, OnModuleInit {
    private readonly store;
    server: Server;
    private readonly presenceByWorkspace;
    private readonly tunnelSocketsByToken;
    constructor(store: ControlPlaneStore);
    onModuleInit(): void;
    handleConnection(client: AuthedSocket): Promise<void>;
    private activeUser;
    handleSubscribe(client: AuthedSocket, payload: {
        workspaceId?: string;
    }): Promise<{
        ok: boolean;
        code: string;
        workspaceId?: undefined;
    } | {
        ok: boolean;
        workspaceId: string;
        code?: undefined;
    }>;
    handleDisconnect(client: AuthedSocket): void;
    private emitWorkspace;
    emitEmailUpdate(organisationId: string, payload: {
        inboxId: string;
        messageId?: string;
    }): Promise<void>;
    private broadcastPresence;
    handlePresenceFocus(client: AuthedSocket, payload: {
        workspaceId?: string;
        requestId?: string | null;
    }): {
        ok: boolean;
    };
    handleTunnelRegister(): {
        ok: boolean;
        code: string;
    };
    handleTunnelResponse(): {
        ok: boolean;
        code: string;
    };
}
export {};
