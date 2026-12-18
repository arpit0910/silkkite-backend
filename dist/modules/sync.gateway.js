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
    constructor(store) {
        this.store = store;
    }
    onModuleInit() {
        this.store.onSyncEvent((event) => {
            if (!this.server)
                return;
            void this.emitWorkspace(event.workspaceId, 'sync:hint', {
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
                    ? (await verifyOidcAccessToken(rawToken)) ?? verifySessionToken(rawToken)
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
        if (user.sid) {
            const activeSession = this.store.sqlite.getActiveSession(user.userId);
            if (!activeSession || activeSession.sessionId !== user.sid) {
                client.disconnect(true);
                return;
            }
        }
        client.data.authUser = user;
        await client.join(`org:${user.organisationId}`);
        if (rawToken) {
            try {
                const body = JSON.parse(Buffer.from(rawToken.split('.')[1] || '', 'base64url').toString('utf8'));
                if (typeof body.exp === 'number')
                    client.data.authExpiresAt = body.exp * 1000;
            }
            catch {
                client.disconnect(true);
            }
        }
    }
    activeUser(client) {
        const user = client.data.authUser;
        if (!user || client.data.authExpiresAt && client.data.authExpiresAt <= Date.now() || !this.store.getMemberRole(user.organisationId, user.userId) || user.sid && this.store.sqlite.getActiveSession(user.userId)?.sessionId !== user.sid) {
            client.disconnect(true);
            return null;
        }
        return user;
    }
    async handleSubscribe(client, payload) {
        const user = this.activeUser(client);
        if (!user || !payload?.workspaceId) {
            return { ok: false, code: 'UNAUTHORIZED' };
        }
        const ws = this.store.getWorkspaceForOrg(payload.workspaceId, user.organisationId);
        if (!ws) {
            return { ok: false, code: 'FORBIDDEN' };
        }
        const previous = client.data.workspaceId;
        if (previous && previous !== ws.id) {
            await client.leave(`ws:${previous}`);
            this.presenceByWorkspace.get(previous)?.delete(client.id);
            this.broadcastPresence(previous);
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
    async emitWorkspace(workspaceId, event, payload) {
        if (!this.server)
            return;
        try {
            const sockets = await this.server.in(`ws:${workspaceId}`).fetchSockets();
            for (const socket of sockets) {
                const user = socket.data.authUser;
                if (!user || socket.data.authExpiresAt && socket.data.authExpiresAt <= Date.now() || !this.store.getMemberRole(user.organisationId, user.userId) || !this.store.getWorkspaceForOrg(workspaceId, user.organisationId) || user.sid && this.store.sqlite.getActiveSession(user.userId)?.sessionId !== user.sid)
                    socket.disconnect(true);
                else
                    socket.emit(event, payload);
            }
        }
        catch { /* A failed fanout must not bypass authorization or fail a saved change. */ }
    }
    async emitEmailUpdate(organisationId, payload) {
        if (!this.server)
            return;
        try {
            const sockets = await this.server.in(`org:${organisationId}`).fetchSockets();
            for (const socket of sockets) {
                const user = socket.data.authUser;
                if (!user || user.organisationId !== organisationId || socket.data.authExpiresAt && socket.data.authExpiresAt <= Date.now() || !this.store.getMemberRole(organisationId, user.userId) || user.sid && this.store.sqlite.getActiveSession(user.userId)?.sessionId !== user.sid)
                    socket.disconnect(true);
                else
                    socket.emit('email:inbox-update', payload);
            }
        }
        catch { /* Realtime hints are best effort; persisted email queries remain authoritative. */ }
    }
    broadcastPresence(workspaceId) {
        if (!this.server)
            return;
        const entries = [...(this.presenceByWorkspace.get(workspaceId)?.values() ?? [])];
        void this.emitWorkspace(workspaceId, 'presence:state', { workspaceId, members: entries });
    }
    handlePresenceFocus(client, payload) {
        const user = this.activeUser(client);
        const wsId = payload?.workspaceId ?? client.data.workspaceId;
        if (!user || !wsId || !this.store.getWorkspaceForOrg(wsId, user.organisationId) || wsId !== client.data.workspaceId)
            return { ok: false };
        if (payload.requestId) {
            const request = this.store.getRequestForOrg(payload.requestId, user.organisationId);
            if (!request || request.workspaceId !== wsId)
                return { ok: false };
        }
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
    handleTunnelRegister() { return { ok: false, code: 'LOCAL_AGENT_PAIRING_REQUIRED' }; }
    handleTunnelResponse() { return { ok: false, code: 'LOCAL_AGENT_PAIRING_REQUIRED' }; }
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
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], SyncGateway.prototype, "handleTunnelRegister", null);
__decorate([
    SubscribeMessage('tunnel:response'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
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