import 'reflect-metadata';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { NestFactory } from '@nestjs/core';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { AppModule } from './app.module.js';
import { ControlPlaneStore } from './storage/control-plane-store.js';
import { SqliteStorage } from './storage/sqlite-storage.js';
import { signSessionToken } from './auth/session.js';
import { WorkspaceSchema } from './contracts/index.js';
const dir = mkdtempSync(join(tmpdir(), 'sidebar-preferences-'));
let base, close;
const tokens = {};
const call = (user, method = 'GET', body) => fetch(`${base}/me/sidebar-preferences`, {
    method, headers: { Authorization: `Bearer ${tokens[user] ?? 'invalid'}`, 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
});
beforeAll(async () => {
    vi.stubEnv('SQLITE_DB_PATH', join(dir, 'app.sqlite'));
    vi.stubEnv('NODE_ENV', 'test');
    vi.stubEnv('AUTH_MODE', 'dev-oidc');
    vi.stubEnv('REQUIRE_AUTH', 'true');
    vi.stubEnv('MONITOR_SCHEDULER_ENABLED', 'false');
    vi.stubEnv('BACKUP_ENABLED', 'false');
    const app = await NestFactory.create(AppModule, { logger: false });
    app.setGlobalPrefix('api/v1');
    await app.listen(0, '127.0.0.1');
    base = `${await app.getUrl()}/api/v1`;
    close = () => app.close();
    const store = app.get(ControlPlaneStore);
    for (const [userId, role] of [['alice', 'OWNER'], ['bob', 'VIEWER']]) {
        const actor = { userId, role, email: `${userId}@example.test`, displayName: userId, organisationId: 'org-sidebar' };
        store.ensureOrg({ id: 'org-sidebar', name: 'Sidebar', slug: 'sidebar', createdAt: new Date().toISOString() }, actor);
        tokens[userId] = signSessionToken(actor);
    }
    store.sqlite.upsertWorkspace(WorkspaceSchema.parse({ id: 'ws', organisationId: 'org-sidebar', projectId: 'project', name: 'Workspace' }));
    store.sqlite.upsertWorkspace(WorkspaceSchema.parse({ id: 'foreign', organisationId: 'org-foreign', projectId: 'project', name: 'Foreign' }));
});
afterAll(async () => { await close?.(); rmSync(dir, { recursive: true, force: true }); vi.unstubAllEnvs(); });
it('returns account defaults and saves personal settings even for viewers', async () => {
    expect(await (await call('bob')).json()).toEqual({ position: 'left', expandedByWorkspace: {} });
    const response = await call('bob', 'PATCH', { position: 'right', expandedByWorkspace: { ws: { col: false, folder: true, 'examples:req': false } } });
    expect(response.status).toBe(200);
    const secondDevice = await call('bob');
    expect(await secondDevice.json()).toEqual({ position: 'right', expandedByWorkspace: { ws: { col: false, folder: true, 'examples:req': false } } });
    expect(await (await call('alice')).json()).toEqual({ position: 'left', expandedByWorkspace: {} });
});
it('merges edits from devices without replacing unrelated preferences', async () => {
    await Promise.all([
        call('alice', 'PATCH', { expandedByWorkspace: { ws: { col: false } } }),
        call('alice', 'PATCH', { position: 'right', expandedByWorkspace: { ws: { folder: true } } }),
    ]);
    expect(await (await call('alice')).json()).toEqual({ position: 'right', expandedByWorkspace: { ws: { col: false, folder: true } } });
    await call('alice', 'PATCH', { expandedByWorkspace: { ws: { folder: false } } });
    expect(await (await call('alice')).json()).toEqual({ position: 'right', expandedByWorkspace: { ws: { col: false, folder: false } } });
});
it('requires authentication, rejects spoofed owners, invalid values and inaccessible workspaces', async () => {
    expect((await call('invalid')).status).toBe(401);
    for (const patch of [{ userId: 'alice', position: 'right' }, { position: 'bottom' }, { expandedByWorkspace: { ws: { col: 'false' } } }]) {
        expect((await call('bob', 'PATCH', patch)).status).toBe(400);
    }
    expect((await call('bob', 'PATCH', { expandedByWorkspace: { foreign: { col: true } } })).status).toBe(404);
});
it('adds the schema safely, persists across restarts and merges across database connections', () => {
    const path = join(dir, 'migration.sqlite');
    const old = new SqliteStorage(path);
    old.createUser({ id: 'preserved', email: 'preserved@example.test', displayName: 'Preserved', passwordHash: 'preserved-hash', createdAt: new Date().toISOString() });
    old.close();
    const legacy = new DatabaseSync(path);
    legacy.exec('DROP TABLE user_sidebar_preferences; DELETE FROM schema_migrations WHERE version = 18');
    legacy.close();
    const first = new SqliteStorage(path), second = new SqliteStorage(path);
    first.patchSidebarPreferences('preserved', { position: 'right', expandedByWorkspace: { ws: { col: false } } });
    second.patchSidebarPreferences('preserved', { expandedByWorkspace: { ws: { folder: true } } });
    first.close();
    second.close();
    const restarted = new SqliteStorage(path);
    expect(restarted.getSidebarPreferences('preserved')).toEqual({ position: 'right', expandedByWorkspace: { ws: { col: false, folder: true } } });
    expect(restarted.findUserByEmail('preserved@example.test')?.passwordHash).toBe('preserved-hash');
    restarted.close();
});
//# sourceMappingURL=sidebar-preferences.test.js.map