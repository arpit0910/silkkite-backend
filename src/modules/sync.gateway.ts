import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
  type OnGatewayConnection,
  type OnGatewayDisconnect,
} from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';
import { verifyOidcAccessToken } from '../auth/oidc.js';
import { type AuthSessionUser, verifySessionToken } from '../auth/session.js';
import { ControlPlaneStore } from '../storage/control-plane-store.js';

interface AuthedSocket extends Socket {
  data: {
    authUser?: AuthSessionUser;
    workspaceId?: string;
    tunnelToken?: string;
    authExpiresAt?: number;
  };
}

interface PresenceEntry {
  socketId: string;
  userId: string;
  email: string;
  displayName: string;
  requestId: string | null;
  updatedAt: string;
}

@Injectable()
@WebSocketGateway({
  namespace: '/sync',
  cors: {
    origin: true,
    credentials: true,
  },
})
export class SyncGateway implements OnGatewayConnection, OnGatewayDisconnect, OnModuleInit {
  @WebSocketServer()
  server!: Server;

  private readonly presenceByWorkspace = new Map<string, Map<string, PresenceEntry>>();
  private readonly tunnelSocketsByToken = new Map<string, AuthedSocket>();

  constructor(@Inject(ControlPlaneStore) private readonly store: ControlPlaneStore) {}

  onModuleInit(): void {
    this.store.onSyncEvent((event) => {
      if (!this.server) return;
      void this.emitWorkspace(event.workspaceId, 'sync:hint', {
        workspaceId: event.workspaceId,
        sequence: event.sequence,
        entityType: event.entityType,
        entityId: event.entityId,
        action: event.action,
      });
    });
  }

  async handleConnection(client: AuthedSocket): Promise<void> {
    const rawToken =
      (client.handshake.auth?.token as string | undefined) ??
      (client.handshake.headers.authorization?.startsWith('Bearer ')
        ? client.handshake.headers.authorization.slice('Bearer '.length).trim()
        : undefined);

    let user: AuthSessionUser | null = null;
    if (rawToken) {
      user =
        process.env.AUTH_MODE === 'oidc'
          ? (await verifyOidcAccessToken(rawToken)) ?? verifySessionToken(rawToken)
          : verifySessionToken(rawToken);
    } else if (
      process.env.NODE_ENV !== 'production' &&
      process.env.AUTH_MODE !== 'oidc' &&
      process.env.REQUIRE_AUTH !== 'true'
    ) {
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
    if (rawToken) { try { const body = JSON.parse(Buffer.from(rawToken.split('.')[1] || '', 'base64url').toString('utf8')) as { exp?: number }; if (typeof body.exp === 'number') client.data.authExpiresAt = body.exp * 1000; } catch { client.disconnect(true); } }
  }

  private activeUser(client: AuthedSocket): AuthSessionUser | null {
    const user = client.data.authUser;
    if (!user || client.data.authExpiresAt && client.data.authExpiresAt <= Date.now() || !this.store.getMemberRole(user.organisationId, user.userId) || user.sid && this.store.sqlite.getActiveSession(user.userId)?.sessionId !== user.sid) { client.disconnect(true); return null; }
    return user;
  }

  @SubscribeMessage('sync:subscribe')
  async handleSubscribe(
    @ConnectedSocket() client: AuthedSocket,
    @MessageBody() payload: { workspaceId?: string },
  ) {
    const user = this.activeUser(client);
    if (!user || !payload?.workspaceId) {
      return { ok: false, code: 'UNAUTHORIZED' };
    }
    const ws = this.store.getWorkspaceForOrg(payload.workspaceId, user.organisationId);
    if (!ws) {
      return { ok: false, code: 'FORBIDDEN' };
    }
    const previous = client.data.workspaceId;
    if (previous && previous !== ws.id) { await client.leave(`ws:${previous}`); this.presenceByWorkspace.get(previous)?.delete(client.id); this.broadcastPresence(previous); }
    client.data.workspaceId = ws.id;
    await client.join(`ws:${ws.id}`);
    this.broadcastPresence(ws.id);
    return { ok: true, workspaceId: ws.id };
  }

  // --- P9-02: Real-Time Multiplayer Presence ---
  handleDisconnect(client: AuthedSocket): void {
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

  private async emitWorkspace(workspaceId: string, event: string, payload: unknown): Promise<void> {
    if (!this.server) return;
    try {
      const sockets = await this.server.in(`ws:${workspaceId}`).fetchSockets();
      for (const socket of sockets) {
        const user = socket.data.authUser as AuthSessionUser | undefined;
        if (!user || socket.data.authExpiresAt && socket.data.authExpiresAt <= Date.now() || !this.store.getMemberRole(user.organisationId, user.userId) || !this.store.getWorkspaceForOrg(workspaceId, user.organisationId) || user.sid && this.store.sqlite.getActiveSession(user.userId)?.sessionId !== user.sid) socket.disconnect(true);
        else socket.emit(event, payload);
      }
    } catch { /* A failed fanout must not bypass authorization or fail a saved change. */ }
  }

  async emitEmailUpdate(organisationId: string, payload: { inboxId: string; messageId?: string }): Promise<void> {
    if (!this.server) return;
    try {
      const sockets = await this.server.in(`org:${organisationId}`).fetchSockets();
      for (const socket of sockets) {
        const user = socket.data.authUser as AuthSessionUser | undefined;
        if (!user || user.organisationId !== organisationId || socket.data.authExpiresAt && socket.data.authExpiresAt <= Date.now() || !this.store.getMemberRole(organisationId,user.userId) || user.sid && this.store.sqlite.getActiveSession(user.userId)?.sessionId !== user.sid) socket.disconnect(true);
        else socket.emit('email:inbox-update',payload);
      }
    } catch { /* Realtime hints are best effort; persisted email queries remain authoritative. */ }
  }

  private broadcastPresence(workspaceId: string): void {
    if (!this.server) return;
    const entries = [...(this.presenceByWorkspace.get(workspaceId)?.values() ?? [])];
    void this.emitWorkspace(workspaceId, 'presence:state', { workspaceId, members: entries });
  }

  @SubscribeMessage('presence:focus')
  handlePresenceFocus(
    @ConnectedSocket() client: AuthedSocket,
    @MessageBody() payload: { workspaceId?: string; requestId?: string | null },
  ) {
    const user = this.activeUser(client);
    const wsId = payload?.workspaceId ?? client.data.workspaceId;
    if (!user || !wsId || !this.store.getWorkspaceForOrg(wsId, user.organisationId) || wsId !== client.data.workspaceId) return { ok: false };
    if (payload.requestId) { const request = this.store.getRequestForOrg(payload.requestId, user.organisationId); if (!request || request.workspaceId !== wsId) return { ok: false }; }
    const map = this.presenceByWorkspace.get(wsId) ?? new Map<string, PresenceEntry>();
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

  @SubscribeMessage('tunnel:register')
  handleTunnelRegister() { return { ok: false, code: 'LOCAL_AGENT_PAIRING_REQUIRED' }; }

  @SubscribeMessage('tunnel:response')
  handleTunnelResponse() { return { ok: false, code: 'LOCAL_AGENT_PAIRING_REQUIRED' }; }
}
