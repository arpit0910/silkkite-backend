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
import { getAllowedCorsOrigins } from '../auth/security-config.js';
import { type AuthSessionUser, verifySessionToken } from '../auth/session.js';
import { ControlPlaneStore } from '../storage/control-plane-store.js';

interface AuthedSocket extends Socket {
  data: {
    authUser?: AuthSessionUser;
    workspaceId?: string;
    tunnelToken?: string;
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
    origin: (origin: string | undefined, callback: (err: Error | null, allow?: boolean) => void) => {
      const allowed = getAllowedCorsOrigins();
      if (allowed === true) {
        callback(null, true);
        return;
      }
      if (allowed === false || !origin) {
        callback(null, !origin && process.env.NODE_ENV !== 'production');
        return;
      }
      callback(null, allowed.includes(origin));
    },
    credentials: true,
  },
})
export class SyncGateway implements OnGatewayConnection, OnGatewayDisconnect, OnModuleInit {
  @WebSocketServer()
  server!: Server;

  private readonly presenceByWorkspace = new Map<string, Map<string, PresenceEntry>>();
  private readonly tunnelSocketsByToken = new Map<string, AuthedSocket>();
  private readonly pendingTunnelRequests = new Map<
    string,
    { resolve: (res: { statusCode: number; headers: Record<string, string>; bodyText: string }) => void; reject: (err: Error) => void }
  >();

  constructor(@Inject(ControlPlaneStore) private readonly store: ControlPlaneStore) {}

  onModuleInit(): void {
    this.store.onSyncEvent((event) => {
      if (!this.server) return;
      this.server.to(`ws:${event.workspaceId}`).emit('sync:hint', {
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
    } else if (process.env.NODE_ENV !== 'production' && process.env.AUTH_MODE !== 'oidc') {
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

    client.data.authUser = user;
  }

  @SubscribeMessage('sync:subscribe')
  async handleSubscribe(
    @ConnectedSocket() client: AuthedSocket,
    @MessageBody() payload: { workspaceId?: string },
  ) {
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

  private broadcastPresence(workspaceId: string): void {
    if (!this.server) return;
    const entries = [...(this.presenceByWorkspace.get(workspaceId)?.values() ?? [])];
    this.server.to(`ws:${workspaceId}`).emit('presence:state', { workspaceId, members: entries });
  }

  @SubscribeMessage('presence:focus')
  handlePresenceFocus(
    @ConnectedSocket() client: AuthedSocket,
    @MessageBody() payload: { workspaceId?: string; requestId?: string | null },
  ) {
    const user = client.data.authUser;
    const wsId = payload?.workspaceId ?? client.data.workspaceId;
    if (!user || !wsId) return { ok: false };
    const ws = this.store.getWorkspaceForOrg(wsId, user.organisationId);
    if (!ws) return { ok: false, code: 'FORBIDDEN' };
    client.data.workspaceId = ws.id;
    const map = this.presenceByWorkspace.get(ws.id) ?? new Map<string, PresenceEntry>();
    map.set(client.id, {
      socketId: client.id,
      userId: user.userId,
      email: user.email,
      displayName: user.displayName,
      requestId: payload?.requestId ?? null,
      updatedAt: new Date().toISOString(),
    });
    this.presenceByWorkspace.set(ws.id, map);
    this.broadcastPresence(ws.id);
    return { ok: true };
  }

  // --- P9-07: WebSocket CLI Tunnel Relay ---
  @SubscribeMessage('tunnel:register')
  handleTunnelRegister(
    @ConnectedSocket() client: AuthedSocket,
    @MessageBody() payload: { token?: string },
  ) {
    const user = client.data.authUser;
    if (!user || !payload?.token) return { ok: false };
    const existing = this.tunnelSocketsByToken.get(payload.token);
    if (existing && existing.id !== client.id && existing.data.authUser?.organisationId !== user.organisationId) {
      return { ok: false, code: 'FORBIDDEN' };
    }
    client.data.tunnelToken = payload.token;
    this.tunnelSocketsByToken.set(payload.token, client);
    return { ok: true };
  }

  @SubscribeMessage('tunnel:response')
  handleTunnelResponse(
    @MessageBody() payload: { requestId: string; statusCode: number; headers?: Record<string, string>; bodyText?: string; error?: string },
  ) {
    const pending = this.pendingTunnelRequests.get(payload.requestId);
    if (!pending) return { ok: false };
    this.pendingTunnelRequests.delete(payload.requestId);
    if (payload.error) {
      pending.reject(new Error(payload.error));
    } else {
      pending.resolve({
        statusCode: payload.statusCode,
        headers: payload.headers ?? {},
        bodyText: payload.bodyText ?? '',
      });
    }
    return { ok: true };
  }

  async forwardViaTunnel(token: string, req: { method: string; url: string; headers?: Record<string, string>; body?: string }) {
    const socket = this.tunnelSocketsByToken.get(token);
    if (!socket) {
      throw new Error('Tunnel agent is not currently connected over WebSocket');
    }
    const requestId = `tunreq-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    return new Promise<{ statusCode: number; headers: Record<string, string>; bodyText: string }>((resolve, reject) => {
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
}
