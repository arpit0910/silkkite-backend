import { BadRequestException, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import type { Request } from 'express';
import type { ControlPlaneStore } from '../storage/control-plane-store.js';
import { newId } from '../auth/session.js';

type Event = { id: string; method: string; headers: Record<string, string>; query: Record<string, unknown>; body: string; receivedAt: string };
type Capture = { organisationId: string; workspaceId: string; expiresAt: number; events: Event[] };
export class WebhookCaptures {
  private readonly captures = new Map<string, Capture>();
  constructor(private readonly store: ControlPlaneStore) {}
  private prune() {
    for (const [token, item] of this.captures) if (item.expiresAt <= Date.now()) this.captures.delete(token);
  }
  create(organisationId: string, workspaceId: string) {
    if (!this.store.getWorkspaceForOrg(workspaceId, organisationId)) throw new NotFoundException('Workspace not found');
    this.prune();
    if (this.captures.size >= 50 || [...this.captures.values()].filter(item => item.workspaceId === workspaceId).length >= 5) throw new ServiceUnavailableException('Webhook capture limit reached. Existing captures expire after one hour.');
    const token = randomBytes(24).toString('base64url'), expiresAt = Date.now() + 3_600_000;
    this.captures.set(token, { organisationId, workspaceId, expiresAt, events: [] });
    return { token, expiresAt: new Date(expiresAt).toISOString() };
  }
  private get(token: string, organisationId?: string) {
    this.prune();
    const capture = this.captures.get(token);
    if (!capture || organisationId !== undefined && capture.organisationId !== organisationId || !this.store.getWorkspaceForOrg(capture.workspaceId, capture.organisationId)) throw new NotFoundException('Webhook capture not found');
    return capture;
  }
  capture(token: string, req: Request) {
    const capture = this.get(token);
    if (Number(req.headers['content-length'] ?? 0) > 65_536) throw new BadRequestException('Webhook capture exceeds the 64 KB limit');
    const headers = Object.fromEntries(Object.entries(req.headers).map(([key, value]) => [key, Array.isArray(value) ? value.join(', ') : String(value ?? '')]));
    const body = typeof req.body === 'string' ? req.body : JSON.stringify(req.body ?? {}, null, 2);
    const event: Event = { id: newId('whk'), method: req.method, headers, query: req.query as Record<string, unknown>, body, receivedAt: new Date().toISOString() };
    if (Buffer.byteLength(JSON.stringify(event)) > 65_536) throw new BadRequestException('Webhook capture exceeds the 64 KB limit');
    capture.events.unshift(event); capture.events.length = Math.min(capture.events.length, 20);
    return { received: true, eventId: event.id };
  }
  events(token: string, organisationId: string) { return { items: [...this.get(token, organisationId).events] }; }
  clear(token: string, organisationId: string) { this.get(token, organisationId).events = []; return { cleared: true }; }
  event(token: string, organisationId: string, id: string) {
    const event = this.get(token, organisationId).events.find(item => item.id === id);
    if (!event) throw new NotFoundException('Webhook event not found');
    return event;
  }
}
