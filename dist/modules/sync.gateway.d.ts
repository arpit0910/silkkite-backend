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
    };
}
export declare class SyncGateway implements OnGatewayConnection, OnGatewayDisconnect, OnModuleInit {
    private readonly store;
    server: Server;
    private readonly presenceByWorkspace;
    private readonly tunnelSocketsByToken;
    private readonly pendingTunnelRequests;
    constructor(store: ControlPlaneStore);
    onModuleInit(): void;
    handleConnection(client: AuthedSocket): Promise<void>;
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
    private broadcastPresence;
    handlePresenceFocus(client: AuthedSocket, payload: {
        workspaceId?: string;
        requestId?: string | null;
    }): {
        ok: boolean;
    };
    handleTunnelRegister(client: AuthedSocket, payload: {
        token?: string;
    }): {
        ok: boolean;
    };
    handleTunnelResponse(payload: {
        requestId: string;
        statusCode: number;
        headers?: Record<string, string>;
        bodyText?: string;
        error?: string;
    }): {
        ok: boolean;
    };
    forwardViaTunnel(token: string, req: {
        method: string;
        url: string;
        headers?: Record<string, string>;
        body?: string;
    }): Promise<{
        statusCode: number;
        headers: Record<string, string>;
        bodyText: string;
    }>;
}
export {};
