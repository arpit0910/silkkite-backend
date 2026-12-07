import { statfs } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { generateMfaSecret, matchTotpStep, openMfa, sealMfa, recoveryDigest } from '../auth/mfa.js';
import { signSessionToken } from '../auth/session.js';
import { BackupService } from '../services/backup.service.js';
import { DiagnosticsService } from '../services/diagnostics.service.js';
import { Body, Controller, Get, Header, HttpException, Inject, Param, Post, Query, Req } from '@nestjs/common';
import { z } from 'zod';
import { Public, RequirePlatformAdmin, AllowMfaSetup, type AuthedRequest } from '../auth/auth.guard.js';
import { newId } from '../auth/session.js';
import { ControlPlaneStore } from '../storage/control-plane-store.js';

const PageSchema = z.coerce.number().int().min(0).max(1_000_000).default(0);
const ReportSchema = z.object({
  errorName: z.enum(['Error', 'TypeError', 'ReferenceError', 'RangeError', 'SyntaxError', 'URIError', 'AggregateError']),
  location: z.enum(['/home', '/admin', '/docs/:token', '/', '/features', '/help', '/faq', '/api-security-testing', '/api-load-testing', '/api-mocking', '/other']),
  releaseId: z.string().regex(/^[A-Za-z0-9._-]{1,100}$/).optional(),
  frames: z.array(z.string().regex(/^[A-Za-z0-9_.-]{1,120}\.(?:[cm]?js|tsx?|jsx):\d{1,7}:\d{1,5}$/)).max(10).default([]),
}).strict();

@Controller()
export class PlatformAdminController {
  private readonly reportBuckets = new Map<string, { start: number; count: number }>();
  constructor(@Inject(ControlPlaneStore) private readonly store: ControlPlaneStore, @Inject(BackupService) private readonly backups: BackupService, @Inject(DiagnosticsService) private readonly diagnostics: DiagnosticsService) {}

  @RequirePlatformAdmin()
  @Header('Cache-Control', 'no-store')
  @AllowMfaSetup()
  @Get('platform-admin/me')
  me(@Req() req: AuthedRequest) {
    return { email: req.authUser.email, displayName: req.authUser.displayName, mfaEnabled: Boolean(this.store.sqlite.getAdminMfa(req.authUser.userId)?.secret), mfaVerified: req.authUser.platformMfa === true };
  }

  @RequirePlatformAdmin()
  @Header('Cache-Control', 'no-store')
  @Get('platform-admin/overview')
  overview() { return this.store.sqlite.getPlatformOverview(); }

  @RequirePlatformAdmin()
  @Header('Cache-Control', 'no-store')
  @Get('platform-admin/users')
  users(@Query('search') search: unknown, @Query('offset') offset: unknown) {
    return this.store.sqlite.listPlatformUsers(z.string().trim().max(200).default('').parse(search), PageSchema.parse(offset));
  }

  @RequirePlatformAdmin()
  @Header('Cache-Control', 'no-store')
  @Get('platform-admin/crashes')
  crashes(@Query('offset') offset: unknown) {
    return this.store.sqlite.listApplicationCrashes(PageSchema.parse(offset));
  }

  @RequirePlatformAdmin()
  @Header('Cache-Control', 'no-store')
  @AllowMfaSetup()
  @Post('platform-admin/mfa/setup')
  setupMfa(@Req() req: AuthedRequest) {
    if (this.store.sqlite.getAdminMfa(req.authUser.userId)?.secret) throw new HttpException({ message: 'MFA is already enabled.' }, 409);
    const secret = generateMfaSecret(); this.store.sqlite.setMfaPending(req.authUser.userId, sealMfa(secret, req.authUser.userId));
    this.store.sqlite.recordPlatformAudit(newId('audit'), req.authUser.userId, 'admin.mfa.setup');
    return { secret, uri: `otpauth://totp/SilkKite:${encodeURIComponent(req.authUser.email)}?secret=${secret}&issuer=SilkKite&algorithm=SHA1&digits=6&period=30` };
  }

  @RequirePlatformAdmin()
  @Header('Cache-Control', 'no-store')
  @AllowMfaSetup()
  @Post('platform-admin/mfa/confirm')
  confirmMfa(@Req() req: AuthedRequest, @Body() body: unknown) {
    const { code } = z.object({ code: z.string().regex(/^\d{6}$/) }).parse(body);
    const pending = this.store.sqlite.getAdminMfa(req.authUser.userId)?.pending;
    const step = pending ? matchTotpStep(openMfa(pending, req.authUser.userId), code) : null;
    if (!pending || step === null) throw new HttpException({ message: 'Enter the current code from your authenticator app.' }, 400);
    const recoveryCodes = Array.from({ length: 8 }, () => randomBytes(10).toString('hex').toUpperCase());
    if (!this.store.sqlite.confirmMfa(req.authUser.userId, pending, recoveryCodes.map(recoveryDigest), step)) throw new HttpException({ message: 'MFA setup changed. Start again.' }, 409);
    this.store.sqlite.recordPlatformAudit(newId('audit'), req.authUser.userId, 'admin.mfa.enabled');
    return { accessToken: signSessionToken({ ...req.authUser, platformMfa: true }), recoveryCodes };
  }

  @RequirePlatformAdmin()
  @Header('Cache-Control', 'no-store')
  @Get('platform-admin/health')
  async health() {
    this.store.sqlite.checkReadiness();
    const disk = await statfs(process.cwd());
    const monitors = this.store.sqlite.listWorkspaces().flatMap(ws => this.store.sqlite.listMonitors(ws.id));
    return { diskFreeBytes: disk.bavail * disk.bsize, email: this.store.sqlite.emailDeliveryHealth(), monitors: { total: monitors.length, running: monitors.filter(item => item.running).length, failed: monitors.filter(item => item.lastStatus === 'failed').length }, database: 'ready', process: this.diagnostics.snapshot(), backups: { lastSuccess: this.backups.lastSuccess, lastFailure: this.backups.lastFailure, files: await this.backups.list() } };
  }

  @RequirePlatformAdmin()
  @Header('Cache-Control', 'no-store')
  @Get('platform-admin/audit')
  audit(@Query('offset') offset: unknown) { return this.store.sqlite.listPlatformAudit(PageSchema.parse(offset)); }

  @RequirePlatformAdmin()
  @Header('Cache-Control', 'no-store')
  @Get('platform-admin/incidents')
  incidents(@Query('offset') offset: unknown) { return this.store.sqlite.listIncidents(PageSchema.parse(offset)); }

  @RequirePlatformAdmin()
  @Header('Cache-Control', 'no-store')
  @Post('platform-admin/incidents/:id/resolve')
  resolveIncident(@Req() req: AuthedRequest, @Param('id') id: string) {
    z.string().regex(/^[A-Za-z0-9_-]{1,80}$/).parse(id);
    const resolved = this.store.sqlite.resolveIncident(id);
    this.store.sqlite.recordPlatformAudit(newId('audit'), req.authUser.userId, 'incident.resolved', id);
    return { resolved };
  }

  @RequirePlatformAdmin()
  @Header('Cache-Control', 'no-store')
  @Post('platform-admin/backups')
  async backup(@Req() req: AuthedRequest) {
    const name = await this.backups.create();
    this.store.sqlite.recordPlatformAudit(newId('audit'), req.authUser.userId, 'backup.created', name);
    return { name };
  }

  @Public()
  @Post('crash-reports')
  reportCrash(@Req() req: AuthedRequest, @Body() body: unknown) {
    const report = ReportSchema.parse(body);
    const now = Date.now();
    for (const [key, value] of this.reportBuckets) if (now - value.start >= 60_000) this.reportBuckets.delete(key);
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
}
