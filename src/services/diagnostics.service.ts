import { Injectable } from '@nestjs/common';
@Injectable()
export class DiagnosticsService {
  readonly startedAt = new Date().toISOString();
  requests = 0; serverErrors = 0; totalMs = 0; maxMs = 0;
  private recent: Array<{ requestId: string; route: string; status: number; milliseconds: number; at: string }> = [];
  record(status: number, milliseconds: number, requestId = '', route = 'unmatched') {
    this.requests++; if (status >= 500) this.serverErrors++;
    this.totalMs += milliseconds; this.maxMs = Math.max(this.maxMs, milliseconds);
    this.recent.push({ requestId, route, status, milliseconds: Math.round(milliseconds), at: new Date().toISOString() });
    if (this.recent.length > 100) this.recent.shift();
  }
  snapshot() { return { startedAt: this.startedAt, requests: this.requests, serverErrors: this.serverErrors, avgMs: this.requests ? Math.round(this.totalMs / this.requests) : 0, maxMs: Math.round(this.maxMs), memoryBytes: process.memoryUsage().rss, uptimeSeconds: Math.floor(process.uptime()), releaseId: process.env.RELEASE_ID || 'development', recentRequests: [...this.recent].reverse() }; }
}
