var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
import { Inject, Injectable } from '@nestjs/common';
import { randomBytes, randomUUID, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { simpleParser } from 'mailparser';
import { ControlPlaneStore } from '../storage/control-plane-store.js';
import { SyncGateway } from '../modules/sync.gateway.js';
import { openSecret, sealSecret } from '../auth/encryption.js';
const scrypt = promisify(scryptCallback);
export const EMAIL_MAX_MESSAGE_BYTES = Number(process.env.EMAIL_MAX_MESSAGE_BYTES ?? 10 * 1024 * 1024);
export const EMAIL_MAX_INBOX_BYTES = Number(process.env.EMAIL_MAX_INBOX_BYTES ?? 25 * 1024 * 1024);
export const EMAIL_RETENTION_DAYS = Number(process.env.EMAIL_RETENTION_DAYS ?? 30);
export const EMAIL_MAX_MESSAGES_PER_HOUR = Number(process.env.EMAIL_MAX_MESSAGES_PER_HOUR ?? 120);
export const EMAIL_SMTP_PORT = Number(process.env.EMAIL_SMTP_PORT ?? 2525);
for (const [key, value, min, max] of [
    ['EMAIL_MAX_MESSAGE_BYTES', EMAIL_MAX_MESSAGE_BYTES, 1024, 100 * 1024 * 1024],
    ['EMAIL_MAX_INBOX_BYTES', EMAIL_MAX_INBOX_BYTES, 1024, 1024 * 1024 * 1024],
    ['EMAIL_RETENTION_DAYS', EMAIL_RETENTION_DAYS, 1, 3650],
    ['EMAIL_MAX_MESSAGES_PER_HOUR', EMAIL_MAX_MESSAGES_PER_HOUR, 1, 10000],
    ['EMAIL_SMTP_PORT', EMAIL_SMTP_PORT, 1, 65535],
]) {
    if (!Number.isSafeInteger(value) || value < min || value > max)
        throw new Error(`${key} must be an integer from ${min} to ${max}`);
}
const addresses = (value) => {
    if (!value || typeof value !== 'object' || !('value' in value) || !Array.isArray(value.value))
        return [];
    return (value.value).map((item) => ({ name: item.name ?? '', address: item.address ?? '' }));
};
const slug = (name) => name.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 32) || 'inbox';
const json = (value) => JSON.stringify(value);
const fromJson = (value) => typeof value === 'string' ? JSON.parse(value) : value;
const asBuffer = (value) => Buffer.isBuffer(value) ? value : Buffer.from(value);
let EmailSandboxService = class EmailSandboxService {
    store;
    gateway;
    cleanupTimer;
    domain = process.env.EMAIL_SMTP_DOMAIN ?? 'sandbox.local';
    constructor(store, gateway) {
        this.store = store;
        this.gateway = gateway;
    }
    onModuleInit() {
        this.cleanupTimer = setInterval(() => this.cleanupExpired(), 60 * 60 * 1000);
        this.cleanupTimer.unref();
        this.cleanupExpired();
    }
    onModuleDestroy() { if (this.cleanupTimer)
        clearInterval(this.cleanupTimer); }
    cleanupExpired() {
        const cutoff = new Date(Date.now() - EMAIL_RETENTION_DAYS * 24 * 60 * 60 * 1000).toISOString();
        try {
            this.store.sqlite.cleanupCapturedEmails(cutoff);
        }
        catch (error) {
            console.error('Email sandbox cleanup failed', error instanceof Error ? error.name : 'unknown');
        }
    }
    smtpSettings(username) {
        return { host: process.env.EMAIL_SMTP_HOST ?? 'localhost', port: EMAIL_SMTP_PORT, secure: false, requireStartTls: process.env.NODE_ENV === 'production', username };
    }
    async createInbox(organisationId, workspaceId, createdBy, name) {
        if (!this.store.getWorkspaceForOrg(workspaceId, organisationId))
            throw new Error('Workspace not found');
        const id = randomUUID();
        const username = `in_${randomBytes(12).toString('hex')}`;
        const password = randomBytes(24).toString('base64url');
        const salt = randomBytes(16);
        const hash = Buffer.from(await scrypt(password, salt, 64)).toString('hex');
        const address = `${slug(name)}-${randomBytes(4).toString('hex')}@${this.domain}`;
        this.store.sqlite.createEmailInbox({ id, organisationId, workspaceId, createdBy, name, address, username, passwordHash: `${salt.toString('hex')}:${hash}`, passwordCiphertext: sealSecret(password, `email-inbox:${id}`), now: new Date().toISOString() });
        return { id, name, address, smtp: this.smtpSettings(username), password, storageLimitBytes: EMAIL_MAX_INBOX_BYTES, retentionDays: EMAIL_RETENTION_DAYS };
    }
    async authenticate(username, password) {
        const row = this.store.sqlite.findEmailInboxByUsername(username);
        if (!row)
            return null;
        const [saltHex, hashHex] = String(row.password_hash).split(':');
        if (!saltHex || !hashHex)
            return null;
        const expected = Buffer.from(hashHex, 'hex');
        const actual = Buffer.from(await scrypt(password, Buffer.from(saltHex, 'hex'), expected.length));
        return actual.length === expected.length && timingSafeEqual(actual, expected) ? String(row.id) : null;
    }
    listInboxes(organisationId, workspaceId) {
        if (!this.store.getWorkspaceForOrg(workspaceId, organisationId))
            return null;
        return this.store.sqlite.listEmailInboxes(organisationId, workspaceId).map((row) => ({ id: row.id, name: row.name, address: row.address, createdAt: row.created_at, messageCount: Number(row.message_count), storageBytes: Number(row.storage_bytes), storageLimitBytes: EMAIL_MAX_INBOX_BYTES }));
    }
    settings(organisationId, inboxId) {
        const inbox = this.store.sqlite.findEmailInbox(organisationId, inboxId);
        if (!inbox)
            return null;
        return { id: inbox.id, name: inbox.name, address: inbox.address, smtp: this.smtpSettings(String(inbox.username)), password: inbox.password_ciphertext ? openSecret(String(inbox.password_ciphertext), `email-inbox:${inboxId}`) : null, storageBytes: this.store.sqlite.emailInboxUsage(organisationId, inboxId) ?? 0, storageLimitBytes: EMAIL_MAX_INBOX_BYTES, retentionDays: EMAIL_RETENTION_DAYS };
    }
    renameInbox(organisationId, inboxId, name) {
        if (!this.store.sqlite.renameEmailInbox(organisationId, inboxId, name, new Date().toISOString()))
            return false;
        this.emitUpdate(organisationId, inboxId);
        return true;
    }
    async rotateCredentials(organisationId, inboxId) {
        const username = `in_${randomBytes(12).toString('hex')}`;
        const password = randomBytes(24).toString('base64url');
        const salt = randomBytes(16);
        const hash = Buffer.from(await scrypt(password, salt, 64)).toString('hex');
        if (!this.store.sqlite.rotateEmailInboxCredentials(organisationId, inboxId, username, `${salt.toString('hex')}:${hash}`, sealSecret(password, `email-inbox:${inboxId}`), new Date().toISOString()))
            return null;
        this.emitUpdate(organisationId, inboxId);
        return { smtp: this.smtpSettings(username), password };
    }
    deleteInbox(organisationId, inboxId) { const deleted = this.store.sqlite.deleteEmailInbox(organisationId, inboxId); if (deleted)
        this.emitUpdate(organisationId, inboxId); return deleted; }
    inboxRole(organisationId, inboxId) {
        const inbox = this.store.sqlite.findEmailInbox(organisationId, inboxId);
        if (!inbox)
            return null;
        return 'EDITOR';
    }
    listMessages(organisationId, inboxId, query, limit, offset) {
        if (!this.store.sqlite.findEmailInbox(organisationId, inboxId))
            return null;
        const result = this.store.sqlite.listCapturedEmails(organisationId, inboxId, query, limit, offset);
        return { items: result.rows.map((row) => ({ id: row.id, from: fromJson(row.from_json), to: fromJson(row.to_json), cc: fromJson(row.cc_json), envelopeRecipients: fromJson(row.envelope_recipients_json), subject: row.subject, receivedAt: row.received_at })), total: result.total, limit, offset };
    }
    getMessage(organisationId, inboxId, messageId) {
        const result = this.store.sqlite.getCapturedEmail(organisationId, inboxId, messageId);
        if (!result)
            return null;
        const row = result.row;
        // mailparser embeds current CID images on ingestion. Resolve legacy references too,
        // using only attachment bytes from this already-authorised message; never fetch URLs.
        const embedded = new Map();
        const html = String(row.html_body).replace(/\bcid:([^\s"'<>)]*)/gi, (reference, encodedId) => {
            let cid;
            try {
                cid = decodeURIComponent(encodedId);
            }
            catch {
                return reference;
            }
            if (embedded.has(cid))
                return embedded.get(cid);
            const image = result.attachments.find(a => String(a.content_id).replace(/^<|>$/g, '') === cid && /^image\/(png|jpeg|gif|webp|avif|svg\+xml)$/i.test(String(a.content_type)));
            if (!image)
                return reference;
            const attachment = this.store.sqlite.getCapturedEmailAttachment(organisationId, inboxId, messageId, String(image.id));
            if (!attachment)
                return reference;
            const data = `data:${String(image.content_type).toLowerCase()};base64,${asBuffer(attachment.content).toString('base64')}`;
            embedded.set(cid, data);
            return data;
        });
        return { id: row.id, from: fromJson(row.from_json), to: fromJson(row.to_json), cc: fromJson(row.cc_json), envelopeRecipients: fromJson(row.envelope_recipients_json), subject: row.subject, headers: fromJson(row.headers_json), text: row.text_body, html, messageId: row.message_id, receivedAt: row.received_at, attachments: result.attachments.map((a) => ({ id: a.id, filename: a.filename, contentType: a.content_type, sizeBytes: a.size_bytes, contentId: a.content_id, isInline: Boolean(a.is_inline) })) };
    }
    attachment(organisationId, inboxId, messageId, attachmentId) {
        const result = this.store.sqlite.getCapturedEmailAttachment(organisationId, inboxId, messageId, attachmentId);
        if (!result)
            return null;
        return { filename: String(result.filename), contentType: String(result.content_type), data: asBuffer(result.content) };
    }
    source(organisationId, inboxId, messageId) {
        const result = this.store.sqlite.getCapturedEmailSource(organisationId, inboxId, messageId);
        return result ? asBuffer(result.raw_email) : null;
    }
    deleteMessage(organisationId, inboxId, messageId) { const deleted = this.store.sqlite.deleteCapturedEmail(organisationId, inboxId, messageId); if (deleted)
        this.emitUpdate(organisationId, inboxId); return deleted; }
    clearMessages(organisationId, inboxId) { const count = this.store.sqlite.clearCapturedEmails(organisationId, inboxId); if (count)
        this.emitUpdate(organisationId, inboxId); return count; }
    emitUpdate(organisationId, inboxId, messageId) { this.gateway.emitEmailUpdate(organisationId, { inboxId, messageId }); }
    async storeMessage(inboxId, raw, session) {
        if (raw.length > EMAIL_MAX_MESSAGE_BYTES)
            throw Object.assign(new Error('Message exceeds configured size limit'), { responseCode: 552 });
        const inbox = this.store.sqlite.findEmailInboxById(inboxId);
        if (!inbox)
            throw Object.assign(new Error('Inbox not found'), { responseCode: 451 });
        const organisationId = String(inbox.organisation_id);
        if (this.store.sqlite.countEmailMessagesSince(inboxId, new Date(Date.now() - 60 * 60 * 1000).toISOString()) >= EMAIL_MAX_MESSAGES_PER_HOUR)
            throw Object.assign(new Error('Inbox hourly message limit reached'), { responseCode: 452 });
        const parsed = await simpleParser(raw, { skipHtmlToText: true, skipTextToHtml: true });
        const id = randomUUID();
        const attachments = parsed.attachments.map((a) => ({ id: randomUUID(), filename: a.filename ?? 'attachment', contentType: a.contentType, content: a.content, size: a.size, contentId: a.cid ?? '', inline: Boolean(a.related) }));
        const used = this.store.sqlite.emailInboxUsage(organisationId, inboxId) ?? 0;
        if (used + raw.length + attachments.reduce((sum, item) => sum + item.size, 0) > EMAIL_MAX_INBOX_BYTES)
            throw Object.assign(new Error('Inbox storage quota exceeded'), { responseCode: 452 });
        this.store.sqlite.saveCapturedEmail({ id, inboxId, from: json(addresses(parsed.from)), to: json(addresses(parsed.to)), cc: json(addresses(parsed.cc)), recipients: json(session.envelope.rcptTo.map((r) => r.address)), subject: parsed.subject ?? '', headers: json([...parsed.headerLines].map((h) => ({ key: h.key, line: h.line }))), text: parsed.text ?? '', html: typeof parsed.html === 'string' ? parsed.html : '', messageId: parsed.messageId ?? '', raw, receivedAt: new Date().toISOString(), attachments });
        this.emitUpdate(organisationId, inboxId, id);
    }
};
EmailSandboxService = __decorate([
    Injectable(),
    __param(0, Inject(ControlPlaneStore)),
    __param(1, Inject(SyncGateway)),
    __metadata("design:paramtypes", [ControlPlaneStore,
        SyncGateway])
], EmailSandboxService);
export { EmailSandboxService };
//# sourceMappingURL=email-sandbox.service.js.map