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
import { statfs } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { generateMfaSecret, matchTotpStep, openMfa, sealMfa, recoveryDigest } from '../auth/mfa.js';
import { signSessionToken } from '../auth/session.js';
import { BackupService } from '../services/backup.service.js';
import { DiagnosticsService } from '../services/diagnostics.service.js';
import { Body, Controller, Get, Header, HttpException, Inject, Param, Post, Query, Req } from '@nestjs/common';
import { z } from 'zod';
import { Public, RequirePlatformAdmin, AllowMfaSetup } from '../auth/auth.guard.js';
import { newId } from '../auth/session.js';
import { ControlPlaneStore } from '../storage/control-plane-store.js';
const PageSchema = z.coerce.number().int().min(0).max(1_000_000).default(0);
const ReportSchema = z.object({
    errorName: z.enum(['Error', 'TypeError', 'ReferenceError', 'RangeError', 'SyntaxError', 'URIError', 'AggregateError']),
    location: z.enum(['/home', '/admin', '/docs/:token', '/', '/features', '/help', '/faq', '/api-security-testing', '/api-load-testing', '/api-mocking', '/other']),
    releaseId: z.string().regex(/^[A-Za-z0-9._-]{1,100}$/).optional(),
    frames: z.array(z.string().regex(/^[A-Za-z0-9_.-]{1,120}\.(?:[cm]?js|tsx?|jsx):\d{1,7}:\d{1,5}$/)).max(10).default([]),
}).strict();
let PlatformAdminController = class PlatformAdminController {
    store;
    backups;
    diagnostics;
    reportBuckets = new Map();
    constructor(store, backups, diagnostics) {
        this.store = store;
        this.backups = backups;
        this.diagnostics = diagnostics;
    }
    me(req) {
        return { email: req.authUser.email, displayName: req.authUser.displayName, mfaEnabled: Boolean(this.store.sqlite.getAdminMfa(req.authUser.userId)?.secret), mfaVerified: req.authUser.platformMfa === true };
    }
    overview() { return this.store.sqlite.getPlatformOverview(); }
    users(search, offset) {
        return this.store.sqlite.listPlatformUsers(z.string().trim().max(200).default('').parse(search), PageSchema.parse(offset));
    }
    crashes(offset) {
        return this.store.sqlite.listApplicationCrashes(PageSchema.parse(offset));
    }
    setupMfa(req) {
        if (this.store.sqlite.getAdminMfa(req.authUser.userId)?.secret)
            throw new HttpException({ message: 'MFA is already enabled.' }, 409);
        const secret = generateMfaSecret();
        this.store.sqlite.setMfaPending(req.authUser.userId, sealMfa(secret, req.authUser.userId));
        this.store.sqlite.recordPlatformAudit(newId('audit'), req.authUser.userId, 'admin.mfa.setup');
        return { secret, uri: `otpauth://totp/SilkKite:${encodeURIComponent(req.authUser.email)}?secret=${secret}&issuer=SilkKite&algorithm=SHA1&digits=6&period=30` };
    }
    confirmMfa(req, body) {
        const { code } = z.object({ code: z.string().regex(/^\d{6}$/) }).parse(body);
        const pending = this.store.sqlite.getAdminMfa(req.authUser.userId)?.pending;
        const step = pending ? matchTotpStep(openMfa(pending, req.authUser.userId), code) : null;
        if (!pending || step === null)
            throw new HttpException({ message: 'Enter the current code from your authenticator app.' }, 400);
        const recoveryCodes = Array.from({ length: 8 }, () => randomBytes(10).toString('hex').toUpperCase());
        if (!this.store.sqlite.confirmMfa(req.authUser.userId, pending, recoveryCodes.map(recoveryDigest), step))
            throw new HttpException({ message: 'MFA setup changed. Start again.' }, 409);
        this.store.sqlite.recordPlatformAudit(newId('audit'), req.authUser.userId, 'admin.mfa.enabled');
        return { accessToken: signSessionToken({ ...req.authUser, platformMfa: true }), recoveryCodes };
    }
    async health() {
        this.store.sqlite.checkReadiness();
        const disk = await statfs(process.cwd());
        const monitors = this.store.sqlite.listWorkspaces().flatMap(ws => this.store.sqlite.listMonitors(ws.id));
        return { diskFreeBytes: disk.bavail * disk.bsize, email: this.store.sqlite.emailDeliveryHealth(), monitors: { total: monitors.length, running: monitors.filter(item => item.running).length, failed: monitors.filter(item => item.lastStatus === 'failed').length }, database: 'ready', process: this.diagnostics.snapshot(), backups: { lastSuccess: this.backups.lastSuccess, lastFailure: this.backups.lastFailure, files: await this.backups.list() } };
    }
    audit(offset) { return this.store.sqlite.listPlatformAudit(PageSchema.parse(offset)); }
    incidents(offset) { return this.store.sqlite.listIncidents(PageSchema.parse(offset)); }
    resolveIncident(req, id) {
        z.string().regex(/^[A-Za-z0-9_-]{1,80}$/).parse(id);
        const resolved = this.store.sqlite.resolveIncident(id);
        this.store.sqlite.recordPlatformAudit(newId('audit'), req.authUser.userId, 'incident.resolved', id);
        return { resolved };
    }
    async backup(req) {
        const name = await this.backups.create();
        this.store.sqlite.recordPlatformAudit(newId('audit'), req.authUser.userId, 'backup.created', name);
        return { name };
    }
    reportCrash(req, body) {
        const report = ReportSchema.parse(body);
        const now = Date.now();
        for (const [key, value] of this.reportBuckets)
            if (now - value.start >= 60_000)
                this.reportBuckets.delete(key);
        const key = req.ip || req.socket?.remoteAddress || 'unknown';
        const bucket = this.reportBuckets.get(key) || { start: now, count: 0 };
        if (bucket.count >= 10 || (!this.reportBuckets.has(key) && this.reportBuckets.size >= 5000)) {
            throw new HttpException({ code: 'REPORT_RATE_LIMIT', message: 'Too many crash reports. Please try later.' }, 429);
        }
        bucket.count++;
        this.reportBuckets.set(key, bucket);
        this.store.sqlite.recordApplicationCrash({ id: newId('crash'), source: 'browser', ...report });
        return { ok: true };
    }
};
__decorate([
    RequirePlatformAdmin(),
    Header('Cache-Control', 'no-store'),
    AllowMfaSetup(),
    Get('platform-admin/me'),
    __param(0, Req()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], PlatformAdminController.prototype, "me", null);
__decorate([
    RequirePlatformAdmin(),
    Header('Cache-Control', 'no-store'),
    Get('platform-admin/overview'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], PlatformAdminController.prototype, "overview", null);
__decorate([
    RequirePlatformAdmin(),
    Header('Cache-Control', 'no-store'),
    Get('platform-admin/users'),
    __param(0, Query('search')),
    __param(1, Query('offset')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", void 0)
], PlatformAdminController.prototype, "users", null);
__decorate([
    RequirePlatformAdmin(),
    Header('Cache-Control', 'no-store'),
    Get('platform-admin/crashes'),
    __param(0, Query('offset')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], PlatformAdminController.prototype, "crashes", null);
__decorate([
    RequirePlatformAdmin(),
    Header('Cache-Control', 'no-store'),
    AllowMfaSetup(),
    Post('platform-admin/mfa/setup'),
    __param(0, Req()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], PlatformAdminController.prototype, "setupMfa", null);
__decorate([
    RequirePlatformAdmin(),
    Header('Cache-Control', 'no-store'),
    AllowMfaSetup(),
    Post('platform-admin/mfa/confirm'),
    __param(0, Req()),
    __param(1, Body()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", void 0)
], PlatformAdminController.prototype, "confirmMfa", null);
__decorate([
    RequirePlatformAdmin(),
    Header('Cache-Control', 'no-store'),
    Get('platform-admin/health'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], PlatformAdminController.prototype, "health", null);
__decorate([
    RequirePlatformAdmin(),
    Header('Cache-Control', 'no-store'),
    Get('platform-admin/audit'),
    __param(0, Query('offset')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], PlatformAdminController.prototype, "audit", null);
__decorate([
    RequirePlatformAdmin(),
    Header('Cache-Control', 'no-store'),
    Get('platform-admin/incidents'),
    __param(0, Query('offset')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], PlatformAdminController.prototype, "incidents", null);
__decorate([
    RequirePlatformAdmin(),
    Header('Cache-Control', 'no-store'),
    Post('platform-admin/incidents/:id/resolve'),
    __param(0, Req()),
    __param(1, Param('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", void 0)
], PlatformAdminController.prototype, "resolveIncident", null);
__decorate([
    RequirePlatformAdmin(),
    Header('Cache-Control', 'no-store'),
    Post('platform-admin/backups'),
    __param(0, Req()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], PlatformAdminController.prototype, "backup", null);
__decorate([
    Public(),
    Post('crash-reports'),
    __param(0, Req()),
    __param(1, Body()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", void 0)
], PlatformAdminController.prototype, "reportCrash", null);
PlatformAdminController = __decorate([
    Controller(),
    __param(0, Inject(ControlPlaneStore)),
    __param(1, Inject(BackupService)),
    __param(2, Inject(DiagnosticsService)),
    __metadata("design:paramtypes", [ControlPlaneStore, BackupService, DiagnosticsService])
], PlatformAdminController);
export { PlatformAdminController };
//# sourceMappingURL=platform-admin.controller.js.map