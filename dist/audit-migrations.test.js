import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, expect, it, vi } from 'vitest';
import { ControlPlaneStore } from './storage/control-plane-store.js';
import { WorkspaceSchema } from './contracts/index.js';
import { EmailSandboxService } from './email/email-sandbox.service.js';
afterEach(() => vi.unstubAllEnvs());
it('upgrades version-22 captured email through 025 without losing messages or crossing organisations, and can reopen twice', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'silkkite-legacy-email-'));
    const path = join(dir, 'legacy.sqlite');
    vi.stubEnv('MASTER_KEY_ENCRYPTION_KEY', 'migration-fixture-only');
    const gateway = { emitEmailUpdate: vi.fn() };
    const raw = Buffer.from('From: app@example.test\r\nTo: capture@example.test\r\nSubject: Legacy fixture\r\nMIME-Version: 1.0\r\nContent-Type: multipart/mixed; boundary="old"\r\n\r\n--old\r\nContent-Type: text/plain\r\n\r\nPreserve me\r\n--old\r\nContent-Disposition: attachment; filename="old.txt"\r\nContent-Type: text/plain\r\n\r\nLegacy attachment\r\n--old--\r\n');
    const records = [];
    try {
        const initial = new ControlPlaneStore(path);
        try {
            const service = new EmailSandboxService(initial, gateway);
            for (const [org, workspace] of [['org-default', 'ws-default'], ['org-second', 'ws-second']]) {
                initial.sqlite.upsertWorkspace(WorkspaceSchema.parse({ id: workspace, organisationId: org, projectId: 'migration', name: workspace }));
                const inbox = await service.createInbox(org, workspace, 'user-local-owner', 'Legacy');
                await service.storeMessage(inbox.id, raw, { envelope: { rcptTo: [{ address: 'capture@example.test' }] } });
                records.push({ org: org, workspace: workspace, inbox: inbox.id, username: inbox.smtp.username, password: inbox.password, message: String(service.listMessages(org, inbox.id, '', 25, 0).items[0].id) });
            }
        }
        finally {
            initial.onModuleDestroy();
        }
        // Reconstruct the version-22 shape; this fixture retains independently saved MIME and credentials.
        const legacy = new DatabaseSync(path);
        try {
            legacy.exec(`PRAGMA foreign_keys = OFF;
        DROP INDEX idx_email_inboxes_org;
        ALTER TABLE email_inboxes DROP COLUMN workspace_id;
        ALTER TABLE email_inboxes DROP COLUMN password_ciphertext;
        ALTER TABLE captured_email_attachments DROP COLUMN content_id;
        ALTER TABLE captured_email_attachments DROP COLUMN is_inline;
        CREATE INDEX idx_email_inboxes_org ON email_inboxes(organisation_id, created_at DESC);
        DELETE FROM schema_migrations WHERE version >= 23;`);
        }
        finally {
            legacy.close();
        }
        for (let restart = 0; restart < 2; restart++) {
            const upgraded = new ControlPlaneStore(path);
            try {
                const service = new EmailSandboxService(upgraded, gateway);
                for (const record of records) {
                    expect(upgraded.sqlite.listEmailInboxes(record.org, record.workspace)).toHaveLength(1);
                    expect(service.source(record.org, record.inbox, record.message)?.equals(raw)).toBe(true);
                    expect(service.getMessage(record.org, record.inbox, record.message)?.attachments).toHaveLength(1);
                    expect(service.getMessage('unrelated-org', record.inbox, record.message)).toBeNull();
                    expect(await service.authenticate(record.username, record.password)).toBe(record.inbox);
                    expect(service.settings(record.org, record.inbox)?.password).toBeNull();
                }
            }
            finally {
                upgraded.onModuleDestroy();
            }
            const check = new DatabaseSync(path);
            try {
                expect(check.prepare('PRAGMA integrity_check').get()).toMatchObject({ integrity_check: 'ok' });
                expect(check.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
                expect(check.prepare('SELECT count(*) AS total FROM schema_migrations WHERE version >= 23').get()).toMatchObject({ total: 3 });
            }
            finally {
                check.close();
            }
        }
    }
    finally {
        rmSync(dir, { recursive: true, force: true });
    }
});
//# sourceMappingURL=audit-migrations.test.js.map