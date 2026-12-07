import { isPlatformAdminEmail } from './platform-admin.js';
import { createHash } from 'node:crypto';
import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  SetMetadata,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Role } from '../contracts/index.js';
import type { Request } from 'express';
import { type AuthSessionUser, hasMinimumRole, verifySessionToken } from './session.js';
import { verifyOidcAccessToken } from './oidc.js';
import { ControlPlaneStore } from '../storage/control-plane-store.js';

export const PUBLIC_ROUTE_KEY = 'pp_public_route';
export const REQUIRED_ROLE_KEY = 'pp_required_role';

export const PLATFORM_ADMIN_KEY = 'pp_platform_admin';
export const MFA_SETUP_KEY = 'pp_mfa_setup';
export const AllowMfaSetup = () => SetMetadata(MFA_SETUP_KEY, true);
export const RequirePlatformAdmin = () => SetMetadata(PLATFORM_ADMIN_KEY, true);

export const Public = () => SetMetadata(PUBLIC_ROUTE_KEY, true);
export const RequireRole = (role: Role) => SetMetadata(REQUIRED_ROLE_KEY, role);

export interface AuthedRequest extends Request {
  authUser: AuthSessionUser;
  requestId: string;
}

@Injectable()
export class AuthRbacGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(ControlPlaneStore) private readonly store: ControlPlaneStore,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(PUBLIC_ROUTE_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const req = context.switchToHttp().getRequest<AuthedRequest>();
    const authHeader = req.headers.authorization;
    let user: AuthSessionUser | null = null;

    if (authHeader?.startsWith('Bearer ')) {
      const rawToken = authHeader.slice('Bearer '.length).trim();
      if (rawToken.startsWith('pp_pat_')) {
        const tokenHash = createHash('sha256').update(rawToken).digest('hex');
        const nowIso = new Date().toISOString();
        const pat = this.store.sqlite.findValidPersonalAccessTokenByHash(tokenHash, nowIso);
        if (!pat) {
          throw new UnauthorizedException({
            code: 'INVALID_PAT',
            message: 'Personal access token is invalid, expired, or revoked',
          });
        }
        const member = (this.store.members.get(pat.organisationId) ?? []).find((m) => m.userId === pat.userId);
        const dbUser = this.store.sqlite.findUserById(pat.userId);
        if (!member && !dbUser) {
          throw new UnauthorizedException({
            code: 'INVALID_PAT',
            message: 'Personal access token owner not found',
          });
        }
        this.store.sqlite.touchPersonalAccessToken(pat.id, nowIso);
        user = {
          userId: pat.userId,
          email: member?.email ?? dbUser!.email,
          displayName: member?.displayName ?? dbUser!.displayName,
          organisationId: pat.organisationId,
          role: member?.role ?? 'VIEWER',
        };
      } else {
        user =
          process.env.AUTH_MODE === 'oidc'
            ? (await verifyOidcAccessToken(rawToken)) ?? verifySessionToken(rawToken)
            : verifySessionToken(rawToken);
        if (!user) {
          throw new UnauthorizedException({
            code: 'INVALID_TOKEN',
            message: 'Bearer session token is invalid or expired',
          });
        }
        if (user.sid && process.env.SINGLE_DEVICE_SESSION !== 'false') {
          const activeSession = this.store.sqlite.getActiveSession(user.userId);
          if (!activeSession || activeSession.sessionId !== user.sid) {
            throw new UnauthorizedException({
              code: 'SESSION_REVOKED',
              message: 'Signed in on another device or session was signed out.',
            });
          }
        }
      }
    } else if (
      process.env.AUTH_MODE !== 'oidc' &&
      process.env.NODE_ENV !== 'production' &&
      process.env.REQUIRE_AUTH !== 'true' &&
      req.headers['x-dev-user'] === undefined
    ) {
      user = {
        userId: 'user-local-owner',
        email: 'owner@postpecker.local',
        displayName: 'Local Owner',
        organisationId: 'org-default',
        role: 'OWNER',
      };
    } else {
      throw new UnauthorizedException({
        code: 'AUTH_REQUIRED',
        message: 'Authentication required',
      });
    }

    const platformAdmin = this.reflector.getAllAndOverride<boolean>(PLATFORM_ADMIN_KEY, [context.getHandler(), context.getClass()]);
    if (platformAdmin) {
      // Only first-party password sessions qualify; PATs, dev identities and external claims do not.
      const session = authHeader?.startsWith('Bearer ') ? verifySessionToken(authHeader.slice(7).trim()) : null;
      const dbUser = session ? this.store.sqlite.findUserById(session.userId) : null;
      if (!session?.sid || !dbUser || session.userId !== user.userId ||
          this.store.sqlite.getActiveSession(dbUser.id)?.sessionId !== session.sid ||
          !isPlatformAdminEmail(dbUser.email) || !this.store.sqlite.isPlatformAdminSeeded(dbUser.id) || !this.store.sqlite.isEmailVerified(dbUser.id)) {
        throw new ForbiddenException({ code: 'PLATFORM_ADMIN_REQUIRED', message: 'This account does not have platform administrator access.' });
      }
      const setup = this.reflector.getAllAndOverride<boolean>(MFA_SETUP_KEY, [context.getHandler(), context.getClass()]);
      const mfa = this.store.sqlite.getAdminMfa(dbUser.id);
      if (!setup && (!mfa?.secret || !session.platformMfa)) throw new ForbiddenException({ code: 'ADMIN_MFA_REQUIRED', message: 'Complete administrator multi-factor authentication before accessing platform data.' });
    }

    let memberRole = this.store.getMemberRole(user.organisationId, user.userId);
    if (!memberRole) {
      const dbUser = this.store.sqlite.findUserByEmail(user.email);
      const hasOrgWorkspace =
        dbUser &&
        dbUser.id === user.userId &&
        this.store.sqlite.listWorkspaces().some((w) => w.organisationId === user.organisationId);
      if (hasOrgWorkspace) {
        this.store.ensureOrg(
          {
            id: user.organisationId,
            name: `${user.displayName}'s Team`,
            slug: user.organisationId,
            createdAt: dbUser.createdAt,
          },
          { userId: user.userId, email: user.email, displayName: user.displayName, role: user.role },
        );
        memberRole = user.role;
      }
    }
    if (!memberRole) {
      throw new ForbiddenException({
        code: 'ORG_MEMBERSHIP_REQUIRED',
        message: 'User is not an active member of this organisation',
      });
    }

    req.authUser = { ...user, role: memberRole };

    const requiredRole = this.reflector.getAllAndOverride<Role>(REQUIRED_ROLE_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (requiredRole && !hasMinimumRole(memberRole, requiredRole)) {
      throw new ForbiddenException({
        code: 'INSUFFICIENT_ROLE',
        message: `Requires ${requiredRole} role or higher`,
      });
    }

    return true;
  }
}
