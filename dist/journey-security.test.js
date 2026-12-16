import 'reflect-metadata';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import { NestFactory } from '@nestjs/core';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import dns from 'node:dns';
import { gzipSync } from 'node:zlib';
import { createServer } from 'node:http';
import { AppModule } from './app.module.js';
import { ControlPlaneStore } from './storage/control-plane-store.js';
import { signSessionToken, verifySessionToken } from './auth/session.js';
import { WorkspaceSchema, CollectionSchema, RequestDefinitionSchema } from './contracts/index.js';
import { IdentityController } from './modules/identity.controller.js';
import { SyncGateway } from './modules/sync.gateway.js';
import { ProxyCaptureManager, verifySamlAssertionCertAndSig } from './engines/p9-enterprise/index.js';
import { executionLookup, validateExecutionTarget } from './engines/request-engine/egress.js';
const dir = mkdtempSync(join(tmpdir(), 'silkkite-journey-security-'));
let store, base, close;
const tokens = {};
const headers = (token) => ({ Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' });
const call = (token, path, method = 'GET', body) => fetch(`${base}${path}`, { method, headers: headers(token), ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
beforeAll(async () => {
    vi.stubEnv('SQLITE_DB_PATH', join(dir, 'db'));
    vi.stubEnv('NODE_ENV', 'test');
    vi.stubEnv('AUTH_MODE', 'dev-oidc');
    vi.stubEnv('REQUIRE_AUTH', 'true');
    vi.stubEnv('MONITOR_SCHEDULER_ENABLED', 'false');
    vi.stubEnv('BACKUP_ENABLED', 'false');
    const app = await NestFactory.create(AppModule, { logger: false });
    app.setGlobalPrefix('api/v1');
    await app.listen(0, '127.0.0.1');
    base = `${await app.getUrl()}/api/v1`;
    store = app.get(ControlPlaneStore);
    close = () => app.close();
    for (const [id, role] of [['owner', 'OWNER'], ['admin', 'ADMIN'], ['removed', 'EDITOR'], ['demoted', 'EDITOR']]) {
        const actor = { userId: id, email: `${id}@example.test`, displayName: id, organisationId: 'org-safe', role };
        store.sqlite.createUser({ id, email: actor.email, displayName: id, passwordHash: 'unusable-test-hash', createdAt: new Date().toISOString() });
        store.ensureOrg({ id: 'org-safe', name: 'Safe', slug: 'safe', createdAt: new Date().toISOString() }, actor);
        tokens[id] = signSessionToken(actor);
    }
    for (const id of ['w', 'w2'])
        store.sqlite.upsertWorkspace(WorkspaceSchema.parse({ id, organisationId: 'org-safe', projectId: 'p', name: id }));
    store.sqlite.upsertWorkspace(WorkspaceSchema.parse({ id: 'foreign', organisationId: 'another-org', projectId: 'p2', name: 'Foreign' }));
    store.sqlite.saveCollection(CollectionSchema.parse({ id: 'c', workspaceId: 'w', name: 'Safe' }));
    store.sqlite.saveRequest(RequestDefinitionSchema.parse({ id: 'r', collectionId: 'c', workspaceId: 'w', name: 'Read', urlTemplate: 'https://example.test' }));
});
afterEach(() => { vi.restoreAllMocks(); });
afterAll(async () => { await close?.(); rmSync(dir, { recursive: true, force: true }); vi.unstubAllEnvs(); });
it('keeps removed members out immediately and after storage restart', async () => {
    const member = store.members.get('org-safe').find(item => item.userId === 'removed');
    expect((await call(tokens.removed, '/workspaces')).status).toBe(200);
    expect((await call(tokens.owner, `/organisations/org-safe/members/${member.id}`, 'DELETE')).status).toBe(200);
    expect((await call(tokens.removed, '/workspaces')).status).toBe(403);
    expect(store.sqlite.listOrgMembers().some(item => item.userId === 'removed')).toBe(false);
    const restarted = new ControlPlaneStore(join(dir, 'db'));
    try {
        expect(restarted.getMemberRole('org-safe', 'removed')).toBeNull();
    }
    finally {
        restarted.onModuleDestroy();
    }
});
it('persists role changes and protects the last owner and ownership from administrators', async () => {
    const member = (id) => store.members.get('org-safe').find(item => item.userId === id);
    expect((await call(tokens.owner, `/organisations/org-safe/members/${member('demoted').id}`, 'PATCH', { role: 'VIEWER' })).status).toBe(200);
    expect((await call(tokens.demoted, '/collections', 'POST', { workspaceId: 'w', name: 'Denied' })).status).toBe(403);
    const restarted = new ControlPlaneStore(join(dir, 'db'));
    try {
        expect(restarted.getMemberRole('org-safe', 'demoted')).toBe('VIEWER');
    }
    finally {
        restarted.onModuleDestroy();
    }
    expect((await call(tokens.owner, `/organisations/org-safe/members/${member('owner').id}`, 'DELETE')).status).toBe(409);
    expect((await call(tokens.admin, `/organisations/org-safe/members/${member('admin').id}`, 'PATCH', { role: 'OWNER' })).status).toBe(403);
});
it('enforces personal token scopes and prevents token/secret/team administration', async () => {
    const created = await call(tokens.owner, '/auth/tokens', 'POST', { name: 'Read only', scopes: ['collections:read'] });
    expect(created.status).toBe(201);
    const { token } = await created.json();
    expect((await call(token, '/workspaces')).status).toBe(200);
    for (const [path, method, body] of [['/collections/c/run', 'POST', {}], ['/auth/tokens', 'POST', { name: 'Escalate' }], ['/workspaces/w/vault/resolve', 'POST', { references: [], targetUrl: 'https://example.test' }], ['/organisations/org-safe/members', 'POST', { email: 'intruder@example.test', displayName: 'Intruder', role: 'OWNER' }]])
        expect((await call(token, path, method, body)).status).toBe(403);
    expect((await call(tokens.owner, '/auth/tokens', 'POST', { name: 'Unknown', scopes: ['admin:*'] })).status).toBe(400);
});
it('rejects forged SAML assertions and refuses enabling incomplete SAML authentication', async () => {
    const forged = '<Response><NameID>owner@example.test</NameID><X509Certificate>public-cert</X509Certificate></Response>';
    expect(verifySamlAssertionCertAndSig(forged).verified).toBe(false);
    expect(verifySamlAssertionCertAndSig(forged, 'public-cert').verified).toBe(false);
    expect((await call('', '/auth/saml/acs/org-safe', 'POST', { SAMLResponse: Buffer.from(forged).toString('base64') })).status).toBe(403);
    expect((await call(tokens.owner, '/organisations/org-safe/sso-scim', 'PUT', { samlEnabled: true })).status).toBe(400);
});
it('denies cross-team presence and leaves the previous workspace subscription', async () => {
    const gateway = new SyncGateway(store);
    const client = { id: 'socket', data: {}, handshake: { auth: { token: tokens.owner }, headers: {} }, disconnect: vi.fn(), join: vi.fn(), leave: vi.fn() };
    await gateway.handleConnection(client);
    expect((await gateway.handleSubscribe(client, { workspaceId: 'w' })).ok).toBe(true);
    expect(gateway.handlePresenceFocus(client, { workspaceId: 'foreign', requestId: 'r' }).ok).toBe(false);
    expect(gateway.handlePresenceFocus(client, { workspaceId: 'w', requestId: 'r' }).ok).toBe(true);
    await gateway.handleSubscribe(client, { workspaceId: 'w2' });
    expect(client.leave).toHaveBeenCalledWith('ws:w');
    expect(gateway.handleTunnelRegister()).toEqual({ ok: false, code: 'LOCAL_AGENT_PAIRING_REQUIRED' });
});
it('blocks private DNS answers at connection lookup time, including IPv6 link-local aliases', async () => {
    vi.stubEnv('ALLOW_LOCALHOST_EXECUTION', 'false');
    vi.stubEnv('REMOTE_RUNNER_ALLOW_PRIVATE_CIDRS', 'false');
    vi.spyOn(dns, 'lookup').mockImplementation(((...args) => { const callback = args.at(-1); callback(null, [{ address: '127.0.0.1', family: 4 }]); }));
    const result = await new Promise(resolve => executionLookup('public.example.test', { all: true }, error => resolve(error)));
    expect(result?.code).toBe('SSRF_BLOCKED_DNS');
    for (const ip of ['fe90::1', 'ff02::1', '224.0.0.1'])
        await expect(validateExecutionTarget(new URL(`http://${ip.includes(':') ? `[${ip}]` : ip}/`))).rejects.toMatchObject({ category: 'policy_blocked' });
});
it('applies egress checks to capture traffic and rejects upstream redirects and browser requests', async () => {
    const servers = [];
    let hits = 0;
    const listen = async (server) => { servers.push(server); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); return `http://127.0.0.1:${server.address().port}`; };
    const manager = new ProxyCaptureManager();
    const capture = await manager.startSession('w');
    try {
        const target = await listen(createServer((_req, res) => { hits++; res.end('OK'); }));
        vi.stubEnv('ALLOW_LOCALHOST_EXECUTION', 'false');
        vi.stubEnv('REMOTE_RUNNER_ALLOW_PRIVATE_CIDRS', 'false');
        expect((await fetch(`http://127.0.0.1:${capture.port}`, { headers: { 'X-SilkKite-Target': target } })).status).toBe(502);
        expect(hits).toBe(0);
        vi.stubEnv('ALLOW_LOCALHOST_EXECUTION', 'true');
        const redirect = await listen(createServer((_req, res) => res.writeHead(302, { Location: target }).end()));
        expect((await fetch(`http://127.0.0.1:${capture.port}`, { headers: { 'X-SilkKite-Target': redirect } })).status).toBe(502);
        expect(hits).toBe(0);
        expect((await fetch(`http://127.0.0.1:${capture.port}`, { headers: { 'X-SilkKite-Target': target, Origin: 'https://untrusted.example' } })).status).toBe(403);
        expect(hits).toBe(0);
        expect((await fetch(`http://127.0.0.1:${capture.port}`, { headers: { 'X-SilkKite-Target': target } })).status).toBe(200);
        expect(hits).toBe(1);
    }
    finally {
        await manager.stopSession(capture.id);
        for (const server of servers) {
            server.closeAllConnections();
            await new Promise(resolve => server.close(() => resolve()));
        }
    }
});
it('persists SCIM deactivation and prevents SCIM ownership escalation or owner removal', async () => {
    const configured = await call(tokens.owner, '/organisations/org-safe/sso-scim', 'PUT', { samlEnabled: false, scimEnabled: true, rotateScimToken: true });
    const { scimBearerToken } = await configured.json();
    const create = await call(scimBearerToken, '/scim/v2/Users', 'POST', { userName: 'provisioned@example.test', displayName: 'Provisioned' });
    expect(create.status).toBe(201);
    const { id } = await create.json();
    expect((await call(scimBearerToken, `/scim/v2/Users/${id}`, 'PATCH', { active: false })).status).toBe(200);
    expect(store.sqlite.findOrgMemberRole('org-safe', id)).toBeNull();
    expect((await call(scimBearerToken, '/scim/v2/Users', 'POST', { userName: 'escalate@example.test', roles: [{ value: 'OWNER' }] })).status).toBe(403);
    expect((await call(scimBearerToken, '/scim/v2/Users/owner', 'DELETE')).status).toBe(403);
});
it('rechecks membership before sending sync hints to already connected sockets', async () => {
    const gateway = new SyncGateway(store);
    const makeSocket = (userId) => ({ data: { authUser: { userId, organisationId: 'org-safe', email: `${userId}@example.test`, displayName: userId, role: 'EDITOR' } }, emit: vi.fn(), disconnect: vi.fn() });
    const owner = makeSocket('owner'), removed = makeSocket('removed');
    gateway.server = { in: () => ({ fetchSockets: async () => [owner, removed] }) };
    gateway.onModuleInit();
    store.appendSyncEvent({ organisationId: 'org-safe', workspaceId: 'w', entityType: 'request', entityId: 'r', action: 'update', revision: 2, payload: {}, idempotencyKey: 'security-fanout', actorId: 'owner' });
    await vi.waitFor(() => expect(owner.emit).toHaveBeenCalledWith('sync:hint', expect.objectContaining({ workspaceId: 'w' })));
    expect(removed.disconnect).toHaveBeenCalledWith(true);
    expect(removed.emit).not.toHaveBeenCalled();
});
it('contains legacy SAML sessions and tokens once while preserving account data and IdP settings', () => {
    const isolatedPath = join(dir, 'legacy-saml-db');
    const legacy = new ControlPlaneStore(isolatedPath);
    try {
        legacy.ensureOrg({ id: 'legacy-org', name: 'Legacy', slug: 'legacy', createdAt: new Date().toISOString() }, { userId: 'legacy-user', email: 'legacy@example.test', displayName: 'Legacy' });
        legacy.sqlite.setActiveSession('legacy-user', 'saml-session', 'saml-sso');
        legacy.sqlite.createPersonalAccessToken({ id: 'legacy-pat', userId: 'legacy-user', organisationId: 'legacy-org', name: 'Legacy', tokenPrefix: 'pp_pat_', tokenHash: 'legacy-hash', scopes: ['collections:read'], expiresAt: null, createdAt: new Date().toISOString() });
        legacy.sqlite.upsertOrgSsoScim('legacy-org', { samlEnabled: true, idpCertPem: 'preserved-certificate', scimEnabled: true });
    }
    finally {
        legacy.onModuleDestroy();
    }
    const fixed = new ControlPlaneStore(isolatedPath);
    try {
        expect(fixed.sqlite.getOrgSsoScim('legacy-org')).toMatchObject({ samlEnabled: false, idpCertPem: 'preserved-certificate', scimEnabled: true });
        expect(fixed.sqlite.getActiveSession('legacy-user')).toBeNull();
        expect(fixed.sqlite.findValidPersonalAccessTokenByHash('legacy-hash', new Date().toISOString())).toBeNull();
        expect(fixed.getMemberRole('legacy-org', 'legacy-user')).toBe('OWNER');
        fixed.sqlite.setActiveSession('legacy-user', 'new-password-session', 'password');
        const again = new ControlPlaneStore(isolatedPath);
        try {
            expect(again.sqlite.getActiveSession('legacy-user')?.sessionId).toBe('new-password-session');
        }
        finally {
            again.onModuleDestroy();
        }
    }
    finally {
        fixed.onModuleDestroy();
    }
});
it('enforces session revocation even if the old single-device opt-out is set', async () => {
    vi.stubEnv('SINGLE_DEVICE_SESSION', 'false');
    const token = signSessionToken({ userId: 'owner', email: 'owner@example.test', displayName: 'Owner', organisationId: 'org-safe', role: 'OWNER', sid: 'revoked-session' });
    expect((await call(token, '/workspaces')).status).toBe(401);
});
it('preserves binary capture bodies and returns complete decompressed upstream responses', async () => {
    vi.stubEnv('ALLOW_LOCALHOST_EXECUTION', 'true');
    vi.stubEnv('REMOTE_RUNNER_ALLOW_PRIVATE_CIDRS', 'false');
    const payload = Buffer.from([0, 255, 254, 128, 10]);
    let received = Buffer.alloc(0);
    const upstream = createServer(async (req, res) => { const chunks = []; for await (const chunk of req)
        chunks.push(Buffer.from(chunk)); received = Buffer.concat(chunks); const compressed = gzipSync(Buffer.from('Complete compressed response')); res.writeHead(200, { 'Content-Encoding': 'gzip', 'Content-Length': compressed.byteLength }).end(compressed); });
    await new Promise(resolve => upstream.listen(0, '127.0.0.1', resolve));
    const manager = new ProxyCaptureManager(), capture = await manager.startSession('w');
    try {
        const response = await fetch(`http://127.0.0.1:${capture.port}`, { method: 'POST', headers: { 'X-SilkKite-Target': `http://127.0.0.1:${upstream.address().port}`, 'Content-Type': 'application/octet-stream' }, body: payload });
        expect(await response.text()).toBe('Complete compressed response');
        expect(received).toEqual(payload);
        expect(manager.getSession(capture.id)?.exchanges[0]?.requestBodyBase64).toBe(payload.toString('base64'));
    }
    finally {
        await manager.stopSession(capture.id);
        upstream.closeAllConnections();
        await new Promise(resolve => upstream.close(() => resolve()));
    }
});
it('prevents administrators granting ownership by invitation and directs unknown members to invitations', async () => {
    expect((await call(tokens.admin, '/organisations/org-safe/invitations', 'POST', { email: 'admin@example.test', role: 'OWNER' })).status).toBe(403);
    const unknown = await call(tokens.owner, '/organisations/org-safe/members', 'POST', { email: 'not-registered@example.test', displayName: 'New user', role: 'VIEWER' });
    expect(unknown.status).toBe(400);
    expect((await unknown.json()).code).toBe('INVITATION_REQUIRED');
});
it('uses current ownership when another API process has stale member records', async () => {
    const staleProcess = new ControlPlaneStore(join(dir, 'db'));
    const member = store.sqlite.listOrgMembers().find(item => item.userId === 'demoted');
    try {
        expect((await call(tokens.owner, `/organisations/org-safe/members/${member.id}`, 'PATCH', { role: 'OWNER' })).status).toBe(200);
        const controller = new IdentityController(staleProcess);
        const admin = { authUser: { userId: 'admin', email: 'admin@example.test', displayName: 'Admin', organisationId: 'org-safe', role: 'ADMIN' }, headers: {} };
        expect(() => controller.updateMemberRole(admin, 'org-safe', member.id, { role: 'VIEWER' })).toThrow(/Only a team owner/);
        expect(store.sqlite.findOrgMemberRole('org-safe', 'demoted')).toBe('OWNER');
    }
    finally {
        staleProcess.onModuleDestroy();
        await call(tokens.owner, `/organisations/org-safe/members/${member.id}`, 'PATCH', { role: 'VIEWER' });
    }
});
it('supports hosting-compatible team actions, merges invitations and invalidates removed access', async () => {
    const org = '/organisations/org-safe';
    const email = 'merge@example.test';
    const invite = async (role) => {
        const response = await call(tokens.owner, `${org}/invitations`, 'POST', { email, role });
        expect(response.status).toBe(201);
        return response.json();
    };
    const first = await invite('VIEWER');
    const second = await invite('EDITOR');
    expect(store.sqlite.findInvitationByToken(first.token)).toBeNull();
    expect(store.sqlite.listInvitations('org-safe').filter(item => item.email === email)).toHaveLength(1);
    expect((await call(tokens.demoted, `${org}/invitations/${second.id}/revoke`, 'POST')).status).toBe(403);
    expect((await call(tokens.owner, '/organisations/another-org/invitations/x/revoke', 'POST')).status).toBe(403);
    expect((await call(tokens.owner, `${org}/invitations/${second.id}/revoke`, 'POST')).status).toBe(201);
    expect(store.sqlite.findInvitationByToken(second.token)).toBeNull();
    const actor = { userId: 'merge', email, displayName: 'Merge', organisationId: 'org-safe', role: 'VIEWER' };
    store.ensureOrg({ id: 'org-safe', name: 'Safe', slug: 'safe', createdAt: new Date().toISOString() }, actor);
    const member = store.listMembers('org-safe').find(item => item.userId === actor.userId);
    const merged = await invite('EDITOR');
    expect(merged).toMatchObject({ memberUpdated: true, status: 'accepted' });
    expect(store.getMemberRole('org-safe', actor.userId)).toBe('EDITOR');
    expect(store.listMembers('org-safe').filter(item => item.email === email)).toHaveLength(1);
    expect(store.sqlite.listInvitations('org-safe').filter(item => item.email === email)).toHaveLength(1);
    const owner = store.listMembers('org-safe').find(item => item.role === 'OWNER');
    expect((await call(tokens.admin, `${org}/members/${owner.id}/update`, 'POST', { role: 'VIEWER' })).status).toBe(403);
    expect((await call(tokens.admin, `${org}/invitations`, 'POST', { email: owner.email, role: 'VIEWER' })).status).toBe(403);
    expect((await call(tokens.owner, `${org}/invitations`, 'POST', { email: owner.email, role: 'VIEWER' })).status).toBe(409);
    expect((await call(tokens.owner, `${org}/members/${owner.id}/remove`, 'POST')).status).toBe(409);
    expect((await call(tokens.owner, `${org}/members/${member.id}/update`, 'POST', { role: 'TESTER' })).status).toBe(201);
    expect(store.getMemberRole('org-safe', actor.userId)).toBe('TESTER');
    store.sqlite.createInvitation({ id: 'stale-merge', organisationId: 'org-safe', email, role: 'EDITOR', token: 'stale-merge-token', invitedBy: 'owner@example.test', createdAt: new Date().toISOString() });
    expect((await call(tokens.owner, `${org}/members/${member.id}/remove`, 'POST')).status).toBe(201);
    expect(store.sqlite.findInvitationByToken('stale-merge-token')).toBeNull();
    expect((await call(signSessionToken(actor), '/workspaces')).status).toBe(403);
    expect(store.sqlite.findInvitationByToken(merged.token)).toBeNull();
    const restarted = new ControlPlaneStore(join(dir, 'db'));
    try {
        expect(restarted.getMemberRole('org-safe', actor.userId)).toBeNull();
    }
    finally {
        restarted.onModuleDestroy();
    }
});
it('keeps team-change tokens revocable and rejects legacy sessionless tokens in production', async () => {
    const created = await call(tokens.owner, '/organisations', 'POST', { name: 'Revocable team' });
    expect(created.status).toBe(201);
    const { accessToken } = await created.json();
    const issued = verifySessionToken(accessToken);
    expect(issued.sid).toBeTruthy();
    store.sqlite.clearActiveSession('owner');
    expect((await call(accessToken, '/workspaces')).status).toBe(401);
    vi.stubEnv('JWT_SIGNING_SECRET', 'session-revocation-regression-key-at-least-32-characters');
    vi.stubEnv('NODE_ENV', 'production');
    const identity = { userId: 'owner', email: 'owner@example.test', displayName: 'Owner', organisationId: 'org-safe', role: 'OWNER' };
    expect(verifySessionToken(signSessionToken(identity))).toBeNull();
    expect(verifySessionToken(signSessionToken({ ...identity, sid: 'signed-session' }))?.sid).toBe('signed-session');
    vi.stubEnv('NODE_ENV', 'test');
});
//# sourceMappingURL=journey-security.test.js.map