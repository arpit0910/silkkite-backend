var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
import { Inject, Injectable } from '@nestjs/common';
import { ConnectedSocket, MessageBody, SubscribeMessage, WebSocketGateway, WebSocketServer, } from '@nestjs/websockets';
import { verifyOidcAccessToken } from '../auth/oidc.js';
import { verifySessionToken } from '../auth/session.js';
import { ControlPlaneStore } from '../storage/control-plane-store.js';
let SyncGateway = class SyncGateway {
    store;
    server;
    presenceByWorkspace = new Map();
    tunnelSocketsByToken = new Map();
    pendingTunnelRequests = new Map();
    constructor(store) {
        this.store = store;
    }
    onModuleInit() {
        this.store.onSyncEvent((event) => {
            if (!this.server)
                return;
            this.server.to(`ws:${event.workspaceId}`).emit('sync:hint', {
                workspaceId: event.workspaceId,
                sequence: event.sequence,
                entityType: event.entityType,
                entityId: event.entityId,
                action: event.action,
            });
        });
    }
    async handleConnection(client) {
        const rawToken = client.handshake.auth?.token ??
            (client.handshake.headers.authorization?.startsWith('Bearer ')
                ? client.handshake.headers.authorization.slice('Bearer '.length).trim()
                : undefined);
        let user = null;
        if (rawToken) {
            user =
                process.env.AUTH_MODE === 'oidc'
                    ? await verifyOidcAccessToken(rawToken)
                    : verifySessionToken(rawToken);
        }
        else if (process.env.NODE_ENV !== 'production' &&
            process.env.AUTH_MODE !== 'oidc' &&
            process.env.REQUIRE_AUTH !== 'true') {
            user = {
                userId: 'user-local-owner',
                email: 'owner@postpecker.local',
                displayName: 'Local Owner',
                organisationId: 'org-default',
                role: 'OWNER',
            };
        }
        if (!user || !this.store.getMemberRole(user.organisationId, user.userId)) {
            client.disconnect(true);
            return;
        }
        if (user.sid && process.env.SINGLE_DEVICE_SESSION !== 'false') {
            const activeSession = this.store.sqlite.getActiveSession(user.userId);
            if (!activeSession || activeSession.sessionId !== user.sid) {
                client.disconnect(true);
                return;
            }
        }
        client.data.authUser = user;
    }
    async handleSubscribe(client, payload) {
        const user = client.data.authUser;
        if (!user || !payload?.workspaceId) {
            return { ok: false, code: 'UNAUTHORIZED' };
        }
        const ws = this.store.getWorkspaceForOrg(payload.workspaceId, user.organisationId);
        if (!ws) {
            return { ok: false, code: 'FORBIDDEN' };
        }
        client.data.workspaceId = ws.id;
        await client.join(`ws:${ws.id}`);
        this.broadcastPresence(ws.id);
        return { ok: true, workspaceId: ws.id };
    }
    // --- P9-02: Real-Time Multiplayer Presence ---
    handleDisconnect(client) {
        const wsId = client.data.workspaceId;
        if (wsId) {
            const map = this.presenceByWorkspace.get(wsId);
            if (map?.delete(client.id)) {
                this.broadcastPresence(wsId);
            }
        }
        if (client.data.tunnelToken) {
            this.tunnelSocketsByToken.delete(client.data.tunnelToken);
        }
    }
    broadcastPresence(workspaceId) {
        if (!this.server)
            return;
        const entries = [...(this.presenceByWorkspace.get(workspaceId)?.values() ?? [])];
        this.server.to(`ws:${workspaceId}`).emit('presence:state', { workspaceId, members: entries });
    }
    handlePresenceFocus(client, payload) {
        const user = client.data.authUser;
        const wsId = payload?.workspaceId ?? client.data.workspaceId;
        if (!user || !wsId)
            return { ok: false };
        client.data.workspaceId = wsId;
        const map = this.presenceByWorkspace.get(wsId) ?? new Map();
        map.set(client.id, {
            socketId: client.id,
            userId: user.userId,
            email: user.email,
            displayName: user.displayName,
            requestId: payload?.requestId ?? null,
            updatedAt: new Date().toISOString(),
        });
        this.presenceByWorkspace.set(wsId, map);
        this.broadcastPresence(wsId);
        return { ok: true };
    }
    // --- P9-07: WebSocket CLI Tunnel Relay ---
    handleTunnelRegister(client, payload) {
        if (!payload?.token)
            return { ok: false };
        client.data.tunnelToken = payload.token;
        this.tunnelSocketsByToken.set(payload.token, client);
        return { ok: true };
    }
    handleTunnelResponse(payload) {
        const pending = this.pendingTunnelRequests.get(payload.requestId);
        if (!pending)
            return { ok: false };
        this.pendingTunnelRequests.delete(payload.requestId);
        if (payload.error) {
            pending.reject(new Error(payload.error));
        }
        else {
            pending.resolve({
                statusCode: payload.statusCode,
                headers: payload.headers ?? {},
                bodyText: payload.bodyText ?? '',
            });
        }
        return { ok: true };
    }
    async forwardViaTunnel(token, req) {
        const socket = this.tunnelSocketsByToken.get(token);
        if (!socket) {
            throw new Error('Tunnel agent is not currently connected over WebSocket');
        }
        const requestId = `tunreq-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        return new Promise((resolve, reject) => {
            const timer = setTimeout(() => {
                this.pendingTunnelRequests.delete(requestId);
                reject(new Error('Tunnel agent timed out'));
            }, 15_000);
            this.pendingTunnelRequests.set(requestId, {
                resolve: (r) => {
                    clearTimeout(timer);
                    resolve(r);
                },
                reject: (err) => {
                    clearTimeout(timer);
                    reject(err);
                },
            });
            socket.emit('tunnel:request', { requestId, ...req });
        });
    }
};
__decorate([
    WebSocketServer(),
    __metadata("design:type", Function)
], SyncGateway.prototype, "server", void 0);
__decorate([
    SubscribeMessage('sync:subscribe'),
    __param(0, ConnectedSocket()),
    __param(1, MessageBody()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", Promise)
], SyncGateway.prototype, "handleSubscribe", null);
__decorate([
    SubscribeMessage('presence:focus'),
    __param(0, ConnectedSocket()),
    __param(1, MessageBody()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", void 0)
], SyncGateway.prototype, "handlePresenceFocus", null);
__decorate([
    SubscribeMessage('tunnel:register'),
    __param(0, ConnectedSocket()),
    __param(1, MessageBody()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", void 0)
], SyncGateway.prototype, "handleTunnelRegister", null);
__decorate([
    SubscribeMessage('tunnel:response'),
    __param(0, MessageBody()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], SyncGateway.prototype, "handleTunnelResponse", null);
SyncGateway = __decorate([
    Injectable(),
    WebSocketGateway({
        namespace: '/sync',
        cors: {
            origin: true,
            credentials: true,
        },
    }),
    __param(0, Inject(ControlPlaneStore)),
    __metadata("design:paramtypes", [ControlPlaneStore])
], SyncGateway);
export { SyncGateway };
//# sourceMappingURL=sync.gateway.js.map