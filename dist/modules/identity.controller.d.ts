import type { Response } from 'express';
import { type AuthedRequest } from '../auth/auth.guard.js';
import { ControlPlaneStore } from '../storage/control-plane-store.js';
export declare class IdentityController {
    private readonly store;
    private readonly accountEmail;
    private readonly pkceStates;
    constructor(store: ControlPlaneStore);
    private sessionIdFor;
    live(): {
        status: string;
        service: string;
        timestamp: string;
    };
    ready(): {
        status: string;
        storage: string;
    };
    devLogin(req: AuthedRequest, rawBody: unknown): {
        accessToken: string;
        user: {
            userId: string;
            email: string;
            displayName: string;
            organisationId: string;
            role: "OWNER" | "ADMIN" | "EDITOR" | "TESTER" | "VIEWER";
        };
    };
    register(req: AuthedRequest, rawBody: unknown): Promise<{
        verificationEmailSent: boolean;
        accessToken: string;
        user: {
            userId: string;
            email: string;
            displayName: string;
            organisationId: string;
            role: string;
        };
    }>;
    loginWithPassword(req: AuthedRequest, rawBody: unknown): {
        accessToken: string;
        user: {
            userId: string;
            email: string;
            displayName: string;
            organisationId: string;
            role: "OWNER" | "ADMIN" | "EDITOR" | "TESTER" | "VIEWER";
        };
    };
    platformAdminLogin(req: AuthedRequest, rawBody: unknown): {
        accessToken: string;
        user: {
            userId: string;
            email: string;
            displayName: string;
            organisationId: string;
            role: "OWNER" | "ADMIN" | "EDITOR" | "TESTER" | "VIEWER";
        };
    };
    private createPasswordSession;
    private deliverEmail;
    private sendAccountEmail;
    resendVerification(rawBody: unknown): Promise<{
        ok: boolean;
        message: string;
    }>;
    verifyEmail(rawBody: unknown): Promise<{
        ok: boolean;
        message: string;
    }>;
    forgotPassword(rawBody: unknown): Promise<{
        ok: boolean;
        message: string;
    } | {
        resetToken: string;
        expiresAt: string;
        ok: boolean;
        message: string;
    }>;
    resetPassword(rawBody: unknown): Promise<{
        ok: boolean;
        message: string;
    }>;
    switchOrganisation(req: AuthedRequest, rawBody: unknown): {
        accessToken: string;
        user: {
            userId: string;
            email: string;
            displayName: string;
            organisationId: string;
            role: "OWNER" | "ADMIN" | "EDITOR" | "TESTER" | "VIEWER";
        };
    };
    logout(req: AuthedRequest): {
        ok: boolean;
    };
    listPersonalAccessTokens(req: AuthedRequest): {
        items: {
            id: string;
            name: string;
            tokenPrefix: string;
            scopes: string[];
            expiresAt: string | null;
            lastUsedAt: string | null;
            createdAt: string;
            revokedAt: string | null;
        }[];
    };
    createPersonalAccessToken(req: AuthedRequest, rawBody: unknown): {
        id: string;
        name: string;
        tokenPrefix: string;
        token: string;
        scopes: ("collections:read" | "runs:execute")[];
        expiresAt: string | null;
        createdAt: string;
    };
    revokePersonalAccessToken(req: AuthedRequest, id: string): {
        revoked: boolean;
    };
    me(req: AuthedRequest): {
        user: import("../auth/session.js").AuthSessionUser;
        organisation: import("../auth/session.js").OrganisationRecord | null;
    };
    getSidebarPreferences(req: AuthedRequest): {
        position: "left" | "right";
        expandedByWorkspace: Record<string, Record<string, boolean>>;
    };
    patchSidebarPreferences(req: AuthedRequest, rawBody: unknown): {
        position: "left" | "right";
        expandedByWorkspace: Record<string, Record<string, boolean>>;
    };
    private updatePreferences;
    saveSidebarPreferences(req: AuthedRequest, rawBody: unknown): {
        position: "left" | "right";
        expandedByWorkspace: Record<string, Record<string, boolean>>;
    };
    getPreferences(req: AuthedRequest): {
        position: "left" | "right";
        theme: "light" | "dark" | "system";
        density: "compact" | "comfortable";
        responseLayout: "split" | "right" | "stacked";
        expandedByWorkspace: Record<string, Record<string, boolean>>;
    };
    savePreferences(req: AuthedRequest, rawBody: unknown): {
        position: "left" | "right";
        theme: "light" | "dark" | "system";
        density: "compact" | "comfortable";
        responseLayout: "split" | "right" | "stacked";
        expandedByWorkspace: Record<string, Record<string, boolean>>;
    };
    listOrganisations(req: AuthedRequest): {
        items: import("../auth/session.js").OrganisationRecord[];
    };
    createOrganisation(req: AuthedRequest, rawBody: unknown): {
        workspace: {
            id: string;
            organisationId: string;
            projectId: string;
            name: string;
            visibility: "private" | "team" | "organisation";
            defaultAuth: {
                type: "inherit";
            } | {
                type: "none";
            } | {
                type: "basic";
                username: string;
                password: string;
            } | {
                type: "bearer";
                token: string;
                prefix: string;
            } | {
                type: "apikey";
                key: string;
                value: string;
                in: "query" | "header";
            } | {
                type: "oauth2";
                grantType: "authorization_code_pkce" | "client_credentials";
                accessToken: string;
                tokenUrl: string;
                authorizationUrl: string;
                clientId: string;
                scope: string;
                headerPrefix: string;
                clientSecretRef?: string | undefined;
            } | {
                type: "awsv4";
                accessKeyId: string;
                secretAccessKey: string;
                sessionToken: string;
                region: string;
                service: string;
            } | {
                type: "oauth1";
                consumerKey: string;
                consumerSecret: string;
                token: string;
                tokenSecret: string;
            } | {
                type: "digest";
                username: string;
                password: string;
                challengeHeader: string;
            } | {
                type: "ntlm";
                username: string;
                password: string;
                domain: string;
                workstation: string;
            } | {
                type: "hawk";
                authId: string;
                authKey: string;
                algorithm: "sha256" | "sha1";
            };
            version: number;
            createdAt?: string | undefined;
            updatedAt?: string | undefined;
        };
        accessToken: string;
        id: string;
        name: string;
        slug: string;
        createdAt: string;
    };
    listInvitations(req: AuthedRequest, id: string): {
        items: {
            id: string;
            organisationId: string;
            email: string;
            role: string;
            token: string;
            invitedBy: string;
            status: string;
            createdAt: string;
        }[];
    };
    createInvitation(req: AuthedRequest, id: string, rawBody: unknown): Promise<{
        status: string;
        emailSent: boolean;
        memberUpdated: boolean;
        id: string;
        organisationId: string;
        email: string;
        role: "OWNER" | "ADMIN" | "EDITOR" | "TESTER" | "VIEWER";
        token: string;
        invitedBy: string;
        createdAt: string;
    }>;
    revokeInvitationPost(req: AuthedRequest, id: string, inviteId: string): {
        deleted: boolean;
    };
    revokeInvitation(req: AuthedRequest, id: string, inviteId: string): {
        deleted: boolean;
    };
    startOAuth2Pkce(rawBody: unknown): {
        authorizationUrl: string;
        state: string;
    };
    exchangeOAuth2Pkce(rawBody: unknown): Promise<import("../engines/auth-engine/oauth2.js").OAuth2TokenResponse>;
    exchangeOAuth2ClientCreds(rawBody: unknown): Promise<import("../engines/auth-engine/oauth2.js").OAuth2TokenResponse>;
    refreshOAuth2(rawBody: unknown): Promise<import("../engines/auth-engine/oauth2.js").OAuth2TokenResponse>;
    acceptInvitation(req: AuthedRequest, rawBody: unknown): {
        organisation: import("../auth/session.js").OrganisationRecord;
        role: "OWNER" | "ADMIN" | "EDITOR" | "TESTER" | "VIEWER";
        accessToken: string;
        user: {
            userId: string;
            email: string;
            displayName: string;
            organisationId: string;
            role: "OWNER" | "ADMIN" | "EDITOR" | "TESTER" | "VIEWER";
        };
    };
    private findUserMemberships;
    listMembers(req: AuthedRequest, id: string): {
        items: import("../auth/session.js").OrganisationMemberRecord[];
    };
    addMember(req: AuthedRequest, id: string, rawBody: unknown): import("../auth/session.js").OrganisationMemberRecord;
    updateMemberRolePost(req: AuthedRequest, id: string, memberId: string, rawBody: unknown): import("../auth/session.js").OrganisationMemberRecord | {
        updated: boolean;
    };
    updateMemberRole(req: AuthedRequest, id: string, memberId: string, rawBody: unknown): import("../auth/session.js").OrganisationMemberRecord | {
        updated: boolean;
    };
    removeMemberPost(req: AuthedRequest, id: string, memberId: string): {
        deleted: boolean;
    };
    removeMember(req: AuthedRequest, id: string, memberId: string): {
        deleted: boolean;
    };
    private assertMemberChange;
    listAudit(req: AuthedRequest): {
        items: import("../auth/session.js").AuditLogRecord[];
    };
    getSsoScimConfig(req: AuthedRequest, id: string): {
        samlEnabled: boolean;
        idpEntityId: string;
        idpSsoUrl: string;
        idpCertPem: string;
        defaultRole: string;
        groupRoleMap: Record<string, string>;
        scimEnabled: boolean;
        scimBearerToken: string;
        spEntityId: string;
        acsUrl: string;
        metadataUrl: string;
        scimBaseUrl: string;
        scimGroups: {
            id: string;
            organisationId: string;
            displayName: string;
            role: string;
            memberUserIds: string[];
            createdAt: string;
        }[];
    };
    updateSsoScimConfig(req: AuthedRequest, id: string, rawBody: unknown): {
        spEntityId: string;
        acsUrl: string;
        metadataUrl: string;
        scimBaseUrl: string;
        scimGroups: {
            id: string;
            organisationId: string;
            displayName: string;
            role: string;
            memberUserIds: string[];
            createdAt: string;
        }[];
        samlEnabled: false;
        idpEntityId: string;
        idpSsoUrl: string;
        idpCertPem: string;
        defaultRole: "OWNER" | "ADMIN" | "EDITOR" | "TESTER" | "VIEWER";
        groupRoleMap: Record<string, "OWNER" | "ADMIN" | "EDITOR" | "TESTER" | "VIEWER">;
        scimEnabled: boolean;
        scimBearerToken: string;
    };
    getSamlMetadata(orgId: string, res: Response): void;
    lookupSamlOrg(req: AuthedRequest): {
        orgId: string;
        samlEnabled: boolean;
        idpSsoUrl: string;
        acsUrl: string;
        metadataUrl: string;
    };
    handleSamlAcs(): void;
    private resolveScimOrg;
    scimListUsers(authHeader?: string): {
        schemas: string[];
        totalResults: number;
        Resources: {
            schemas: string[];
            id: string;
            userName: string;
            displayName: string;
            active: boolean;
            emails: {
                value: string;
                primary: boolean;
            }[];
            roles: {
                value: "OWNER" | "ADMIN" | "EDITOR" | "TESTER" | "VIEWER";
            }[];
        }[];
    };
    private assertScimMemberChange;
    scimCreateUser(authHeader: string | undefined, rawBody: unknown): {
        id: string;
        userName: string;
        active: boolean;
        schemas?: undefined;
        displayName?: undefined;
        roles?: undefined;
    } | {
        schemas: string[];
        id: string;
        userName: string;
        displayName: string;
        active: true;
        roles: {
            value: "OWNER" | "ADMIN" | "EDITOR" | "TESTER" | "VIEWER";
        }[];
    };
    scimUpdateUser(authHeader: string | undefined, userId: string, rawBody: unknown): {
        id: string;
        active: boolean;
        schemas?: undefined;
        userName?: undefined;
        displayName?: undefined;
        roles?: undefined;
    } | {
        schemas: string[];
        id: string;
        userName: string;
        displayName: string;
        active: boolean;
        roles: {
            value: "OWNER" | "ADMIN" | "EDITOR" | "TESTER" | "VIEWER";
        }[];
    };
    scimDeleteUser(authHeader: string | undefined, userId: string): {
        deleted: boolean;
    };
    scimListGroups(authHeader?: string): {
        schemas: string[];
        totalResults: number;
        Resources: {
            schemas: string[];
            id: string;
            displayName: string;
            role: string;
            members: {
                value: string;
            }[];
        }[];
    };
    scimCreateGroup(authHeader: string | undefined, rawBody: unknown): {
        schemas: string[];
        id: string;
        displayName: string;
        role: string;
        members: {
            value: string;
        }[];
    };
    scimDeleteGroup(authHeader: string | undefined, id: string): {
        deleted: boolean;
    };
}
