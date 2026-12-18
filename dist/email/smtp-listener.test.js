import { afterEach, describe, expect, it, vi } from 'vitest';
import nodemailer from 'nodemailer';
import { ControlPlaneStore } from '../storage/control-plane-store.js';
import { EmailSandboxService } from './email-sandbox.service.js';
import { createSmtpServer } from './smtp-listener.js';
describe('authenticated email capture over SMTP', () => {
    let server;
    let store;
    afterEach(async () => { if (server)
        await new Promise(resolve => server.close(() => resolve())); server = undefined; store?.onModuleDestroy(); store = undefined; vi.unstubAllEnvs(); });
    it('accepts development credentials without TLS, captures MIME images, rejects revoked credentials, and never relays', async () => {
        vi.stubEnv('NODE_ENV', 'test');
        vi.stubEnv('MASTER_KEY_ENCRYPTION_KEY', 'smtp-capture-fixture-only');
        vi.stubEnv('EMAIL_SMTP_TLS_KEY', '');
        vi.stubEnv('EMAIL_SMTP_TLS_CERT', '');
        store = new ControlPlaneStore(':memory:');
        const service = new EmailSandboxService(store, { emitEmailUpdate: vi.fn() });
        const inbox = await service.createInbox('org-default', 'ws-default', 'user-local-owner', 'SMTP fixture');
        server = await createSmtpServer(service);
        await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
        const port = server.server.address().port;
        const transport = (username, password) => nodemailer.createTransport({ host: '127.0.0.1', port, secure: false, ignoreTLS: true, auth: { user: username, pass: password }, connectionTimeout: 3000, socketTimeout: 3000 });
        const mail = { from: 'fixture@example.test', to: 'never-deliver@example.test', subject: 'Captured welcome', html: '<h1>Welcome</h1><img src="cid:logo@test">', attachments: [{ filename: 'logo.png', content: Buffer.from('iVBORw0KGgo=', 'base64'), cid: 'logo@test', contentType: 'image/png' }] };
        const result = await transport(inbox.smtp.username, inbox.password).sendMail(mail);
        expect(result.accepted).toContain('never-deliver@example.test');
        const list = service.listMessages('org-default', inbox.id, 'Captured', 25, 0);
        expect(list.total).toBe(1);
        const captured = service.getMessage('org-default', inbox.id, String(list.items[0].id));
        expect(captured.html).toContain('data:image/png;base64,');
        expect(captured.envelopeRecipients).toEqual(['never-deliver@example.test']);
        expect(service.source('org-default', inbox.id, String(captured.id))?.toString()).toContain('Subject: Captured welcome');
        const rotated = await service.rotateCredentials('org-default', inbox.id);
        await expect(transport(inbox.smtp.username, inbox.password).sendMail(mail)).rejects.toThrow();
        await transport(rotated.smtp.username, rotated.password).sendMail(mail);
        expect(service.listMessages('org-default', inbox.id, '', 25, 0).total).toBe(2);
        expect(service.clearMessages('org-default', inbox.id)).toBe(2);
        expect(store.sqlite.emailInboxUsage('org-default', inbox.id)).toBe(0);
    });
    it('requires explicit TLS certificates for production', async () => {
        vi.stubEnv('NODE_ENV', 'production');
        vi.stubEnv('EMAIL_SMTP_TLS_KEY', '');
        vi.stubEnv('EMAIL_SMTP_TLS_CERT', '');
        await expect(createSmtpServer({})).rejects.toThrow('required in production');
    });
    it('rejects receipt when durable storage fails and keeps internal errors out of the SMTP response', async () => {
        vi.stubEnv('NODE_ENV', 'test');
        vi.stubEnv('EMAIL_SMTP_TLS_KEY', '');
        vi.stubEnv('EMAIL_SMTP_TLS_CERT', '');
        const service = { authenticate: vi.fn().mockResolvedValue('fixture-inbox'), storeMessage: vi.fn().mockRejectedValue(new Error('private-database-path-fixture')) };
        server = await createSmtpServer(service);
        await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
        const port = server.server.address().port;
        const tx = nodemailer.createTransport({ host: '127.0.0.1', port, secure: false, ignoreTLS: true, auth: { user: 'fixture', pass: 'fixture' }, connectionTimeout: 3000, socketTimeout: 3000 });
        const result = await tx.sendMail({ from: 'app@example.test', to: 'qa@example.test', subject: 'Must not acknowledge', text: 'Fixture' }).catch((error) => error);
        expect(result).toMatchObject({ responseCode: 451 });
        expect(String(result)).not.toContain('private-database-path-fixture');
    });
});
//# sourceMappingURL=smtp-listener.test.js.map