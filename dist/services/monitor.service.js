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
import { ConflictException, Inject, Injectable } from '@nestjs/common';
import { ControlPlaneStore } from '../storage/control-plane-store.js';
import { newId } from '../auth/session.js';
import { runCollection } from '../engines/collection-runner/index.js';
import { validateExecutionTarget } from '../engines/request-engine/egress.js';
let MonitorService = class MonitorService {
    store;
    timer;
    ticking = false;
    stopped = false;
    controllers = new Set();
    constructor(store) {
        this.store = store;
    }
    onModuleInit() {
        if (process.env.MONITOR_SCHEDULER_ENABLED === 'false')
            return;
        this.timer = setInterval(() => { void this.tick(); }, 5000);
        this.timer.unref();
    }
    onModuleDestroy() { this.stopped = true; clearInterval(this.timer); for (const controller of this.controllers)
        controller.abort(); }
    async tick() {
        if (this.ticking || this.stopped)
            return;
        this.ticking = true;
        try {
            for (const id of this.store.sqlite.dueMonitorIds(new Date().toISOString())) {
                if (this.stopped)
                    break;
                try {
                    await this.execute(id, true);
                }
                catch { /* Lease and next-run state record failures without leaking target credentials. */ }
            }
        }
        finally {
            this.ticking = false;
        }
    }
    async execute(id, scheduled) {
        const owner = newId('lease');
        if (!this.store.sqlite.claimMonitor(id, owner, new Date().toISOString(), scheduled))
            throw new ConflictException({ code: 'MONITOR_BUSY', message: 'This monitor is already running, paused, or not due.' });
        const controller = new AbortController();
        this.controllers.add(controller);
        const timeout = setTimeout(() => controller.abort(), 120_000);
        timeout.unref();
        let status = 'failed', alertStatus = null;
        try {
            const monitor = this.store.sqlite.monitorExecution(id);
            if (!monitor)
                throw new Error('Monitor removed');
            const workspace = this.store.sqlite.listWorkspaces().find(item => item.id === monitor.workspaceId);
            const collection = this.store.sqlite.getCollection(monitor.collectionId);
            if (!workspace || !collection || collection.workspaceId !== workspace.id)
                throw new Error('Monitor collection unavailable');
            const environment = this.store.sqlite.listEnvironments(workspace.id).find(item => item.isActive);
            const summary = await runCollection({ runId: newId('mrun'), requests: this.store.sqlite.listRequests(collection.id),
                workspaceAuth: workspace.defaultAuth, collectionAuth: collection.auth,
                scopes: { collection: collection.variables, environment: environment?.variables ?? [] },
                signal: controller.signal, allowUrlHost: validateExecutionTarget });
            status = summary.status === 'completed' && summary.failedRequests === 0 && summary.failedAssertions === 0 ? 'completed' : 'failed';
            let alertDispatched = false;
            if (status === 'failed' && monitor.alertWebhookUrl) {
                try {
                    await validateExecutionTarget(new URL(monitor.alertWebhookUrl));
                    const response = await fetch(monitor.alertWebhookUrl, { method: 'POST', redirect: 'error',
                        headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(10_000),
                        body: JSON.stringify({ text: `SilkKite monitor "${monitor.name}" failed.`, monitorId: id,
                            status, failedRequests: summary.failedRequests, failedAssertions: summary.failedAssertions }) });
                    alertDispatched = response.ok;
                    alertStatus = response.ok ? 'delivered' : `failed (HTTP ${response.status})`;
                }
                catch {
                    alertStatus = 'failed';
                }
            }
            return { monitorId: id, summary, alertDispatched };
        }
        finally {
            clearTimeout(timeout);
            this.controllers.delete(controller);
            if (!this.stopped)
                this.store.sqlite.finishMonitor(id, owner, status, alertStatus);
        }
    }
};
MonitorService = __decorate([
    Injectable(),
    __param(0, Inject(ControlPlaneStore)),
    __metadata("design:paramtypes", [ControlPlaneStore])
], MonitorService);
export { MonitorService };
//# sourceMappingURL=monitor.service.js.map