import 'reflect-metadata';
import { mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, expect, it, vi } from 'vitest';
import { ControlPlaneStore } from './storage/control-plane-store.js';
import { BackupService } from './services/backup.service.js';
import { EmailSandboxService } from './email/email-sandbox.service.js';
afterEach(() => vi.unstubAllEnvs());
it('runs the offline restore CLI and recovers captured MIME, attachments, credentials and pre-restore safety copy', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'silkkite-audit-restore-'));
    vi.stubEnv('MASTER_KEY_ENCRYPTION_KEY', 'synthetic-audit-recovery-key');
    vi.stubEnv('BACKUP_DIR', join(dir, 'backups'));
    let store;
    try {
        store = new ControlPlaneStore(join(dir, 'source.sqlite'));
        const gateway = { emitEmailUpdate: vi.fn() };
        const service = new EmailSandboxService(store, gateway);
        const inbox = await service.createInbox('org-default', 'ws-default', 'user-local-owner', 'Recovery fixture');
        const raw = Buffer.from('From: bot@example.test\r\nTo: fixture@example.test\r\nSubject: Recovery fixture\r\nMIME-Version: 1.0\r\nContent-Type: multipart/mixed; boundary="fixture"\r\n\r\n--fixture\r\nContent-Type: text/plain\r\n\r\nRecovered body\r\n--fixture\r\nContent-Type: text/plain; name="note.txt"\r\nContent-Disposition: attachment; filename="note.txt"\r\n\r\nRecovered attachment\r\n--fixture--\r\n');
        await service.storeMessage(inbox.id, raw, { envelope: { rcptTo: [{ address: 'fixture@example.test' }] } });
        const messageId = String(service.listMessages('org-default', inbox.id, '', 25, 0).items[0].id);
        const backup = await new BackupService(store).create();
        store.onModuleDestroy();
        store = undefined;
        const target = join(dir, 'restore.sqlite');
        const previous = new ControlPlaneStore(target);
        previous.sqlite.createUser({ id: 'previous', email: 'previous@example.test', displayName: 'Safety fixture', passwordHash: 'fixture-hash', createdAt: new Date().toISOString() });
        previous.onModuleDestroy();
        const started = performance.now();
        const result = spawnSync(process.execPath, ['--import', 'tsx', 'src/cli-restore.ts'], { env: { ...process.env, SQLITE_DB_PATH: target, BACKUP_RESTORE_FILE: join(dir, 'backups', backup), CONFIRM_OFFLINE_RESTORE: 'true' }, encoding: 'utf8' });
        expect(result.status, result.stderr).toBe(0);
        const restored = new ControlPlaneStore(target);
        try {
            const recovered = new EmailSandboxService(restored, gateway);
            expect(recovered.source('org-default', inbox.id, messageId)?.equals(raw)).toBe(true);
            const message = recovered.getMessage('org-default', inbox.id, messageId);
            expect(message.text).toContain('Recovered body');
            expect(message.attachments).toHaveLength(1);
            expect(recovered.attachment('org-default', inbox.id, messageId, String(message.attachments[0].id))?.data.toString()).toContain('Recovered attachment');
            expect(await recovered.authenticate(inbox.smtp.username, inbox.password)).toBe(inbox.id);
            expect(recovered.settings('org-default', inbox.id)?.password).toBe(inbox.password);
            const db = new DatabaseSync(target, { readOnly: true });
            try {
                expect(db.prepare('PRAGMA integrity_check').get()).toMatchObject({ integrity_check: 'ok' });
                expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
            }
            finally {
                db.close();
            }
        }
        finally {
            restored.onModuleDestroy();
        }
        const safety = readdirSync(dir).find(name => name.startsWith('restore.sqlite.before-restore-'));
        expect(safety).toBeTruthy();
        const safetyStore = new ControlPlaneStore(join(dir, safety));
        try {
            expect(safetyStore.sqlite.findUserById('previous')?.id).toBe('previous');
        }
        finally {
            safetyStore.onModuleDestroy();
        }
        if (process.env.AUDIT_EVIDENCE_DIR)
            writeFileSync(join(process.env.AUDIT_EVIDENCE_DIR, 'recovery-measurement.json'), JSON.stringify({ fixtureOnly: true, restoreAndVerificationMs: Math.round(performance.now() - started), backupBytes: statSync(join(dir, 'backups', backup)).size, sourceMime: 'PASS', attachment: 'PASS', encryptedCredentialRecovery: 'PASS', safetyCopy: 'PASS', integrity: 'PASS', foreignKeys: 'PASS', rpoTarget: 'UNDECIDED', rtoTarget: 'UNDECIDED' }, null, 2));
    }
    finally {
        store?.onModuleDestroy();
        rmSync(dir, { recursive: true, force: true });
    }
});
it('refuses unconfirmed or corrupt restore input without changing the destination', () => {
    const dir = mkdtempSync(join(tmpdir(), 'silkkite-audit-invalid-restore-'));
    try {
        const target = join(dir, 'target.sqlite');
        const before = new ControlPlaneStore(target);
        before.onModuleDestroy();
        writeFileSync(join(dir, 'corrupt.sqlite'), 'not a database');
        for (const confirmation of ['false', 'true']) {
            const result = spawnSync(process.execPath, ['--import', 'tsx', 'src/cli-restore.ts'], { env: { ...process.env, SQLITE_DB_PATH: target, BACKUP_RESTORE_FILE: join(dir, 'corrupt.sqlite'), CONFIRM_OFFLINE_RESTORE: confirmation }, encoding: 'utf8' });
            expect(result.status).not.toBe(0);
            const db = new DatabaseSync(target, { readOnly: true });
            try {
                expect(db.prepare('PRAGMA integrity_check').get()).toMatchObject({ integrity_check: 'ok' });
            }
            finally {
                db.close();
            }
            expect(readdirSync(dir).some(name => name.includes('before-restore'))).toBe(false);
        }
    }
    finally {
        rmSync(dir, { recursive: true, force: true });
    }
});
//# sourceMappingURL=audit-recovery.test.js.map