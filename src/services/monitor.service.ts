import { ConflictException, Inject, Injectable, type OnModuleInit, type OnModuleDestroy } from '@nestjs/common';
import { ControlPlaneStore } from '../storage/control-plane-store.js';
import { newId } from '../auth/session.js';
import { runCollection } from '../engines/collection-runner/index.js';
import { validateExecutionTarget } from '../engines/request-engine/egress.js';

@Injectable()
export class MonitorService implements OnModuleInit, OnModuleDestroy {
  private timer?: ReturnType<typeof setInterval>;
  private ticking = false;
  private stopped = false;
  private readonly controllers = new Set<AbortController>();
  constructor(@Inject(ControlPlaneStore) private readonly store: ControlPlaneStore) {}
  onModuleInit() {
    if (process.env.MONITOR_SCHEDULER_ENABLED === 'false') return;
    this.timer = setInterval(() => { void this.tick(); }, 5000);
    this.timer.unref();
  }
  onModuleDestroy() { this.stopped = true; clearInterval(this.timer); for (const controller of this.controllers) controller.abort(); }
  async tick() {
    if (this.ticking || this.stopped) return;
    this.ticking = true;
    try {
      for (const id of this.store.sqlite.dueMonitorIds(new Date().toISOString())) {
        if (this.stopped) break;
        try { await this.execute(id, true); } catch { /* Lease and next-run state record failures without leaking target credentials. */ }
      }
    } finally { this.ticking = false; }
  }
  async execute(id: string, scheduled: boolean) {
    const owner = newId('lease');
    if (!this.store.sqlite.claimMonitor(id, owner, new Date().toISOString(), scheduled)) throw new ConflictException({ code: 'MONITOR_BUSY', message: 'This monitor is already running, paused, or not due.' });
    const controller = new AbortController(); this.controllers.add(controller);
    const timeout = setTimeout(() => controller.abort(), 120_000); timeout.unref();
    let status = 'failed', alertStatus: string | null = null;
    try {
      const monitor = this.store.sqlite.monitorExecution(id);
      if (!monitor) throw new Error('Monitor removed');
      const workspace = this.store.sqlite.listWorkspaces().find(item => item.id === monitor.workspaceId);
      const collection = this.store.sqlite.getCollection(monitor.collectionId);
      if (!workspace || !collection || collection.workspaceId !== workspace.id) throw new Error('Monitor collection unavailable');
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
          alertDispatched = response.ok; alertStatus = response.ok ? 'delivered' : `failed (HTTP ${response.status})`;
        } catch { alertStatus = 'failed'; }
      }
      return { monitorId: id, summary, alertDispatched };
    } finally {
      clearTimeout(timeout); this.controllers.delete(controller);
      if (!this.stopped) this.store.sqlite.finishMonitor(id, owner, status, alertStatus);
    }
  }
}
