import 'reflect-metadata';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import nodemailer from 'nodemailer';
import { renderAccountEmail } from './auth/email-template.js';
import { AccountEmail } from './auth/account-email.js';
import { IdentityController } from './modules/identity.controller.js';
import { ControlPlaneStore } from './storage/control-plane-store.js';
import { SqliteStorage } from './storage/sqlite-storage.js';
const digest = (s) => createHash('sha256').update(s).digest('hex');
const req = { headers: { 'user-agent': 'email-test' } };
describe('account email delivery and token lifecycle', () => {
    let store;
    let controller;
    const sent = [];
    const sendMail = vi.fn(async (mail) => { sent.push(mail); return { accepted: ['developer@example.com'] }; });
    beforeEach(() => {
        vi.stubEnv('NODE_ENV', 'production');
        vi.stubEnv('SMTP_HOST', 'mail.arogio.com');
        vi.stubEnv('SMTP_USER', 'info@arogio.com');
        vi.stubEnv('SMTP_PASSWORD', 'test-only-password');
        vi.stubEnv('SMTP_PORT', '465');
        vi.stubEnv('SMTP_SECURE', 'true');
        vi.stubEnv('FRONTEND_URL', 'https://silkkite.arogio.com');
        vi.stubEnv('JWT_SIGNING_SECRET', 'test-only-jwt-secret-at-least-thirty-two-characters');
        vi.stubEnv('POSTPECKER_EXPOSE_RESET_TOKEN', 'true');
        sent.length = 0;
        sendMail.mockClear();
        vi.spyOn(nodemailer, 'createTransport').mockReturnValue({ sendMail });
        store = new ControlPlaneStore(':memory:');
        controller = new IdentityController(store);
    });
    afterEach(() => { store.onModuleDestroy(); vi.restoreAllMocks(); vi.unstubAllEnvs(); });
    const input = { email: 'developer@example.com', password: 'old-password-123' };
    const tokenFrom = (text, kind) => new URL(text.match(/https:\/\/\S+/)[0]).hash.slice(1).split(`${kind}=`)[1];
    it('rejects weak signup and reset passwords without consuming the reset link', async () => {
        for (const password of ['short1', 'abcdefgh', '12345678', 'a1' + 'x'.repeat(127)]) {
            await expect(controller.register(req, { ...input, password })).rejects.toThrow();
        }
        await controller.register(req, input);
        await controller.forgotPassword({ email: input.email });
        const token = tokenFrom(sent[1].text, 'reset');
        await expect(controller.resetPassword({ token, newPassword: 'abcdefgh' })).rejects.toThrow();
        expect((await controller.resetPassword({ token, newPassword: 'valid-password-123' })).ok).toBe(true);
    });
    it('sends a TLS verification link at signup, stores only its hash, and consumes it once', async () => {
        const result = await controller.register(req, input);
        expect(result.verificationEmailSent).toBe(true);
        expect(sent[0].subject).toContain('Verify');
        expect(sent[0].text).toContain('https://silkkite.arogio.com/home#verify=');
        const token = tokenFrom(sent[0].text, 'verify');
        expect(JSON.stringify(result)).not.toContain(token);
        expect(store.sqlite.isEmailVerified(result.user.userId)).toBe(false);
        expect((await controller.verifyEmail({ token })).ok).toBe(true);
        expect(store.sqlite.isEmailVerified(result.user.userId)).toBe(true);
        await expect(controller.verifyEmail({ token })).rejects.toThrow();
        await controller.resendVerification({ email: input.email });
        expect(sent).toHaveLength(2);
        expect(sent[1].subject).toContain('Welcome to SilkKite');
        expect(nodemailer.createTransport).toHaveBeenCalledWith(expect.objectContaining({
            host: 'mail.arogio.com', port: 465, secure: true, requireTLS: true,
            tls: { minVersion: 'TLSv1.2', rejectUnauthorized: true }, debug: false,
        }));
    });
    it('emails reset links without exposing tokens, limits repeat emails, revokes sessions and rejects reuse', async () => {
        const registered = await controller.register(req, input);
        const response = await controller.forgotPassword({ email: input.email });
        expect(response).not.toHaveProperty('resetToken');
        expect(sent[1].text).toContain('15 minutes');
        const token = tokenFrom(sent[1].text, 'reset');
        expect(store.sqlite.findValidPasswordResetByTokenHash(token, new Date().toISOString())).toBeNull();
        expect(store.sqlite.findValidPasswordResetByTokenHash(digest(token), new Date().toISOString())).toBeTruthy();
        await controller.forgotPassword({ email: input.email });
        expect(sent).toHaveLength(2);
        const unknown = await controller.forgotPassword({ email: 'missing@example.com' });
        expect(unknown).toEqual(response);
        await controller.resetPassword({ token, newPassword: 'new-password-456' });
        expect(sent[2].subject).toBe('Your SilkKite password was changed');
        expect(sent[2].text).not.toContain(token);
        expect(store.sqlite.getActiveSession(registered.user.userId)).toBeNull();
        await expect(controller.resetPassword({ token, newPassword: 'other-password-123' })).rejects.toThrow();
        expect(() => controller.loginWithPassword(req, input)).toThrow();
        expect(controller.loginWithPassword(req, { ...input, password: 'new-password-456' }).accessToken).toBeTruthy();
    });
    it('rejects expired verification and reset links and invalidates older verification tokens', async () => {
        const registered = await controller.register(req, input);
        const original = tokenFrom(sent[0].text, 'verify');
        const expired = new Date(Date.now() - 60_000).toISOString();
        store.sqlite.createEmailVerification(registered.user.userId, digest('expired'), expired, expired);
        await expect(controller.verifyEmail({ token: original })).rejects.toThrow();
        await expect(controller.verifyEmail({ token: 'expired' })).rejects.toThrow();
        store.sqlite.createPasswordReset({ id: 'expired', userId: registered.user.userId, email: input.email, tokenHash: digest('expired'), expiresAt: expired, createdAt: expired });
        await expect(controller.resetPassword({ token: 'expired', newPassword: 'new-password-123' })).rejects.toThrow();
        await controller.resendVerification({ email: input.email });
        expect(sent).toHaveLength(2);
        expect((await controller.verifyEmail({ token: tokenFrom(sent[1].text, 'verify') })).ok).toBe(true);
    });
    it('keeps accounts usable on mail failure and returns generic reset responses without logging secrets', async () => {
        const log = vi.spyOn(console, 'warn').mockImplementation(() => { });
        sendMail.mockRejectedValueOnce(new Error('test-only-password and private token'));
        const result = await controller.register(req, input);
        expect(result.verificationEmailSent).toBe(false);
        sendMail.mockRejectedValueOnce(new Error('sensitive SMTP failure'));
        expect(await controller.forgotPassword({ email: input.email })).toEqual(await controller.forgotPassword({ email: 'missing@example.com' }));
        expect(JSON.stringify(log.mock.calls)).not.toMatch(/test-only-password|private token|sensitive SMTP failure/);
        expect(controller.loginWithPassword(req, input).accessToken).toBeTruthy();
    });
    it('emails team invitations, enforces recipient ownership, and keeps invites usable after delivery failure', async () => {
        const owner = await controller.register(req, input);
        const ownerReq = { ...req, authUser: owner.user };
        const invite = await controller.createInvitation(ownerReq, owner.user.organisationId, { email: 'teammate@example.com', role: 'EDITOR' });
        expect(invite.emailSent).toBe(true);
        expect(sent[1].text).toContain(`/home#invite=${invite.token}`);
        expect(sent[1].text).toContain(input.email);
        expect(() => controller.acceptInvitation(ownerReq, { token: invite.token })).toThrow('Sign in using the email address');
        const teammate = await controller.register(req, { email: 'teammate@example.com', password: 'another-password-123' });
        const accepted = controller.acceptInvitation({ ...req, authUser: teammate.user }, { token: invite.token });
        expect(accepted.organisation.id).toBe(owner.user.organisationId);
        expect(store.sqlite.listOrgMembers()).toEqual(expect.arrayContaining([expect.objectContaining({ userId: teammate.user.userId, organisationId: owner.user.organisationId })]));
        vi.spyOn(console, 'warn').mockImplementation(() => { });
        sendMail.mockRejectedValueOnce(new Error('mail unavailable'));
        const failed = await controller.createInvitation(ownerReq, owner.user.organisationId, { email: 'other@example.com', role: 'VIEWER' });
        expect(failed.emailSent).toBe(false);
        expect(store.sqlite.findInvitationByToken(failed.token)?.status).toBe('pending');
    });
    it('does not undo a successful reset when the security notification fails', async () => {
        await controller.register(req, input);
        await controller.forgotPassword({ email: input.email });
        const token = tokenFrom(sent[1].text, 'reset');
        vi.spyOn(console, 'warn').mockImplementation(() => { });
        sendMail.mockRejectedValueOnce(new Error('mail unavailable'));
        expect((await controller.resetPassword({ token, newPassword: 'changed-password-123' })).ok).toBe(true);
        expect(controller.loginWithPassword(req, { ...input, password: 'changed-password-123' }).accessToken).toBeTruthy();
    });
    it('does not attempt SMTP authentication with an empty password', async () => {
        vi.stubEnv('SMTP_PASSWORD', '');
        expect(await new AccountEmail().send(input.email, 'reset', 'token')).toBe(false);
        expect(nodemailer.createTransport).not.toHaveBeenCalled();
    });
});
describe('email verification migration compatibility', () => {
    it('preserves existing users, runs once, and remains readable by older SQL', () => {
        const dir = mkdtempSync(join(tmpdir(), 'silkkite-email-migration-'));
        const path = join(dir, 'test.sqlite');
        try {
            const initial = new SqliteStorage(path);
            initial.createUser({ id: 'existing', email: 'existing@example.com', displayName: 'Existing', passwordHash: 'existing-hash', createdAt: new Date().toISOString() });
            initial.close();
            const oldDb = new DatabaseSync(path);
            oldDb.exec('DROP TABLE email_verifications; ALTER TABLE users DROP COLUMN email_verified_at; DELETE FROM schema_migrations WHERE version = 9;');
            oldDb.close();
            for (let i = 0; i < 2; i++) {
                const migrated = new SqliteStorage(path);
                expect(migrated.findUserByEmail('existing@example.com')?.passwordHash).toBe('existing-hash');
                migrated.close();
            }
            const rollback = new DatabaseSync(path);
            expect(rollback.prepare('SELECT email, password_hash FROM users WHERE id = ?').get('existing')).toBeTruthy();
            rollback.close();
        }
        finally {
            rmSync(dir, { recursive: true, force: true });
        }
    });
});
describe('transactional email templates', () => {
    it('escapes untrusted invitation details and provides responsive HTML, plain text, and a fallback link', () => {
        const message = renderAccountEmail('invite', 'https://silkkite.arogio.com', 'pp_inv_abc', { teamName: '<script>attack</script>', invitedBy: 'A & B', role: 'EDITOR' });
        expect(message.html).not.toContain('<script>');
        expect(message.html).toContain('&lt;script&gt;attack&lt;/script&gt;');
        expect(message.html).toContain('A &amp; B');
        expect(message.html).toContain('max-width:600px');
        expect(message.html).toContain('role="presentation"');
        expect(message.text).toContain('https://silkkite.arogio.com/home#invite=pp_inv_abc');
        expect(message.html).toContain('Copy this link');
    });
    it('gives every lifecycle email its own action and meaningful text version', () => {
        for (const kind of ['verify', 'reset', 'invite', 'welcome', 'password-changed']) {
            const message = renderAccountEmail(kind, 'https://silkkite.arogio.com', 'token');
            expect(message.subject.length).toBeGreaterThan(10);
            expect(message.text).toContain('SilkKite');
            expect(message.html).not.toMatch(/<script|<form|<iframe|javascript:/i);
            expect(message.html).toContain('charset="utf-8"');
        }
    });
});
//# sourceMappingURL=account-email.test.js.map