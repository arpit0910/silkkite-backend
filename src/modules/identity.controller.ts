import { SidebarPreferencesPatchSchema } from '../contracts/sidebar-preferences.js';
import { validateExecutionTarget } from '../engines/request-engine/egress.js';
import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Headers,
  HttpCode,
  Header,
  Inject,
  NotFoundException,
  Param,
  Patch,
  Post,
  Put,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import type { Response } from 'express';
import { createHash, randomBytes } from 'node:crypto';
import { RoleSchema, type Role } from '../contracts/index.js';
import { z } from 'zod';
import { Public, RequireRole, type AuthedRequest } from '../auth/auth.guard.js';
import type { AccountEmailKind, EmailDetails } from '../auth/email-template.js';
import { AccountEmail } from '../auth/account-email.js';
import { isPlatformAdminEmail } from '../auth/platform-admin.js';
import { PasswordSchema } from '../auth/password-policy.js';
import { hashPassword, verifyPassword } from '../auth/password.js';
import { newId, signSessionToken } from '../auth/session.js';
import {
  buildAuthorizationUrl,
  exchangeAuthorizationCode,
  exchangeClientCredentials,
  generatePkcePair,
  refreshOAuth2Token,
} from '../engines/auth-engine/oauth2.js';
import { ControlPlaneStore } from '../storage/control-plane-store.js';

const DevLoginSchema = z.object({
  email: z.string().email(),
  displayName: z.string().min(1).max(120).optional(),
  organisationId: z.string().min(1).optional(),
  organisationName: z.string().min(1).max(120).optional(),
  role: RoleSchema.default('OWNER'),
});

const RegisterSchema = z.object({
  email: z.string().email(),
  password: PasswordSchema,
  displayName: z.string().min(1).max(120).optional(),
  teamName: z.string().min(1).max(120).optional(),
});

const PasswordLoginSchema = z.object({
  otp: z.string().max(40).optional(),
  email: z.string().email(),
  password: z.string().min(1),
  organisationId: z.string().min(1).optional(),
});

const ForgotPasswordSchema = z.object({
  email: z.string().email(),
});

const ResetPasswordSchema = z.object({
  token: z.string().min(1).max(256),
  newPassword: PasswordSchema,
});

const SwitchOrgSchema = z.object({
  organisationId: z.string().min(1),
});

const CreateOrgSchema = z.object({
  name: z.string().min(1).max(120),
});

const AddMemberSchema = z.object({
  email: z.string().email(),
  displayName: z.string().min(1).max(120),
  role: RoleSchema,
});

const CreateInviteSchema = z.object({
  email: z.string().email(),
  role: RoleSchema.default('EDITOR'),
});

const AcceptInviteSchema = z.object({
  token: z.string().min(1),
});

const OAuth2PkceStartSchema = z.object({
  authorizationUrl: z.string().url(),
  clientId: z.string().min(1),
  redirectUri: z.string().url(),
  scope: z.string().optional(),
});

const OAuth2PkceExchangeSchema = z.object({
  tokenUrl: z.string().url(),
  clientId: z.string().min(1),
  clientSecret: z.string().optional(),
  code: z.string().min(1),
  redirectUri: z.string().url(),
  state: z.string().min(1),
});

const OAuth2ClientCredsSchema = z.object({
  tokenUrl: z.string().url(),
  clientId: z.string().min(1),
  clientSecret: z.string().min(1),
  scope: z.string().optional(),
});

const OAuth2RefreshSchema = z.object({
  tokenUrl: z.string().url(),
  clientId: z.string().min(1),
  clientSecret: z.string().optional(),
  refreshToken: z.string().min(1),
  scope: z.string().optional(),
});

@Controller()
export class IdentityController {
  private readonly accountEmail = new AccountEmail();
  private readonly pkceStates = new Map<string, { codeVerifier: string; expiresAt: number }>();

  constructor(@Inject(ControlPlaneStore) private readonly store: ControlPlaneStore) {}

  private sessionIdFor(req: AuthedRequest): string {
    if (req.authUser.sid) return req.authUser.sid;
    const sid = newId('ses');
    this.store.sqlite.setActiveSession(req.authUser.userId, sid, req.headers?.['user-agent']?.slice(0, 120));
    return sid;
  }

  @Public()
  @Get('health/live')
  live() {
    return { status: 'ok', service: 'postpecker-backend', timestamp: new Date().toISOString() };
  }

  @Public()
  @Get('health/ready')
  ready() {
    this.store.sqlite.checkReadiness();
    return { status: 'ready', storage: 'sqlite' };
  }

  @Public()
  @Post('auth/dev-login')
  devLogin(@Req() req: AuthedRequest, @Body() rawBody: unknown) {
    if (process.env.AUTH_MODE === 'oidc' || process.env.NODE_ENV === 'production') {
      throw new ForbiddenException({
        code: 'DEV_LOGIN_DISABLED',
        message: 'Dev login is disabled when AUTH_MODE=oidc or NODE_ENV=production',
      });
    }
    const input = DevLoginSchema.parse(rawBody);
    const orgId = input.organisationId ?? 'org-default';
    const userId = `user-${Buffer.from(input.email).toString('hex').slice(0, 12)}`;
    const displayName = input.displayName ?? input.email.split('@')[0] ?? 'User';

    if (!this.store.organisations.has(orgId)) {
      this.store.ensureOrg(
        {
          id: orgId,
          name: input.organisationName ?? `Org ${orgId}`,
          slug: orgId,
          createdAt: new Date().toISOString(),
        },
        { userId, email: input.email, displayName, role: input.role },
      );
      this.store.sqlite.upsertWorkspace({
        id: `ws-${orgId}`,
        organisationId: orgId,
        projectId: `proj-${orgId}`,
        name: `${input.organisationName ?? orgId} Workspace`,
        visibility: 'team',
        defaultAuth: { type: 'none' },
        version: 1,
      });
    } else {
      const list = this.store.listMembers(orgId);
      if (!list.some((m) => m.userId === userId)) {
        list.push({
          id: newId('mem'),
          organisationId: orgId,
          userId,
          email: input.email,
          displayName,
          role: input.role,
          createdAt: new Date().toISOString(),
        });
        this.store.members.set(orgId, list);
        this.store.sqlite.upsertOrgMember(list[list.length - 1]!);
      }
    }

    const effectiveRole = this.store.getMemberRole(orgId, userId) ?? input.role;
    const sid = newId('ses');
    this.store.sqlite.setActiveSession(userId, sid, req.headers['user-agent']?.slice(0, 120));
    const token = signSessionToken({
      userId,
      email: input.email,
      displayName,
      organisationId: orgId,
      role: effectiveRole,
      sid,
    });

    return {
      accessToken: token,
      user: { userId, email: input.email, displayName, organisationId: orgId, role: effectiveRole },
    };
  }

  @Public()
  @Post('auth/register')
  async register(@Req() req: AuthedRequest, @Body() rawBody: unknown) {
    const input = RegisterSchema.parse(rawBody);
    const normalizedEmail = input.email.toLowerCase();
    if (isPlatformAdminEmail(normalizedEmail)) {
      throw new ForbiddenException({ code: 'ADMIN_EMAIL_RESERVED', message: 'This email is reserved for a platform administrator account. Contact the platform operator.' });
    }
    if (this.store.sqlite.findUserByEmail(normalizedEmail)) {
      throw new ConflictException({ code: 'EMAIL_EXISTS', message: 'An account with this email already exists' });
    }
    const userId = newId('usr');
    const displayName = input.displayName?.trim() || normalizedEmail.split('@')[0] || 'User';
    const createdAt = new Date().toISOString();
    this.store.sqlite.createUser({
      id: userId,
      email: normalizedEmail,
      displayName,
      passwordHash: hashPassword(input.password),
      createdAt,
    });

    const orgId = newId('org');
    const teamName = input.teamName?.trim() || `${displayName}'s Team`;
    this.store.ensureOrg(
      {
        id: orgId,
        name: teamName,
        slug: teamName.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
        createdAt,
      },
      { userId, email: normalizedEmail, displayName, role: 'OWNER' },
    );
    this.store.sqlite.upsertWorkspace({
      id: newId('ws'),
      organisationId: orgId,
      projectId: newId('proj'),
      name: 'My Workspace',
      visibility: 'team',
      defaultAuth: { type: 'none' },
      version: 1,
    });

    const sid = newId('ses');
    this.store.sqlite.setActiveSession(userId, sid, req.headers['user-agent']?.slice(0, 120));
    const accessToken = signSessionToken({
      userId,
      email: normalizedEmail,
      displayName,
      organisationId: orgId,
      role: 'OWNER',
      sid,
    });

    const verificationEmailSent = await this.sendAccountEmail(userId, normalizedEmail, 'verify');
    return {
      verificationEmailSent,
      accessToken,
      user: { userId, email: normalizedEmail, displayName, organisationId: orgId, role: 'OWNER' },
    };
  }

  @Public()
  @Post('auth/login')
  loginWithPassword(@Req() req: AuthedRequest, @Body() rawBody: unknown) {
    return this.createPasswordSession(req, rawBody);
  }

  @Public()
  @Post('platform-admin/login')
  platformAdminLogin(@Req() req: AuthedRequest, @Body() rawBody: unknown) {
    return this.createPasswordSession(req, rawBody, true);
  }

  private createPasswordSession(req: AuthedRequest, rawBody: unknown, platformAdmin = false) {
    const input = PasswordLoginSchema.parse(rawBody);
    const user = this.store.sqlite.findUserByEmail(input.email);
    if (!user || !verifyPassword(input.password, user.passwordHash)) {
      throw new UnauthorizedException({ code: 'INVALID_CREDENTIALS', message: 'Invalid email or password' });
    }

    if (platformAdmin && (!isPlatformAdminEmail(user.email) || !this.store.sqlite.isPlatformAdminSeeded(user.id) || !this.store.sqlite.isEmailVerified(user.id))) {
      throw new UnauthorizedException({ code: 'INVALID_ADMIN_CREDENTIALS', message: 'Sign in with a seeded account authorised for platform administration.' });
    }

    if (platformAdmin) this.store.sqlite.recordPlatformAudit(newId('audit'), user.id, 'admin.login.password');

    const userOrgs = this.findUserMemberships(user.id, user.email);
    let target = input.organisationId
      ? userOrgs.find((m) => m.organisationId === input.organisationId)
      : userOrgs[0];

    if (!target) {
      const orgId = newId('org');
      const teamName = `${user.displayName}'s Team`;
      this.store.ensureOrg(
        { id: orgId, name: teamName, slug: orgId, createdAt: new Date().toISOString() },
        { userId: user.id, email: user.email, displayName: user.displayName, role: 'OWNER' },
      );
      this.store.sqlite.upsertWorkspace({
        id: newId('ws'),
        organisationId: orgId,
        projectId: newId('proj'),
        name: 'My Workspace',
        visibility: 'team',
        defaultAuth: { type: 'none' },
        version: 1,
      });
      target = { organisationId: orgId, role: 'OWNER' };
    }

    const sid = newId('ses');
    this.store.sqlite.setActiveSession(user.id, sid, req.headers['user-agent']?.slice(0, 120));
    const accessToken = signSessionToken({
      userId: user.id,
      email: user.email,
      displayName: user.displayName,
      organisationId: target.organisationId,
      role: target.role,
      sid,
    });

    return {
      accessToken,
      user: {
        userId: user.id,
        email: user.email,
        displayName: user.displayName,
        organisationId: target.organisationId,
        role: target.role,
      },
    };
  }

  private async deliverEmail(email: string, kind: AccountEmailKind, token = '', details: EmailDetails = {}): Promise<boolean> {
    try {
      const sent = await this.accountEmail.send(email, kind, token, details);
      try { this.store.sqlite.recordEmailDelivery(kind, sent); } catch { /* Delivery itself remains authoritative if diagnostics fail. */ }
      if (!sent) console.warn(`[auth-email] ${kind} email not sent; check SMTP configuration and recipient acceptance.`);
      return sent;
    } catch {
      try { this.store.sqlite.recordEmailDelivery(kind, false); } catch { /* Do not interrupt recovery. */ }
      console.warn(`[auth-email] ${kind} email delivery failed; check SMTP configuration.`);
      return false;
    }
  }

  private async sendAccountEmail(userId: string, email: string, kind: 'reset' | 'verify'): Promise<boolean> {
    if (this.store.sqlite.emailRecentlyRequested(userId, kind, new Date(Date.now() - 60_000).toISOString())) return false;
    const rawToken = randomBytes(32).toString('base64url');
    const tokenHash = createHash('sha256').update(rawToken).digest('hex');
    const now = new Date().toISOString();
    const expiresAt = new Date(Date.now() + (kind === 'reset' ? 15 * 60_000 : 24 * 60 * 60_000)).toISOString();
    if (kind === 'reset') {
      this.store.sqlite.createPasswordReset({ id: newId('pwr'), userId, email, tokenHash, expiresAt, createdAt: now });
    } else {
      this.store.sqlite.createEmailVerification(userId, tokenHash, expiresAt, now);
    }
    return this.deliverEmail(email, kind, rawToken);
  }

  @Public()
  @Post('auth/resend-verification')
  async resendVerification(@Body() rawBody: unknown) {
    const { email } = ForgotPasswordSchema.parse(rawBody);
    const user = this.store.sqlite.findUserByEmail(email);
    if (user && !this.store.sqlite.isEmailVerified(user.id)) await this.sendAccountEmail(user.id, user.email, 'verify');
    return { ok: true, message: 'If your account needs verification, a verification link will be emailed. Please check your inbox and spam folder.' };
  }

  @Public()
  @Post('auth/verify-email')
  async verifyEmail(@Body() rawBody: unknown) {
    const { token } = z.object({ token: z.string().min(1).max(256) }).parse(rawBody);
    const email = this.store.sqlite.verifyEmail(createHash('sha256').update(token.trim()).digest('hex'), new Date().toISOString());
    if (!email) {
      throw new BadRequestException({ code: 'INVALID_VERIFICATION_TOKEN', message: 'This verification link has expired or was already used. Request a new link.' });
    }
    await this.deliverEmail(email, 'welcome');
    return { ok: true, message: 'Email verified. You can now sign in to SilkKite.' };
  }

  @Public()
  @Post('auth/forgot-password')
  async forgotPassword(@Body() rawBody: unknown) {
    const { email } = ForgotPasswordSchema.parse(rawBody);
    const user = this.store.sqlite.findUserByEmail(email);
    const response = { ok: true, message: 'If an account exists for that email, a password reset link will be emailed. Please check your inbox and spam folder.' };
    if (!user) return response;
    // Preserve local development without an SMTP server. Never expose tokens in production or with SMTP configured.
    if (process.env.NODE_ENV !== 'production' && !process.env.SMTP_HOST) {
      const rawToken = randomBytes(32).toString('base64url');
      const expiresAt = new Date(Date.now() + 15 * 60_000).toISOString();
      this.store.sqlite.createPasswordReset({ id: newId('pwr'), userId: user.id, email: user.email,
        tokenHash: createHash('sha256').update(rawToken).digest('hex'), expiresAt, createdAt: new Date().toISOString() });
      return { ...response, resetToken: rawToken, expiresAt };
    }
    await this.sendAccountEmail(user.id, user.email, 'reset');
    return response;
  }

  @Public()
  @Post('auth/reset-password')
  async resetPassword(@Body() rawBody: unknown) {
    const input = ResetPasswordSchema.parse(rawBody);
    const tokenHash = createHash('sha256').update(input.token.trim()).digest('hex');
    const nowIso = new Date().toISOString();
    const reset = this.store.sqlite.consumePasswordReset(tokenHash, nowIso, hashPassword(input.newPassword));
    if (!reset) {
      throw new BadRequestException({
        code: 'INVALID_RESET_TOKEN',
        message: 'Invalid or expired password reset token',
      });
    }

    await this.deliverEmail(reset.email, 'password-changed');
    return {
      ok: true,
      message: 'Password has been reset. You can now sign in with your new password.',
    };
  }

  @Post('auth/switch-org')
  switchOrganisation(@Req() req: AuthedRequest, @Body() rawBody: unknown) {
    const input = SwitchOrgSchema.parse(rawBody);
    const org = this.store.organisations.get(input.organisationId);
    if (!org) throw new NotFoundException({ code: 'ORG_NOT_FOUND', message: 'Team not found' });
    const members = this.store.listMembers(input.organisationId);
    const membership = members.find(
      (m) => m.userId === req.authUser.userId || m.email.toLowerCase() === req.authUser.email.toLowerCase(),
    );
    if (!membership) {
      throw new ForbiddenException({ code: 'NOT_A_MEMBER', message: 'You are not a member of this team' });
    }
    const accessToken = signSessionToken({
      userId: req.authUser.userId,
      email: req.authUser.email,
      displayName: req.authUser.displayName,
      organisationId: org.id,
      role: membership.role,
      sid: this.sessionIdFor(req),
    });
    return {
      accessToken,
      user: {
        userId: req.authUser.userId,
        email: req.authUser.email,
        displayName: req.authUser.displayName,
        organisationId: org.id,
        role: membership.role,
      },
    };
  }

  @Post('auth/logout')
  logout(@Req() req: AuthedRequest) {
    this.store.sqlite.clearActiveSession(req.authUser.userId);
    return { ok: true };
  }

  @Get('auth/tokens')
  listPersonalAccessTokens(@Req() req: AuthedRequest) {
    return {
      items: this.store.sqlite.listPersonalAccessTokens(req.authUser.userId, req.authUser.organisationId),
    };
  }

  @Post('auth/tokens')
  createPersonalAccessToken(@Req() req: AuthedRequest, @Body() rawBody: unknown) {
    const input = z
      .object({
        name: z.string().min(1).max(120),
        scopes: z.array(z.enum(['runs:execute', 'collections:read'])).min(1).max(2).default(['runs:execute', 'collections:read']),
        expiresInDays: z.number().int().min(1).max(365).nullable().optional(),
      })
      .parse(rawBody ?? {});

    const rawToken = `pp_pat_${randomBytes(24).toString('base64url')}`;
    const tokenHash = createHash('sha256').update(rawToken).digest('hex');
    const tokenPrefix = rawToken.slice(0, 14);
    const createdAt = new Date().toISOString();
    const expiresAt =
      input.expiresInDays && input.expiresInDays > 0
        ? new Date(Date.now() + input.expiresInDays * 24 * 60 * 60 * 1000).toISOString()
        : null;
    const id = newId('pat');

    this.store.sqlite.createPersonalAccessToken({
      id,
      userId: req.authUser.userId,
      organisationId: req.authUser.organisationId,
      name: input.name.trim(),
      tokenPrefix,
      tokenHash,
      scopes: input.scopes,
      expiresAt,
      createdAt,
    });

    return {
      id,
      name: input.name.trim(),
      tokenPrefix,
      token: rawToken,
      scopes: input.scopes,
      expiresAt,
      createdAt,
    };
  }

  @Delete('auth/tokens/:id')
  revokePersonalAccessToken(@Req() req: AuthedRequest, @Param('id') id: string) {
    const revoked = this.store.sqlite.revokePersonalAccessToken(
      id,
      req.authUser.userId,
      new Date().toISOString(),
    );
    return { revoked };
  }

  @Get('me')
  me(@Req() req: AuthedRequest) {
    return {
      user: req.authUser,
      organisation: this.store.organisations.get(req.authUser.organisationId) ?? null,
    };
  }

  @Get('me/sidebar-preferences')
  @Header('Cache-Control', 'private, no-store')
  getSidebarPreferences(@Req() req: AuthedRequest) {
    const { position, expandedByWorkspace } = this.store.sqlite.getSidebarPreferences(req.authUser.userId);
    return { position, expandedByWorkspace };
  }

  @Patch('me/sidebar-preferences')
  @Header('Cache-Control', 'private, no-store')
  patchSidebarPreferences(@Req() req: AuthedRequest, @Body() rawBody: unknown) {
    const { position, expandedByWorkspace } = this.updatePreferences(req, rawBody);
    return { position, expandedByWorkspace };
  }

  private updatePreferences(req: AuthedRequest, rawBody: unknown) {
    const patch = SidebarPreferencesPatchSchema.parse(rawBody);
    const workspaceIds = Object.keys(patch.expandedByWorkspace ?? {});
    const workspaces = workspaceIds.length ? this.store.sqlite.listWorkspaces() : [];
    for (const workspaceId of workspaceIds) {
      const workspace = workspaces.find(item => item.id === workspaceId);
      if (!workspace || !this.store.getMemberRole(workspace.organisationId, req.authUser.userId)) {
        throw new NotFoundException({ code: 'WORKSPACE_NOT_FOUND', message: 'Workspace not found' });
      }
    }
    return this.store.sqlite.patchSidebarPreferences(req.authUser.userId, patch);
  }

  // Some shared hosts reject PATCH before the request reaches Nest.
  @Post('me/sidebar-preferences')
  @HttpCode(200)
  @Header('Cache-Control', 'private, no-store')
  saveSidebarPreferences(@Req() req: AuthedRequest, @Body() rawBody: unknown) {
    return this.patchSidebarPreferences(req, rawBody);
  }

  @Get('me/preferences')
  @Header('Cache-Control', 'private, no-store')
  getPreferences(@Req() req: AuthedRequest) {
    return this.store.sqlite.getSidebarPreferences(req.authUser.userId);
  }

  @Post('me/preferences')
  @HttpCode(200)
  @Header('Cache-Control', 'private, no-store')
  savePreferences(@Req() req: AuthedRequest, @Body() rawBody: unknown) {
    return this.updatePreferences(req, rawBody);
  }

  @Get('organisations')
  listOrganisations(@Req() req: AuthedRequest) {
    const memberships = this.findUserMemberships(req.authUser.userId, req.authUser.email);
    const items = memberships
      .map((m) => this.store.organisations.get(m.organisationId))
      .filter((o): o is NonNullable<typeof o> => Boolean(o));
    if (items.length === 0) {
      const current = this.store.organisations.get(req.authUser.organisationId);
      if (current) items.push(current);
    }
    return { items };
  }

  @Post('organisations')
  createOrganisation(@Req() req: AuthedRequest, @Body() rawBody: unknown) {
    const input = CreateOrgSchema.parse(rawBody);
    const id = newId('org');
    const org = {
      id,
      name: input.name,
      slug: input.name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      createdAt: new Date().toISOString(),
    };
    this.store.ensureOrg(org, {
      userId: req.authUser.userId,
      email: req.authUser.email,
      displayName: req.authUser.displayName,
      role: 'OWNER',
    });
    const workspace = this.store.sqlite.upsertWorkspace({
      id: newId('ws'),
      organisationId: id,
      projectId: newId('proj'),
      name: `${input.name} Workspace`,
      visibility: 'team',
      defaultAuth: { type: 'none' },
      version: 1,
    });
    this.store.recordAudit({
      organisationId: id,
      actorId: req.authUser.userId,
      action: 'organisation.created',
      resourceType: 'organisation',
      resourceId: id,
      metadata: { name: org.name },
    });
    const accessToken = signSessionToken({
      userId: req.authUser.userId,
      email: req.authUser.email,
      displayName: req.authUser.displayName,
      organisationId: id,
      role: 'OWNER',
      sid: this.sessionIdFor(req),
    });
    return { ...org, workspace, accessToken };
  }

  @Get('organisations/:id/invitations')
  @RequireRole('ADMIN')
  listInvitations(@Req() req: AuthedRequest, @Param('id') id: string) {
    if (id !== req.authUser.organisationId) {
      throw new ForbiddenException({ code: 'CROSS_TENANT_DENIED', message: 'Cannot access invitations for another team' });
    }
    return { items: this.store.sqlite.listInvitations(id) };
  }

  @Post('organisations/:id/invitations')
  @RequireRole('ADMIN')
  async createInvitation(@Req() req: AuthedRequest, @Param('id') id: string, @Body() rawBody: unknown) {
    if (id !== req.authUser.organisationId) {
      throw new ForbiddenException({ code: 'CROSS_TENANT_DENIED', message: 'Cannot invite to another team' });
    }
    const input = CreateInviteSchema.parse(rawBody);
    const existing = this.store.listMembers(id).find(member => member.email.toLowerCase() === input.email.toLowerCase());
    this.assertMemberChange(req, id, existing, input.role);
    const inv = {
      id: newId('inv'),
      organisationId: id,
      email: input.email.toLowerCase(),
      role: input.role,
      token: `pp_inv_${randomBytes(12).toString('hex')}`,
      invitedBy: req.authUser.email,
      createdAt: new Date().toISOString(),
    };
    this.store.sqlite.transaction(() => {
      this.store.sqlite.deleteInvitationsForEmail(id, inv.email);
      this.store.sqlite.createInvitation(inv);
      if (existing) {
        this.store.sqlite.upsertOrgMember({ ...existing, role: input.role });
        this.store.sqlite.markInvitationAccepted(inv.id);
      }
    });
    if (existing) existing.role = input.role;
    this.store.recordAudit({
      organisationId: id,
      actorId: req.authUser.userId,
      action: existing ? 'member.role.updated' : 'invitation.created',
      resourceType: 'invitation',
      resourceId: inv.id,
      metadata: { email: inv.email, role: inv.role },
    });
    if (existing) return { ...inv, status: 'accepted', emailSent: false, memberUpdated: true };
    const emailSent = await this.deliverEmail(inv.email, 'invite', inv.token, { teamName: this.store.organisations.get(id)?.name, invitedBy: inv.invitedBy, role: inv.role });
    return { ...inv, status: 'pending', emailSent, memberUpdated: false };
  }

  @Post('organisations/:id/invitations/:inviteId/revoke')
  @RequireRole('ADMIN')
  revokeInvitationPost(@Req() req: AuthedRequest, @Param('id') id: string, @Param('inviteId') inviteId: string) {
    return this.revokeInvitation(req, id, inviteId);
  }

  @Delete('organisations/:id/invitations/:inviteId')
  @RequireRole('ADMIN')
  revokeInvitation(@Req() req: AuthedRequest, @Param('id') id: string, @Param('inviteId') inviteId: string) {
    if (id !== req.authUser.organisationId) {
      throw new ForbiddenException({ code: 'CROSS_TENANT_DENIED', message: 'Cannot revoke invitation for another team' });
    }
    return { deleted: this.store.sqlite.deleteInvitation(id, inviteId) };
  }

  @Post('oauth2/pkce/start')
  startOAuth2Pkce(@Body() rawBody: unknown) {
    const input = OAuth2PkceStartSchema.parse(rawBody);
    const { codeVerifier, codeChallenge, state } = generatePkcePair();
    this.pkceStates.set(state, { codeVerifier, expiresAt: Date.now() + 10 * 60 * 1000 });
    const authorizationUrl = buildAuthorizationUrl({
      authorizationUrl: input.authorizationUrl,
      clientId: input.clientId,
      redirectUri: input.redirectUri,
      scope: input.scope,
      state,
      codeChallenge,
    });
    return { authorizationUrl, state };
  }

  @Post('oauth2/pkce/exchange')
  async exchangeOAuth2Pkce(@Body() rawBody: unknown) {
    const input = OAuth2PkceExchangeSchema.parse(rawBody);
    await validateExecutionTarget(new URL(input.tokenUrl)).catch(() => { throw new BadRequestException('OAuth token endpoint is blocked by the execution policy. Use an endpoint reachable by the backend.'); });
    const pending = this.pkceStates.get(input.state);
    this.pkceStates.delete(input.state);
    if (!pending || pending.expiresAt < Date.now()) {
      throw new BadRequestException({ code: 'INVALID_OAUTH_STATE', message: 'OAuth2 state is invalid or expired' });
    }
    try {
      return await exchangeAuthorizationCode({
        tokenUrl: input.tokenUrl,
        clientId: input.clientId,
        clientSecret: input.clientSecret,
        code: input.code,
        redirectUri: input.redirectUri,
        codeVerifier: pending.codeVerifier,
      });
    } catch (err) {
      throw new BadRequestException({
        code: 'OAUTH2_EXCHANGE_FAILED',
        message: err instanceof Error ? err.message : 'OAuth2 authorization code exchange failed',
      });
    }
  }

  @Post('oauth2/client-credentials')
  async exchangeOAuth2ClientCreds(@Body() rawBody: unknown) {
    const input = OAuth2ClientCredsSchema.parse(rawBody);
    await validateExecutionTarget(new URL(input.tokenUrl)).catch(() => { throw new BadRequestException('OAuth token endpoint is blocked by the execution policy. Use an endpoint reachable by the backend.'); });
    try {
      return await exchangeClientCredentials(input);
    } catch (err) {
      throw new BadRequestException({
        code: 'OAUTH2_CLIENT_CREDENTIALS_FAILED',
        message: err instanceof Error ? err.message : 'OAuth2 client credentials failed',
      });
    }
  }

  @Post('oauth2/refresh')
  async refreshOAuth2(@Body() rawBody: unknown) {
    const input = OAuth2RefreshSchema.parse(rawBody);
    await validateExecutionTarget(new URL(input.tokenUrl)).catch(() => { throw new BadRequestException('OAuth token endpoint is blocked by the execution policy. Use an endpoint reachable by the backend.'); });
    try {
      return await refreshOAuth2Token(input);
    } catch (err) {
      throw new BadRequestException({
        code: 'OAUTH2_REFRESH_FAILED',
        message: err instanceof Error ? err.message : 'OAuth2 token refresh failed',
      });
    }
  }

  @Post('invitations/accept')
  acceptInvitation(@Req() req: AuthedRequest, @Body() rawBody: unknown) {
    const input = AcceptInviteSchema.parse(rawBody);
    const inv = this.store.sqlite.findInvitationByToken(input.token.trim());
    if (!inv) {
      throw new NotFoundException({ code: 'INVITE_NOT_FOUND', message: 'Invitation token is invalid' });
    }
    if (inv.status !== 'pending') {
      throw new BadRequestException({ code: 'INVITE_ALREADY_USED', message: 'Invitation has already been accepted' });
    }
    if (inv.email.toLowerCase() !== req.authUser.email.toLowerCase()) {
      throw new ForbiddenException({ code: 'INVITE_EMAIL_MISMATCH', message: 'Sign in using the email address this invitation was sent to.' });
    }
    const org = this.store.organisations.get(inv.organisationId);
    if (!org) {
      throw new NotFoundException({ code: 'ORG_NOT_FOUND', message: 'Team no longer exists' });
    }
    const list = this.store.listMembers(inv.organisationId);
    const existing = list.find(
      (m) => m.userId === req.authUser.userId || m.email.toLowerCase() === req.authUser.email.toLowerCase(),
    );
    let role = RoleSchema.parse(inv.role);
    if (role === 'OWNER' && !(this.store.sqlite.listOrgMembers().some(member => member.organisationId === inv.organisationId && member.email.toLowerCase() === inv.invitedBy.toLowerCase() && member.role === 'OWNER'))) throw new ForbiddenException({ code: 'OWNER_INVITATION_REQUIRED', message: 'Ask a current team owner to issue a new ownership invitation.' });
    if (existing) {
      if (existing.role === 'OWNER') role = 'OWNER';
      existing.userId = req.authUser.userId; existing.email = req.authUser.email; existing.displayName = req.authUser.displayName;
      existing.role = role;
    } else {
      list.push({
        id: newId('mem'),
        organisationId: inv.organisationId,
        userId: req.authUser.userId,
        email: req.authUser.email,
        displayName: req.authUser.displayName,
        role,
        createdAt: new Date().toISOString(),
      });
      this.store.members.set(inv.organisationId, list);
    }
    this.store.sqlite.upsertOrgMember(existing ?? list[list.length - 1]!);
    this.store.sqlite.markInvitationAccepted(inv.id);
    const accessToken = signSessionToken({
      userId: req.authUser.userId,
      email: req.authUser.email,
      displayName: req.authUser.displayName,
      organisationId: inv.organisationId,
      role,
      sid: this.sessionIdFor(req),
    });
    return {
      organisation: org,
      role,
      accessToken,
      user: {
        userId: req.authUser.userId,
        email: req.authUser.email,
        displayName: req.authUser.displayName,
        organisationId: inv.organisationId,
        role,
      },
    };
  }

  private findUserMemberships(userId: string, email: string): Array<{ organisationId: string; role: Role }> {
    const matches: Array<{ organisationId: string; role: Role }> = [];
    void email;
    for (const member of this.store.sqlite.listOrgMembers()) if (member.userId === userId) matches.push({ organisationId: member.organisationId, role: RoleSchema.parse(member.role) });
    return matches;
  }

  @Get('organisations/:id/members')
  listMembers(@Req() req: AuthedRequest, @Param('id') id: string) {
    if (id !== req.authUser.organisationId) return { items: [] };
    return { items: this.store.listMembers(id) };
  }

  @Post('organisations/:id/members')
  @RequireRole('ADMIN')
  addMember(@Req() req: AuthedRequest, @Param('id') id: string, @Body() rawBody: unknown) {
    if (id !== req.authUser.organisationId) throw new ForbiddenException({ code: 'CROSS_TENANT_DENIED', message: 'Cross-tenant membership modification denied' });
    const input = AddMemberSchema.parse(rawBody);
    const registered = this.store.sqlite.findUserByEmail(input.email);
    if (!registered) throw new BadRequestException({ code: 'INVITATION_REQUIRED', message: 'This email does not have an account yet. Send a team invitation instead.' });
    const userId = registered.id;
    const list = this.store.listMembers(id);
    const existing = list.find((m) => m.userId === userId);
    this.assertMemberChange(req, id, existing, input.role);
    if (existing) {
      this.store.sqlite.upsertOrgMember({ ...existing, role: input.role });
      existing.role = input.role;
      return existing;
    }
    const member = {
      id: newId('mem'),
      organisationId: id,
      userId,
      email: input.email,
      displayName: input.displayName,
      role: input.role,
      createdAt: new Date().toISOString(),
    };
    list.push(member);
    this.store.members.set(id, list);
    this.store.sqlite.upsertOrgMember(member);
    this.store.recordAudit({
      organisationId: id,
      actorId: req.authUser.userId,
      action: 'member.added',
      resourceType: 'membership',
      resourceId: member.id,
      metadata: { role: member.role },
    });
    return member;
  }

  @Post('organisations/:id/members/:memberId/update')
  @RequireRole('ADMIN')
  updateMemberRolePost(@Req() req: AuthedRequest, @Param('id') id: string, @Param('memberId') memberId: string, @Body() rawBody: unknown) {
    return this.updateMemberRole(req, id, memberId, rawBody);
  }

  @Patch('organisations/:id/members/:memberId')
  @RequireRole('ADMIN')
  updateMemberRole(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Param('memberId') memberId: string,
    @Body() rawBody: unknown,
  ) {
    if (id !== req.authUser.organisationId) throw new ForbiddenException({ code: 'CROSS_TENANT_DENIED', message: 'Cross-tenant membership modification denied' });
    const role = RoleSchema.parse((rawBody as { role?: unknown })?.role);
    const list = this.store.listMembers(id);
    const found = list.find((m) => m.id === memberId);
    if (!found) return { updated: false };
    this.assertMemberChange(req, id, found, role);
    this.store.sqlite.transaction(() => {
      this.store.sqlite.upsertOrgMember({ ...found, role });
      this.store.sqlite.deleteInvitationsForEmail(id, found.email, true);
    });
    found.role = role;
    return found;
  }

  @Post('organisations/:id/members/:memberId/remove')
  @RequireRole('ADMIN')
  removeMemberPost(@Req() req: AuthedRequest, @Param('id') id: string, @Param('memberId') memberId: string) {
    return this.removeMember(req, id, memberId);
  }

  @Delete('organisations/:id/members/:memberId')
  @RequireRole('ADMIN')
  removeMember(@Req() req: AuthedRequest, @Param('id') id: string, @Param('memberId') memberId: string) {
    if (id !== req.authUser.organisationId) throw new ForbiddenException({ code: 'CROSS_TENANT_DENIED', message: 'Cross-tenant membership modification denied' });
    const list = this.store.listMembers(id);
    const found = list.find(member => member.id === memberId);
    if (!found) return { deleted: false };
    this.assertMemberChange(req, id, found, null);
    this.store.sqlite.transaction(() => {
      this.store.sqlite.deleteOrgMember(id, memberId);
      this.store.sqlite.deleteInvitationsForEmail(id, found.email);
    });
    this.store.members.set(id, list.filter((m) => m.id !== memberId));
    return { deleted: true };
  }

  private assertMemberChange(req: AuthedRequest, organisationId: string, member: { userId: string; role: Role } | undefined, nextRole: Role | null) {
    if ((member?.role === 'OWNER' || nextRole === 'OWNER') && req.authUser.role !== 'OWNER') throw new ForbiddenException({ code: 'OWNER_REQUIRED', message: 'Only a team owner can manage ownership.' });
    if (member?.role === 'OWNER' && nextRole !== 'OWNER' && (this.store.listMembers(organisationId)).filter(item => item.role === 'OWNER').length <= 1) throw new ConflictException({ code: 'LAST_OWNER_REQUIRED', message: 'Add another owner before removing or changing the last owner.' });
  }

  @Get('audit')
  @RequireRole('ADMIN')
  listAudit(@Req() req: AuthedRequest) {
    return { items: this.store.sqlite.listOrganisationAudit(req.authUser.organisationId) };
  }

  // --- P8-04: SAML 2.0 SSO & SCIM 2.0 Directory Provisioning ---
  @Get('organisations/:id/sso-scim')
  @RequireRole('ADMIN')
  getSsoScimConfig(@Req() req: AuthedRequest, @Param('id') id: string) {
    if (id !== req.authUser.organisationId) {
      throw new ForbiddenException({ code: 'CROSS_TENANT_DENIED', message: 'Cross-tenant access denied' });
    }
    const existing = this.store.sqlite.getOrgSsoScim(id) ?? {};
    return {
      samlEnabled: false,
      idpEntityId: String(existing.idpEntityId ?? ''),
      idpSsoUrl: String(existing.idpSsoUrl ?? ''),
      idpCertPem: String(existing.idpCertPem ?? ''),
      defaultRole: String(existing.defaultRole ?? 'VIEWER'),
      groupRoleMap: (existing.groupRoleMap as Record<string, string>) ?? {},
      scimEnabled: Boolean(existing.scimEnabled),
      scimBearerToken: existing.scimBearerToken ? String(existing.scimBearerToken) : '',
      spEntityId: `silkkite:sp:${id}`,
      acsUrl: `/api/v1/auth/saml/acs/${id}`,
      metadataUrl: `/api/v1/auth/saml/metadata/${id}`,
      scimBaseUrl: `/api/v1/scim/v2`,
      scimGroups: this.store.sqlite.listScimGroups(id),
    };
  }

  @Put('organisations/:id/sso-scim')
  @RequireRole('ADMIN')
  updateSsoScimConfig(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() rawBody: unknown,
  ) {
    if (id !== req.authUser.organisationId) {
      throw new ForbiddenException({ code: 'CROSS_TENANT_DENIED', message: 'Cross-tenant access denied' });
    }
    const body = z
      .object({
        samlEnabled: z.boolean().default(false),
        idpEntityId: z.string().default(''),
        idpSsoUrl: z.string().default(''),
        idpCertPem: z.string().default(''),
        defaultRole: RoleSchema.default('VIEWER'),
        groupRoleMap: z.record(z.string(), RoleSchema).default({}),
        scimEnabled: z.boolean().default(false),
        rotateScimToken: z.boolean().optional(),
      })
      .parse(rawBody);
    if (body.samlEnabled) throw new BadRequestException({ code: 'SAML_UNAVAILABLE', message: 'SAML sign-in is unavailable. Keep it disabled and use email/password or OIDC.' });
    const prev = this.store.sqlite.getOrgSsoScim(id) ?? {};
    let scimBearerToken = typeof prev.scimBearerToken === 'string' ? prev.scimBearerToken : '';
    if ((body.scimEnabled && !scimBearerToken) || body.rotateScimToken) {
      scimBearerToken = `sk_scim_${randomBytes(18).toString('hex')}`;
    }
    const nextConfig = {
      samlEnabled: body.samlEnabled,
      idpEntityId: body.idpEntityId,
      idpSsoUrl: body.idpSsoUrl,
      idpCertPem: body.idpCertPem,
      defaultRole: body.defaultRole,
      groupRoleMap: body.groupRoleMap,
      scimEnabled: body.scimEnabled,
      scimBearerToken,
    };
    this.store.sqlite.upsertOrgSsoScim(id, nextConfig);
    return {
      ...nextConfig,
      spEntityId: `silkkite:sp:${id}`,
      acsUrl: `/api/v1/auth/saml/acs/${id}`,
      metadataUrl: `/api/v1/auth/saml/metadata/${id}`,
      scimBaseUrl: `/api/v1/scim/v2`,
      scimGroups: this.store.sqlite.listScimGroups(id),
    };
  }

  @Public()
  @Get('auth/saml/metadata/:orgId')
  getSamlMetadata(@Param('orgId') orgId: string, @Res() res: Response) {
    const entityId = `silkkite:sp:${orgId}`;
    const acsUrl = `/api/v1/auth/saml/acs/${orgId}`;
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<md:EntityDescriptor xmlns:md="urn:oasis:names:tc:SAML:2.0:metadata" entityID="${entityId}">
  <md:SPSSODescriptor AuthnRequestsSigned="false" WantAssertionsSigned="true" protocolSupportEnumeration="urn:oasis:names:tc:SAML:2.0:protocol">
    <md:NameIDFormat>urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress</md:NameIDFormat>
    <md:AssertionConsumerService Binding="urn:oasis:names:tc:SAML:2.0:bindings:HTTP-POST" Location="${acsUrl}" index="1" isDefault="true"/>
  </md:SPSSODescriptor>
</md:EntityDescriptor>`;
    res.setHeader('Content-Type', 'application/samlmetadata+xml');
    res.send(xml);
  }

  @Public()
  @Get('auth/saml/lookup')
  lookupSamlOrg(@Req() req: AuthedRequest) {
    const orgId = (req.query?.orgId as string | undefined)?.trim() || 'org-default';
    const cfg = this.store.sqlite.getOrgSsoScim(orgId);
    return {
      orgId,
      samlEnabled: false,
      idpSsoUrl: String(cfg?.idpSsoUrl ?? ''),
      acsUrl: `/api/v1/auth/saml/acs/${orgId}`,
      metadataUrl: `/api/v1/auth/saml/metadata/${orgId}`,
    };
  }

  @Public()
  @Post('auth/saml/acs/:orgId')
  handleSamlAcs() {
    throw new ForbiddenException({ code: 'SAML_UNAVAILABLE', message: 'SAML sign-in is unavailable pending a complete assertion verifier. Sign in with email and password, or contact your administrator about OIDC.' });
  }

  private resolveScimOrg(authorizationHeader?: string): string {
    const token = authorizationHeader?.replace(/^Bearer\s+/i, '').trim() ?? '';
    if (!token) {
      throw new UnauthorizedException({ code: 'SCIM_AUTH_REQUIRED', message: 'SCIM Bearer token required' });
    }
    const match = this.store.sqlite.findOrgByScimToken(token);
    if (!match) {
      throw new UnauthorizedException({ code: 'INVALID_SCIM_TOKEN', message: 'Invalid or disabled SCIM token' });
    }
    return match.organisationId;
  }

  @Public()
  @Get('scim/v2/Users')
  scimListUsers(@Headers('authorization') authHeader?: string) {
    const orgId = this.resolveScimOrg(authHeader);
    const members = this.store.listMembers(orgId);
    return {
      schemas: ['urn:ietf:params:scim:api:messages:2.0:ListResponse'],
      totalResults: members.length,
      Resources: members.map((m) => ({
        schemas: ['urn:ietf:params:scim:schemas:core:2.0:User'],
        id: m.userId,
        userName: m.email,
        displayName: m.displayName,
        active: true,
        emails: [{ value: m.email, primary: true }],
        roles: [{ value: m.role }],
      })),
    };
  }

  private assertScimMemberChange(member: { role: Role } | undefined, nextRole: Role | null) {
    if (member?.role === 'OWNER' || nextRole === 'OWNER') throw new ForbiddenException({ code: 'SCIM_OWNER_PROTECTED', message: 'Manage team ownership through authenticated team settings. SCIM cannot grant, change or remove owners.' });
  }

  @Public()
  @Post('scim/v2/Users')
  scimCreateUser(@Headers('authorization') authHeader: string | undefined, @Body() rawBody: unknown) {
    const orgId = this.resolveScimOrg(authHeader);
    const body = z
      .object({
        userName: z.string().email(),
        displayName: z.string().optional(),
        active: z.boolean().default(true),
        roles: z.array(z.object({ value: RoleSchema })).optional(),
      })
      .parse(rawBody);
    const email = body.userName.toLowerCase();
    const displayName = body.displayName || email.split('@')[0]!;
    const role: Role = body.roles?.[0]?.value ?? 'VIEWER';
    this.assertScimMemberChange(undefined, role);
    let user = this.store.sqlite.findUserByEmail(email);
    if (!user) {
      user = {
        id: newId('usr'),
        email,
        displayName,
        passwordHash: hashPassword(randomBytes(24).toString('hex')),
        createdAt: new Date().toISOString(),
      };
      this.store.sqlite.createUser(user);
    }
    const list = this.store.listMembers(orgId);
    let member = list.find((m) => m.userId === user.id);
    this.assertScimMemberChange(member, role);
    if (!body.active) { if (member) this.store.sqlite.deleteOrgMember(orgId, member.id); this.store.members.set(orgId, list.filter(item => item.userId !== user.id)); return { id: user.id, userName: email, active: false }; }
    if (!member) {
      member = {
        id: newId('mem'),
        organisationId: orgId,
        userId: user.id,
        email,
        displayName,
        role,
        createdAt: new Date().toISOString(),
      };
      list.push(member);
      this.store.members.set(orgId, list);
    } else {
      member.role = role;
      member.displayName = displayName;
    }
    this.store.sqlite.upsertOrgMember(member);
    return {
      schemas: ['urn:ietf:params:scim:schemas:core:2.0:User'],
      id: user.id,
      userName: email,
      displayName,
      active: body.active,
      roles: [{ value: role }],
    };
  }

  @Public()
  @Patch('scim/v2/Users/:id')
  scimUpdateUser(
    @Headers('authorization') authHeader: string | undefined,
    @Param('id') userId: string,
    @Body() rawBody: unknown,
  ) {
    const orgId = this.resolveScimOrg(authHeader);
    const list = this.store.listMembers(orgId);
    const member = list.find((m) => m.userId === userId);
    if (!member) throw new NotFoundException({ code: 'SCIM_USER_NOT_FOUND', message: 'SCIM user not found' });
    const body = z.object({ displayName: z.string().min(1).max(120).optional(), active: z.boolean().optional(), roles: z.array(z.object({ value: RoleSchema })).max(5).optional() }).parse(rawBody);
    this.assertScimMemberChange(member, body.active === false ? null : body.roles?.[0]?.value ?? member.role);
    if (body.active === false) {
      this.store.sqlite.deleteOrgMember(orgId, member.id);
      this.store.members.set(orgId, list.filter((m) => m.userId !== userId));
      return { id: userId, active: false };
    }
    if (body.displayName) member.displayName = body.displayName;
    if (body.roles?.[0]?.value) member.role = RoleSchema.parse(body.roles[0].value);
    this.store.sqlite.upsertOrgMember(member);
    return {
      schemas: ['urn:ietf:params:scim:schemas:core:2.0:User'],
      id: member.userId,
      userName: member.email,
      displayName: member.displayName,
      active: true,
      roles: [{ value: member.role }],
    };
  }

  @Public()
  @Delete('scim/v2/Users/:id')
  scimDeleteUser(@Headers('authorization') authHeader: string | undefined, @Param('id') userId: string) {
    const orgId = this.resolveScimOrg(authHeader);
    const list = this.store.listMembers(orgId);
    const member = list.find(item => item.userId === userId);
    this.assertScimMemberChange(member, null);
    if (member) this.store.sqlite.deleteOrgMember(orgId, member.id);
    this.store.members.set(orgId, list.filter((m) => m.userId !== userId));
    return { deleted: true };
  }

  @Public()
  @Get('scim/v2/Groups')
  scimListGroups(@Headers('authorization') authHeader?: string) {
    const orgId = this.resolveScimOrg(authHeader);
    const groups = this.store.sqlite.listScimGroups(orgId);
    return {
      schemas: ['urn:ietf:params:scim:api:messages:2.0:ListResponse'],
      totalResults: groups.length,
      Resources: groups.map((g) => ({
        schemas: ['urn:ietf:params:scim:schemas:core:2.0:Group'],
        id: g.id,
        displayName: g.displayName,
        role: g.role,
        members: g.memberUserIds.map((uid) => ({ value: uid })),
      })),
    };
  }

  @Public()
  @Post('scim/v2/Groups')
  scimCreateGroup(@Headers('authorization') authHeader: string | undefined, @Body() rawBody: unknown) {
    const orgId = this.resolveScimOrg(authHeader);
    const body = z
      .object({
        displayName: z.string().min(1),
        role: RoleSchema.default('VIEWER'),
        members: z.array(z.object({ value: z.string() })).default([]),
      })
      .parse(rawBody);
    const memberUserIds = body.members.map((m) => m.value);
    this.assertScimMemberChange(undefined, body.role);
    for (const member of this.store.listMembers(orgId)) if (memberUserIds.includes(member.userId)) this.assertScimMemberChange(member, body.role);
    const group = this.store.sqlite.upsertScimGroup({
      id: newId('scimgrp'),
      organisationId: orgId,
      displayName: body.displayName,
      role: body.role,
      memberUserIds,
      createdAt: new Date().toISOString(),
    });
    // Automated RBAC role sync for group members
    const orgMembers = this.store.listMembers(orgId);
    for (const uid of memberUserIds) {
      const m = orgMembers.find((item) => item.userId === uid);
      if (m) {
        m.role = body.role;
        this.store.sqlite.upsertOrgMember(m);
      }
    }
    return {
      schemas: ['urn:ietf:params:scim:schemas:core:2.0:Group'],
      id: group.id,
      displayName: group.displayName,
      role: group.role,
      members: group.memberUserIds.map((uid) => ({ value: uid })),
    };
  }

  @Public()
  @Delete('scim/v2/Groups/:id')
  scimDeleteGroup(@Headers('authorization') authHeader: string | undefined, @Param('id') id: string) {
    const orgId = this.resolveScimOrg(authHeader);
    return { deleted: this.store.sqlite.deleteScimGroup(orgId, id) };
  }
}
