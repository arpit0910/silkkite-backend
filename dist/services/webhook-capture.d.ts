import type { Request } from 'express';
import type { ControlPlaneStore } from '../storage/control-plane-store.js';
type Event = {
    id: string;
    method: string;
    headers: Record<string, string>;
    query: Record<string, unknown>;
    body: string;
    receivedAt: string;
};
export declare class WebhookCaptures {
    private readonly store;
    private readonly captures;
    constructor(store: ControlPlaneStore);
    private prune;
    create(organisationId: string, workspaceId: string): {
        token: string;
        expiresAt: string;
    };
    private get;
    capture(token: string, req: Request): {
        received: boolean;
        eventId: string;
    };
    events(token: string, organisationId: string): {
        items: Event[];
    };
    clear(token: string, organisationId: string): {
        cleared: boolean;
    };
    event(token: string, organisationId: string, id: string): Event;
}
export {};
