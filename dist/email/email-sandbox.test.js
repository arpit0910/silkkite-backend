import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { ControlPlaneStore } from '../storage/control-plane-store.js';
import { EMAIL_MAX_INBOX_BYTES, EMAIL_MAX_MESSAGE_BYTES, EMAIL_MAX_MESSAGES_PER_HOUR, EmailSandboxService } from './email-sandbox.service.js';
describe('EmailSandboxService', () => {
    const stores = [];
    const make = () => {
        vi.stubEnv('MASTER_KEY_ENCRYPTION_KEY', 'email-sandbox-test-encryption-key');
        const store = new ControlPlaneStore(':memory:');
        stores.push(store);
        const gateway = { emitEmailUpdate: vi.fn() };
        return { store, service: new EmailSandboxService(store, gateway), gateway };
    };
    afterEach(() => { for (const store of stores.splice(0))
        store.onModuleDestroy(); vi.unstubAllEnvs(); });
    it('stores the original, parsed MIME parts, inline images, envelope recipients, and attachments in workspace-owned SQLite data', async () => {
        const { store, service, gateway } = make();
        const inbox = await service.createInbox('org-default', 'ws-default', 'user-local-owner', 'Welcome mail');
        const raw = Buffer.from([
            'From: Build Bot <bot@example.test>',
            `To: ${inbox.address}`,
            'Cc: qa@example.test',
            'Subject: Encoded =?UTF-8?Q?welcome?=',
            'MIME-Version: 1.0',
            'Content-Type: multipart/related; boundary="test-boundary"',
            '',
            '--test-boundary',
            'Content-Type: text/html; charset=utf-8',
            '',
            '<h1>Hello</h1><img src="cid:logo@example.test">',
            '--test-boundary',
            'Content-Type: image/png; name="logo.png"',
            'Content-Disposition: inline; filename="logo.png"',
            'Content-ID: <logo@example.test>',
            'Content-Transfer-Encoding: base64',
            '',
            'aGVsbG8=',
            '--test-boundary--',
            '',
        ].join('\r\n'));
        const session = { envelope: { rcptTo: [{ address: inbox.address }, { address: 'hidden@example.test' }] } };
        await service.storeMessage(inbox.id, raw, session);
        const page = service.listMessages('org-default', inbox.id, 'welcome', 25, 0);
        expect(page.total).toBe(1);
        expect(page.items[0]?.from[0]?.address).toBe('bot@example.test');
        expect(page.items[0]?.envelopeRecipients).toContain('hidden@example.test');
        const message = service.getMessage('org-default', inbox.id, String(page.items[0]?.id));
        expect(message.subject).toBe('Encoded welcome');
        expect(message.html).toContain('data:image/png;base64,aGVsbG8=');
        expect(message.attachments[0]).toMatchObject({ filename: 'logo.png', isInline: true });
        const stored = store.sqlite.getCapturedEmail('org-default', inbox.id, String(message.id));
        const legacy = vi.spyOn(store.sqlite, 'getCapturedEmail').mockReturnValue({ ...stored, row: { ...stored.row, html_body: '<img src="cid:logo%40example.test"><img src="https://remote.example.test/tracker">' } });
        expect(service.getMessage('org-default', inbox.id, String(message.id))?.html).toContain('data:image/png;base64,aGVsbG8=');
        // External URLs remain untouched by storage; the isolated reader blocks them.
        expect(service.getMessage('org-default', inbox.id, String(message.id))?.html).toContain('https://remote.example.test/tracker');
        legacy.mockRestore();
        expect(service.attachment('org-default', inbox.id, String(message.id), String(message.attachments[0]?.id))?.data.toString()).toBe('hello');
        expect(service.source('org-default', inbox.id, String(message.id))?.equals(raw)).toBe(true);
        expect(service.getMessage('org-other', inbox.id, String(message.id))).toBeNull();
        expect(service.listMessages('org-other', inbox.id, '', 25, 0)).toBeNull();
        expect(gateway.emitEmailUpdate).toHaveBeenCalledWith('org-default', expect.objectContaining({ inboxId: inbox.id, messageId: message.id }));
        expect(store.sqlite.listEmailInboxes('org-default', 'ws-default')[0]?.storage_bytes).toBeGreaterThan(raw.length);
    });
    it('hashes credentials, rotates them, and deletes email data with the inbox', async () => {
        const { store, service } = make();
        const inbox = await service.createInbox('org-default', 'ws-default', 'user-local-owner', 'Preview inbox');
        expect(store.sqlite.findEmailInboxByUsername(inbox.smtp.username)?.password_hash).not.toBe(inbox.password);
        expect(await service.authenticate(inbox.smtp.username, inbox.password)).toBe(inbox.id);
        expect(await service.authenticate(inbox.smtp.username, 'wrong')).toBeNull();
        expect(service.settings('org-default', inbox.id)?.password).toBe(inbox.password);
        expect(store.sqlite.findEmailInboxByUsername(inbox.smtp.username)?.password_ciphertext).not.toBe(inbox.password);
        const rotated = await service.rotateCredentials('org-default', inbox.id);
        expect(rotated).not.toBeNull();
        expect(await service.authenticate(inbox.smtp.username, inbox.password)).toBeNull();
        expect(await service.authenticate(rotated.smtp.username, rotated.password)).toBe(inbox.id);
        expect(service.settings('org-default', inbox.id)?.password).toBe(rotated.password);
        expect(service.deleteInbox('org-default', inbox.id)).toBe(true);
        expect(service.settings('org-default', inbox.id)).toBeNull();
        expect(store.sqlite.listEmailInboxes('org-default', 'ws-default')).toHaveLength(0);
    });
    it('keeps messages, original source and credentials across restart and removes expired content', async () => {
        vi.stubEnv('MASTER_KEY_ENCRYPTION_KEY', 'email-restart-fixture-only');
        const dir = mkdtempSync(join(tmpdir(), 'silkkite-email-restart-'));
        const path = join(dir, 'email.sqlite');
        const gateway = { emitEmailUpdate: vi.fn() };
        let id = '', password = '', username = '', messageId = '';
        const raw = Buffer.from('From: app@example.test\r\nTo: qa@example.test\r\nSubject: Restart fixture\r\n\r\nPersist this captured email.');
        try {
            const first = new ControlPlaneStore(path);
            try {
                const service = new EmailSandboxService(first, gateway);
                const inbox = await service.createInbox('org-default', 'ws-default', 'user-local-owner', 'Persistent inbox');
                id = inbox.id;
                password = inbox.password;
                username = inbox.smtp.username;
                await service.storeMessage(id, raw, { envelope: { rcptTo: [{ address: 'qa@example.test' }] } });
                messageId = String(service.listMessages('org-default', id, '', 25, 0).items[0].id);
            }
            finally {
                first.onModuleDestroy();
            }
            const reopened = new ControlPlaneStore(path);
            try {
                const service = new EmailSandboxService(reopened, gateway);
                expect(service.listMessages('org-default', id, 'Restart', 25, 0).total).toBe(1);
                expect(service.getMessage('org-default', id, messageId)?.text).toContain('Persist');
                expect(service.source('org-default', id, messageId)?.equals(raw)).toBe(true);
                expect(await service.authenticate(username, password)).toBe(id);
                expect(service.settings('org-default', id)?.password).toBe(password);
                reopened.sqlite.cleanupCapturedEmails(new Date(Date.now() + 60000).toISOString());
                expect(service.source('org-default', id, messageId)).toBeNull();
                expect(reopened.sqlite.emailInboxUsage('org-default', id)).toBe(0);
            }
            finally {
                reopened.onModuleDestroy();
            }
        }
        finally {
            rmSync(dir, { recursive: true, force: true });
        }
    });
    it('rejects oversized, rate-limited and full-inbox submissions without storing a message', async () => {
        const { store, service } = make();
        const inbox = await service.createInbox('org-default', 'ws-default', 'user-local-owner', 'Limits');
        const session = { envelope: { rcptTo: [{ address: inbox.address }] } };
        await expect(service.storeMessage(inbox.id, Buffer.alloc(EMAIL_MAX_MESSAGE_BYTES + 1), session)).rejects.toMatchObject({ responseCode: 552 });
        const rate = vi.spyOn(store.sqlite, 'countEmailMessagesSince').mockReturnValue(EMAIL_MAX_MESSAGES_PER_HOUR);
        await expect(service.storeMessage(inbox.id, Buffer.from('Subject: Limited\r\n\r\nTest'), session)).rejects.toMatchObject({ responseCode: 452 });
        rate.mockRestore();
        const quota = vi.spyOn(store.sqlite, 'emailInboxUsage').mockReturnValue(EMAIL_MAX_INBOX_BYTES);
        await expect(service.storeMessage(inbox.id, Buffer.from('Subject: Full\r\n\r\nTest'), session)).rejects.toMatchObject({ responseCode: 452 });
        quota.mockRestore();
        expect(service.listMessages('org-default', inbox.id, '', 25, 0).total).toBe(0);
    });
});
//# sourceMappingURL=email-sandbox.test.js.map