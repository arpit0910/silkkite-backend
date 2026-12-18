import { BadRequestException, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { newId } from '../auth/session.js';
export class WebhookCaptures {
    store;
    captures = new Map();
    constructor(store) {
        this.store = store;
    }
    prune() {
        for (const [token, item] of this.captures)
            if (item.expiresAt <= Date.now())
                this.captures.delete(token);
    }
    create(organisationId, workspaceId) {
        if (!this.store.getWorkspaceForOrg(workspaceId, organisationId))
            throw new NotFoundException('Workspace not found');
        this.prune();
        if (this.captures.size >= 50 || [...this.captures.values()].filter(item => item.workspaceId === workspaceId).length >= 5)
            throw new ServiceUnavailableException('Webhook capture limit reached. Existing captures expire after one hour.');
        const token = randomBytes(24).toString('base64url'), expiresAt = Date.now() + 3_600_000;
        this.captures.set(token, { organisationId, workspaceId, expiresAt, events: [] });
        return { token, expiresAt: new Date(expiresAt).toISOString() };
    }
    get(token, organisationId) {
        this.prune();
        const capture = this.captures.get(token);
        if (!capture || organisationId !== undefined && capture.organisationId !== organisationId || !this.store.getWorkspaceForOrg(capture.workspaceId, capture.organisationId))
            throw new NotFoundException('Webhook capture not found');
        return capture;
    }
    capture(token, req) {
        const capture = this.get(token);
        if (Number(req.headers['content-length'] ?? 0) > 65_536)
            throw new BadRequestException('Webhook capture exceeds the 64 KB limit');
        const headers = Object.fromEntries(Object.entries(req.headers).map(([key, value]) => [key, Array.isArray(value) ? value.join(', ') : String(value ?? '')]));
        const body = typeof req.body === 'string' ? req.body : JSON.stringify(req.body ?? {}, null, 2);
        const event = { id: newId('whk'), method: req.method, headers, query: req.query, body, receivedAt: new Date().toISOString() };
        if (Buffer.byteLength(JSON.stringify(event)) > 65_536)
            throw new BadRequestException('Webhook capture exceeds the 64 KB limit');
        capture.events.unshift(event);
        capture.events.length = Math.min(capture.events.length, 20);
        return { received: true, eventId: event.id };
    }
    events(token, organisationId) { return { items: [...this.get(token, organisationId).events] }; }
    clear(token, organisationId) { this.get(token, organisationId).events = []; return { cleared: true }; }
    event(token, organisationId, id) {
        const event = this.get(token, organisationId).events.find(item => item.id === id);
        if (!event)
            throw new NotFoundException('Webhook event not found');
        return event;
    }
}
//# sourceMappingURL=webhook-capture.js.map