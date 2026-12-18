import { RequestDefinitionSchema } from '../contracts/index.js';
import { prepareAndExecuteHttpRequest } from '../engines/request-engine/index.js';
import { runHttpMonitor } from './http-monitor.js';
import { sendMonitorEmail } from './monitor-email.js';
import { runRemoteMonitor } from './remote-monitor.js';
import type { CollectionRunSummary } from '../engines/collection-runner/index.js';
import { createManagedSecretProvider } from './managed-vault.js';
import { evaluateMonitorAlert } from './monitor-policy.js';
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
      const target = this.store.sqlite.getHttpMonitor(id);
      const collection = target ? null : this.store.sqlite.getCollection(monitor.collectionId);
      const targetAvailable = Boolean(workspace && (target || collection?.workspaceId === workspace.id));
      const environment = workspace ? this.store.sqlite.listEnvironments(workspace.id).find(item => item.isActive) : undefined;
      const state = this.store.sqlite.getMonitorPolicy(id), requests = collection ? this.store.sqlite.listRequests(collection.id) : [];
      let reason: string | null = null, statusCode: number | null = null;
      let summary: CollectionRunSummary;
      try {
        if (!workspace || !targetAvailable) throw new Error('Monitor target unavailable');
        if (target) { const result = await runHttpMonitor(id, workspace.id, target, controller.signal); summary = result.summary; reason = result.reason; statusCode = result.statusCode; }
        else {
        summary = state.policy.runnerId ? await runRemoteMonitor(this.store.sqlite, workspace.id, collection!.id, requests.map(request => request.id), state.policy, controller.signal) : await runCollection({ secretRuntime: () => createManagedSecretProvider(this.store.sqlite, workspace.id, ''), runId: newId('mrun'), requests,
          workspaceAuth: workspace.defaultAuth, collectionAuth: collection!.auth,
          scopes: { collection: collection!.variables, environment: environment?.variables ?? [] },
          signal: controller.signal, allowUrlHost: validateExecutionTarget });
        }
      } catch {
        reason = targetAvailable ? 'The check could not complete. Check the target and network policy.' : 'The monitor target is no longer available. Replace or remove this monitor.';
        const now = new Date().toISOString();
        summary = { runId: newId('mrun'), status: 'failed', totalIterations: 1, totalRequests: requests.length, passedRequests: 0, failedRequests: Math.max(1, requests.length), totalAssertions: 0, passedAssertions: 0, failedAssertions: 0, items: [], startedAt: now, finishedAt: now };
      }
      const implicitFailures = summary.items.filter(item => !item.result.assertions.length && (item.result.statusCode === null || item.result.statusCode < 200 || item.result.statusCode >= 400)).length;
      status = summary.status === 'completed' && summary.totalRequests > 0 && summary.failedRequests === 0 && summary.failedAssertions === 0 && implicitFailures === 0 ? 'completed' : 'failed';
      const decision = evaluateMonitorAlert(state.policy, state, status === 'failed');
      let alertDispatched = false;
      const deliveries: boolean[] = [];
      if (decision.maintenance) alertStatus = 'maintenance';
      else if (decision.event) {
        if (monitor.alertWebhookUrl && workspace) {
        try {
          const payload = JSON.stringify({ text: `SilkKite monitor ${decision.event === 'recovery' ? 'recovered' : 'failed'}.`, monitorId: id,
            event: decision.event, status, consecutiveFailures: decision.failures, failedRequests: Math.max(summary.failedRequests, implicitFailures), failedAssertions: summary.failedAssertions });
          const response = await prepareAndExecuteHttpRequest({ runId: newId('alert'), executionMode: 'backend-runner', signal: controller.signal,
            allowUrlHost: validateExecutionTarget, request: RequestDefinitionSchema.parse({ id: newId('alert'), workspaceId: workspace.id, collectionId: monitor.collectionId || id,
              name: 'Monitor notification', method: 'POST', urlTemplate: monitor.alertWebhookUrl, auth: { type: 'none' },
              body: { mode: 'raw', raw: payload, language: 'json' }, headers: [{ id: 'content-type', key: 'Content-Type', value: 'application/json', enabled: true }],
              settings: { timeoutMs: 10_000, followRedirects: false, maxResponseBytes: 1024, sendCookies: false, storeCookies: false } }) });
          const delivered = !response.error && response.statusCode !== null && response.statusCode >= 200 && response.statusCode < 300;
          deliveries.push(delivered); alertStatus = delivered ? `delivered${decision.event === 'recovery' ? ' (recovery)' : ''}` : `failed (HTTP ${response.statusCode ?? 'no response'})`;
        } catch { deliveries.push(false); alertStatus = 'webhook failed'; }
        }
        if (monitor.notifyEmail) { const eligible = Boolean(workspace && this.store.sqlite.listOrgMembers().some(member => member.organisationId === workspace.organisationId && member.email.toLowerCase() === monitor.notifyEmail!.toLowerCase())); const delivered = eligible && await sendMonitorEmail(monitor.notifyEmail, monitor.name, decision.event === 'recovery'); deliveries.push(delivered); alertStatus = [alertStatus, delivered ? 'email delivered' : 'email failed (check SMTP configuration)'].filter(Boolean).join(' · '); }
        alertDispatched = deliveries.length > 0 && deliveries.every(Boolean);
        if (!deliveries.length) alertStatus = 'No notification channel configured';
      } else if (status === 'failed') alertStatus = decision.failures < state.policy.failureThreshold ? 'awaiting confirmation' : 'grouped';
      this.store.sqlite.updateMonitorIncident(id, decision.failures, alertDispatched ? decision.event === 'failure' : decision.incidentOpen, alertDispatched ? new Date().toISOString() : state.lastNotifiedAt);
      this.store.sqlite.recordMonitorSample(id, status, Date.parse(summary.finishedAt) - Date.parse(summary.startedAt), Math.max(summary.failedRequests, implicitFailures), summary.failedAssertions, reason ?? (status === 'completed' ? 'All checks passed.' : 'Collection requests or assertions failed.'), statusCode);
      return { monitorId: id, summary: { ...summary, status: status === 'completed' ? 'completed' : 'failed', failedRequests: Math.max(summary.failedRequests, implicitFailures), items: [] }, alertDispatched };
    } finally {
      clearTimeout(timeout); this.controllers.delete(controller);
      if (!this.stopped) this.store.sqlite.finishMonitor(id, owner, status, alertStatus);
    }
  }
}
