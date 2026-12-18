import 'reflect-metadata';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { NestFactory } from '@nestjs/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from './app.module.js';
import { ControlPlaneStore } from './storage/control-plane-store.js';
import { EmailSandboxService } from './email/email-sandbox.service.js';
import { signSessionToken } from './auth/session.js';
import { WorkspaceSchema } from './contracts/index.js';
describe('email inbox journey and permissions over HTTP', () => {
    let api, dir, store, emails, close;
    let inboxId, emailId, attachmentId, username, password;
    const tokens = {};
    const original = { ...process.env };
    const request = (user, path, body, method = body === undefined ? 'GET' : 'POST') => fetch(api + path, { method, headers: { Authorization: `Bearer ${tokens[user]}`, 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    beforeAll(async () => {
        dir = mkdtempSync(join(tmpdir(), 'silkkite-email-http-'));
        Object.assign(process.env, { SQLITE_DB_PATH: join(dir, 'db.sqlite'), AUTH_MODE: 'dev-oidc', REQUIRE_AUTH: 'true', MONITOR_SCHEDULER_ENABLED: 'false', MASTER_KEY_ENCRYPTION_KEY: 'email-http-fixture-only' });
        const app = await NestFactory.create(AppModule, { logger: false });
        app.setGlobalPrefix('api/v1');
        await app.listen(0, '127.0.0.1');
        close = () => app.close();
        api = `${await app.getUrl()}/api/v1`;
        store = app.get(ControlPlaneStore);
        emails = app.get(EmailSandboxService);
        for (const [user, org, role] of [['owner', 'org-mail', 'OWNER'], ['viewer', 'org-mail', 'VIEWER'], ['tester', 'org-mail', 'TESTER'], ['other', 'org-other', 'OWNER']]) {
            const s = { userId: `mail-${user}`, email: `${user}@example.test`, displayName: user, organisationId: org, role };
            store.ensureOrg({ id: org, name: org, slug: org, createdAt: new Date().toISOString() }, s);
            tokens[user] = signSessionToken(s);
        }
        store.sqlite.upsertWorkspace(WorkspaceSchema.parse({ id: 'ws-mail', organisationId: 'org-mail', projectId: 'p-mail', name: 'Mail' }));
    });
    afterAll(async () => { await close?.(); if (dir)
        rmSync(dir, { recursive: true, force: true }); process.env = original; });
    it('restricts creation to editors and workspace owners', async () => {
        for (const user of ['viewer', 'tester'])
            expect((await request(user, '/email-sandbox/inboxes', { workspaceId: 'ws-mail', name: 'Forbidden' })).status).toBe(403);
        expect((await request('other', '/email-sandbox/inboxes', { workspaceId: 'ws-mail', name: 'Forbidden' })).status).toBe(404);
        const r = await request('owner', '/email-sandbox/inboxes', { workspaceId: 'ws-mail', name: 'Signup' });
        expect(r.status).toBe(201);
        const data = await r.json();
        inboxId = data.id;
        username = data.smtp.username;
        password = data.password;
        expect((await request('viewer', `/email-sandbox/inboxes/${inboxId}/settings`)).status).toBe(200);
        expect((await request('other', '/email-sandbox/inboxes?workspaceId=ws-mail')).status).toBe(404);
    });
    it('captures and reads HTML, plain text, headers, raw source, envelope addresses and attachments', async () => {
        await emails.storeMessage(inboxId, Buffer.from(['From: App <app@example.test>', 'To: visible@example.test', 'Subject: Signup fixture', 'MIME-Version: 1.0', 'Content-Type: multipart/mixed; boundary="fixture"', '', '--fixture', 'Content-Type: text/plain', '', 'Welcome to the application.', '--fixture', 'Content-Type: text/plain; name="note.txt"', 'Content-Disposition: attachment; filename="note.txt"', '', 'Private attachment.', '--fixture--', ''].join('\r\n')), { envelope: { rcptTo: [{ address: 'hidden@example.test' }] } });
        const listed = await (await request('viewer', `/email-sandbox/inboxes/${inboxId}/messages?q=Signup&offset=0&limit=25`)).json();
        expect(listed.total).toBe(1);
        emailId = listed.items[0].id;
        expect((await (await request('viewer', `/email-sandbox/inboxes/${inboxId}/messages?q=missing`)).json()).total).toBe(0);
        const captured = await (await request('viewer', `/email-sandbox/inboxes/${inboxId}/messages/${emailId}`)).json();
        expect(captured.text).toContain('Welcome');
        expect(captured.envelopeRecipients).toEqual(['hidden@example.test']);
        expect(captured.headers.length).toBeGreaterThan(0);
        attachmentId = captured.attachments[0].id;
        const source = await request('viewer', `/email-sandbox/inboxes/${inboxId}/messages/${emailId}/source`);
        expect(source.headers.get('content-disposition')).toContain('attachment;');
        expect(await source.text()).toContain('Subject: Signup fixture');
        const attachment = await request('viewer', `/email-sandbox/inboxes/${inboxId}/messages/${emailId}/attachments/${attachmentId}`);
        expect(attachment.headers.get('content-disposition')).toContain('note.txt');
        expect(await attachment.text()).toContain('Private attachment.');
    });
    it('denies cross-tenant reads and downloads and rejects all read-only mutations', async () => {
        const base = `/email-sandbox/inboxes/${inboxId}`;
        for (const path of ['/settings', '/messages', `/messages/${emailId}`, `/messages/${emailId}/source`, `/messages/${emailId}/attachments/${attachmentId}`])
            expect((await request('other', base + path)).status).toBe(404);
        for (const user of ['viewer', 'tester'])
            for (const [path, body, method] of [['', { name: 'Forbidden' }, 'PATCH'], ['/credentials/rotate', {}, 'POST'], ['', undefined, 'DELETE'], ['/messages', undefined, 'DELETE'], [`/messages/${emailId}`, undefined, 'DELETE']])
                expect((await request(user, base + path, body, method)).status).toBe(403);
        for (const [path, body, method] of [['', { name: 'Forbidden' }, 'PATCH'], ['/credentials/rotate', {}, 'POST'], ['', undefined, 'DELETE'], ['/messages', undefined, 'DELETE'], [`/messages/${emailId}`, undefined, 'DELETE']])
            expect((await request('other', base + path, body, method)).status).toBe(404);
    });
    it('renames, rotates credentials, deletes messages and removes the inbox', async () => {
        const base = `/email-sandbox/inboxes/${inboxId}`;
        expect((await request('owner', base, { name: 'Renamed' }, 'PATCH')).status).toBe(200);
        expect((await (await request('owner', base + '/settings')).json()).name).toBe('Renamed');
        expect(await emails.authenticate(username, password)).toBe(inboxId);
        const rotated = await (await request('owner', base + '/credentials/rotate', {})).json();
        expect(await emails.authenticate(username, password)).toBeNull();
        expect(await emails.authenticate(rotated.smtp.username, rotated.password)).toBe(inboxId);
        expect((await request('owner', `${base}/messages/${emailId}`, undefined, 'DELETE')).status).toBe(200);
        expect((await request('viewer', `${base}/messages/${emailId}/source`)).status).toBe(404);
        expect(store.sqlite.emailInboxUsage('org-mail', inboxId)).toBe(0);
        expect((await request('owner', base + '/messages', undefined, 'DELETE')).status).toBe(200);
        expect((await request('owner', base, undefined, 'DELETE')).status).toBe(200);
        expect(await emails.authenticate(rotated.smtp.username, rotated.password)).toBeNull();
    });
});
//# sourceMappingURL=email-sandbox.e2e.test.js.map