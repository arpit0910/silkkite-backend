import { type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Role } from '../contracts/index.js';
import type { Request } from 'express';
import { type AuthSessionUser } from './session.js';
import { ControlPlaneStore } from '../storage/control-plane-store.js';
export declare const PUBLIC_ROUTE_KEY = "pp_public_route";
export declare const REQUIRED_ROLE_KEY = "pp_required_role";
export declare const PLATFORM_ADMIN_KEY = "pp_platform_admin";
export declare const MFA_SETUP_KEY = "pp_mfa_setup";
export declare const AllowMfaSetup: () => import("@nestjs/common").CustomDecorator<string>;
export declare const RequirePlatformAdmin: () => import("@nestjs/common").CustomDecorator<string>;
export declare const Public: () => import("@nestjs/common").CustomDecorator<string>;
export declare const RequireRole: (role: Role) => import("@nestjs/common").CustomDecorator<string>;
export interface AuthedRequest extends Request {
    authUser: AuthSessionUser;
    requestId: string;
}
export declare class AuthRbacGuard implements CanActivate {
    private readonly reflector;
    private readonly store;
    constructor(reflector: Reflector, store: ControlPlaneStore);
    canActivate(context: ExecutionContext): Promise<boolean>;
}
