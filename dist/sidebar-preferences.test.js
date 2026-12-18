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
import { WorkspaceSchema, CollectionSchema, RequestDefinitionSchema } from './contracts/index.js';
const appearanceDefaults = { theme: 'system', density: 'compact', responseLayout: 'split' };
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
    store.sqlite.saveCollection(CollectionSchema.parse({ id: 'col', workspaceId: 'ws', name: 'Collection' }));
    store.sqlite.saveRequest(RequestDefinitionSchema.parse({ id: 'request', collectionId: 'col', workspaceId: 'ws', name: 'Request', urlTemplate: 'https://example.test' }));
    store.sqlite.saveCollection(CollectionSchema.parse({ id: 'foreign-col', workspaceId: 'foreign', name: 'Foreign Collection' }));
});
afterAll(async () => { await close?.(); rmSync(dir, { recursive: true, force: true }); vi.unstubAllEnvs(); });
it('returns account defaults and saves personal settings even for viewers', async () => {
    expect(await (await call('bob')).json()).toEqual({ position: 'left', expandedByWorkspace: {} });
    const response = await call('bob', 'POST', { position: 'right', expandedByWorkspace: { ws: { col: false, folder: true, 'examples:req': false } } });
    expect(response.status).toBe(200);
    const secondDevice = await call('bob');
    expect(await secondDevice.json()).toEqual({ position: 'right', expandedByWorkspace: { ws: { col: false, folder: true, 'examples:req': false } } });
    expect(await (await call('alice')).json()).toEqual({ position: 'left', expandedByWorkspace: {} });
});
it('merges edits from devices without replacing unrelated preferences', async () => {
    await Promise.all([
        call('alice', 'POST', { expandedByWorkspace: { ws: { col: false } } }),
        call('alice', 'POST', { position: 'right', expandedByWorkspace: { ws: { folder: true } } }),
    ]);
    expect(await (await call('alice')).json()).toEqual({ position: 'right', expandedByWorkspace: { ws: { col: false, folder: true } } });
    await call('alice', 'POST', { expandedByWorkspace: { ws: { folder: false } } });
    expect(await (await call('alice')).json()).toEqual({ position: 'right', expandedByWorkspace: { ws: { col: false, folder: false } } });
});
it('requires authentication, rejects spoofed owners, invalid values and inaccessible workspaces', async () => {
    expect((await call('invalid')).status).toBe(401);
    for (const patch of [{ userId: 'alice', position: 'right' }, { position: 'bottom' }, { expandedByWorkspace: { ws: { col: 'false' } } }]) {
        expect((await call('bob', 'POST', patch)).status).toBe(400);
    }
    expect((await call('bob', 'POST', { expandedByWorkspace: { foreign: { col: true } } })).status).toBe(404);
});
it('retains PATCH compatibility for existing sidebar clients', async () => {
    const response = await call('bob', 'PATCH', { position: 'left' });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ position: 'left' });
});
it('saves collection variables over POST with the same role, tenant and revision checks', async () => {
    const update = (user, id, body) => fetch(`${base}/collections/${id}/update`, {
        method: 'POST', headers: { Authorization: `Bearer ${tokens[user] ?? 'invalid'}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    const variables = [{ id: 'base', key: 'baseUrl', value: 'https://updated.example.test', enabled: true, isSecret: false }];
    const response = await update('alice', 'col', { expectedVersion: 1, variables });
    expect(response.status).toBe(200);
    const saved = CollectionSchema.parse(await response.json());
    expect(saved.variables).toEqual(variables);
    expect(saved.version).toBe(2);
    const tree = await fetch(`${base}/collections?workspaceId=ws`, { headers: { Authorization: `Bearer ${tokens.alice}` } });
    expect((await tree.json()).items.find(item => item.id === 'col')?.variables).toEqual(variables);
    expect((await update('alice', 'col', { expectedVersion: 1, variables: [] })).status).toBe(409);
    expect((await update('bob', 'col', { variables: [] })).status).toBe(403);
    expect((await update('alice', 'foreign-col', { variables: [] })).status).toBe(404);
    expect((await update('alice', 'col', { workspaceId: 'foreign' })).status).toBe(400);
    expect((await update('invalid', 'col', { variables: [] })).status).toBe(401);
});
it('adds the schema safely, persists across restarts and merges across database connections', () => {
    const path = join(dir, 'migration.sqlite');
    const old = new SqliteStorage(path);
    old.createUser({ id: 'preserved', email: 'preserved@example.test', displayName: 'Preserved', passwordHash: 'preserved-hash', createdAt: new Date().toISOString() });
    old.close();
    const legacy = new DatabaseSync(path);
    // Rewind email tables as well as migration records to reconstruct the legacy schema.
    legacy.exec('DROP TABLE captured_email_attachments; DROP TABLE captured_emails; DROP TABLE email_inboxes; DROP TABLE monitor_targets; ALTER TABLE monitors DROP COLUMN version; ALTER TABLE monitors DROP COLUMN notify_email; ALTER TABLE monitor_samples DROP COLUMN reason; ALTER TABLE monitor_samples DROP COLUMN status_code; DROP TABLE user_sidebar_preferences; DELETE FROM schema_migrations WHERE version >= 18');
    legacy.close();
    const first = new SqliteStorage(path), second = new SqliteStorage(path);
    first.patchSidebarPreferences('preserved', { position: 'right', expandedByWorkspace: { ws: { col: false } } });
    second.patchSidebarPreferences('preserved', { expandedByWorkspace: { ws: { folder: true } } });
    first.close();
    second.close();
    const restarted = new SqliteStorage(path);
    expect(restarted.getSidebarPreferences('preserved')).toEqual({ ...appearanceDefaults, position: 'right', expandedByWorkspace: { ws: { col: false, folder: true } } });
    expect(restarted.findUserByEmail('preserved@example.test')?.passwordHash).toBe('preserved-hash');
    restarted.close();
});
it('syncs appearance per account while preserving the legacy sidebar response and database shape', async () => {
    const preferences = (user, body) => fetch(`${base}/me/preferences`, {
        method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${tokens[user]}`, 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const saved = await preferences('bob', { theme: 'dark', density: 'comfortable', responseLayout: 'stacked' });
    expect(saved.status).toBe(200);
    expect(await saved.json()).toMatchObject({ theme: 'dark', density: 'comfortable', responseLayout: 'stacked' });
    await call('bob', 'POST', { position: 'right' });
    expect(await (await preferences('bob')).json()).toMatchObject({ theme: 'dark', density: 'comfortable', responseLayout: 'stacked', position: 'right' });
    expect(await (await preferences('alice')).json()).toMatchObject(appearanceDefaults);
    expect(await (await call('bob')).json()).toEqual(expect.objectContaining({ position: 'right' }));
    expect(await (await call('bob')).json()).not.toHaveProperty('theme');
    for (const invalid of [{ theme: 'pink' }, { density: 'tiny' }, { responseLayout: 'overlay' }, { userId: 'alice' }])
        expect((await preferences('bob', invalid)).status).toBe(400);
    const legacy = new DatabaseSync(join(dir, 'app.sqlite'));
    const row = legacy.prepare('SELECT preferences_json FROM user_sidebar_preferences WHERE user_id = ?').get('bob');
    expect(Object.keys(JSON.parse(row.preferences_json)).sort()).toEqual(['expandedByWorkspace', 'position']);
    legacy.close();
});
it('upgrades appearance storage without losing sidebar state and permits older SQL writers', () => {
    const path = join(dir, 'appearance-upgrade.sqlite');
    const initial = new SqliteStorage(path);
    initial.patchSidebarPreferences('user', { position: 'right', expandedByWorkspace: { ws: { col: false } } });
    initial.close();
    const old = new DatabaseSync(path);
    old.exec('ALTER TABLE user_sidebar_preferences DROP COLUMN appearance_json; DELETE FROM schema_migrations WHERE version = 19');
    old.close();
    for (let pass = 0; pass < 2; pass++) {
        const storage = new SqliteStorage(path);
        expect(storage.getSidebarPreferences('user')).toEqual({ ...appearanceDefaults, position: 'right', expandedByWorkspace: { ws: { col: false } } });
        storage.close();
    }
    const storage = new SqliteStorage(path);
    storage.patchSidebarPreferences('user', { theme: 'dark' });
    storage.close();
    const rollback = new DatabaseSync(path);
    rollback.prepare('UPDATE user_sidebar_preferences SET preferences_json = ? WHERE user_id = ?').run(JSON.stringify({ position: 'left', expandedByWorkspace: {} }), 'user');
    rollback.close();
    const current = new SqliteStorage(path);
    expect(current.getSidebarPreferences('user')).toMatchObject({ position: 'left', theme: 'dark' });
    current.close();
});
it('keeps keyboard request saves on the POST path with revision and role checks', async () => {
    const save = (user, body) => fetch(`${base}/requests/request/update`, { method: 'POST', headers: { Authorization: `Bearer ${tokens[user]}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    expect((await save('alice', { name: 'Updated by shortcut', expectedVersion: 1 })).status).toBe(200);
    expect((await save('alice', { name: 'Stale', expectedVersion: 1 })).status).toBe(409);
    expect((await save('bob', { name: 'Forbidden' })).status).toBe(403);
});
//# sourceMappingURL=sidebar-preferences.test.js.map