var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
import { Injectable } from '@nestjs/common';
let DiagnosticsService = class DiagnosticsService {
    startedAt = new Date().toISOString();
    requests = 0;
    serverErrors = 0;
    totalMs = 0;
    maxMs = 0;
    recent = [];
    record(status, milliseconds, requestId = '', route = 'unmatched') {
        this.requests++;
        if (status >= 500)
            this.serverErrors++;
        this.totalMs += milliseconds;
        this.maxMs = Math.max(this.maxMs, milliseconds);
        this.recent.push({ requestId, route, status, milliseconds: Math.round(milliseconds), at: new Date().toISOString() });
        if (this.recent.length > 100)
            this.recent.shift();
    }
    snapshot() { return { startedAt: this.startedAt, requests: this.requests, serverErrors: this.serverErrors, avgMs: this.requests ? Math.round(this.totalMs / this.requests) : 0, maxMs: Math.round(this.maxMs), memoryBytes: process.memoryUsage().rss, uptimeSeconds: Math.floor(process.uptime()), releaseId: process.env.RELEASE_ID || 'development', recentRequests: [...this.recent].reverse() }; }
};
DiagnosticsService = __decorate([
    Injectable()
], DiagnosticsService);
export { DiagnosticsService };
//# sourceMappingURL=diagnostics.service.js.map