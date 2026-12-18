import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { SqliteStorage } from './storage/sqlite-storage.js';
describe('platform report migration and retention', () => {
    it('upgrades existing storage repeatedly without changing users and remains readable by older SQL', () => {
        const dir = mkdtempSync(join(tmpdir(), 'admin-migration-'));
        const path = join(dir, 'db.sqlite');
        try {
            const initial = new SqliteStorage(path);
            initial.createUser({ id: 'preserved', email: 'preserved@example.com', displayName: 'Preserved', passwordHash: 'unchanged-hash', createdAt: new Date().toISOString() });
            initial.close();
            const old = new DatabaseSync(path);
            old.exec(`DROP TABLE captured_email_attachments; DROP TABLE captured_emails; DROP TABLE email_inboxes; DROP TABLE monitor_targets; ALTER TABLE monitors DROP COLUMN version; ALTER TABLE monitors DROP COLUMN notify_email; DROP TABLE user_sidebar_preferences; DROP TABLE catalog_publications; DROP TABLE design_rules; DROP TABLE catalog_imports; DROP TABLE managed_secrets; DROP TABLE organisation_audit; DROP TABLE spec_baselines; DROP TABLE collection_reviews; DROP TABLE monitor_policies; DROP TABLE monitor_samples; DROP TABLE docs_domains; DROP TABLE application_crash_reports; DROP TABLE email_delivery_events; DROP TABLE platform_audit; DROP INDEX idx_monitors_due;
        ALTER TABLE monitors DROP COLUMN next_run_at; ALTER TABLE monitors DROP COLUMN lease_until; ALTER TABLE monitors DROP COLUMN lease_owner;
        ALTER TABLE monitors DROP COLUMN alert_webhook_url; ALTER TABLE monitors DROP COLUMN last_alert_status;
        ALTER TABLE users DROP COLUMN platform_admin_seeded_at; ALTER TABLE users DROP COLUMN mfa_secret; ALTER TABLE users DROP COLUMN mfa_pending_secret;
        ALTER TABLE users DROP COLUMN mfa_last_step; ALTER TABLE users DROP COLUMN mfa_recovery_json; DELETE FROM schema_migrations WHERE version >= 10;`);
            old.close();
            for (let i = 0; i < 2; i++) {
                const storage = new SqliteStorage(path);
                expect(storage.findUserByEmail('preserved@example.com')?.passwordHash).toBe('unchanged-hash');
                expect(storage.listApplicationCrashes(0).total).toBe(0);
                storage.close();
            }
            const rollback = new DatabaseSync(path);
            expect(rollback.prepare('SELECT email, password_hash FROM users WHERE id = ?').get('preserved')).toBeTruthy();
            rollback.close();
        }
        finally {
            rmSync(dir, { recursive: true, force: true });
        }
    });
    it('adds the provisioning marker without automatically promoting an existing verified user', () => {
        const dir = mkdtempSync(join(tmpdir(), 'admin-marker-migration-'));
        const path = join(dir, 'db.sqlite');
        try {
            const initial = new SqliteStorage(path);
            initial.seedPlatformAdmin({ id: 'existing-admin-email', email: 'admin@silkkite.com', displayName: 'Existing', passwordHash: 'preserved-hash' });
            initial.close();
            const old = new DatabaseSync(path);
            old.exec('ALTER TABLE users DROP COLUMN platform_admin_seeded_at; DELETE FROM schema_migrations WHERE version = 11');
            old.close();
            for (let i = 0; i < 2; i++) {
                const storage = new SqliteStorage(path);
                expect(storage.findUserByEmail('admin@silkkite.com')?.passwordHash).toBe('preserved-hash');
                expect(storage.isEmailVerified('existing-admin-email')).toBe(true);
                expect(storage.isPlatformAdminSeeded('existing-admin-email')).toBe(false);
                storage.close();
            }
            const rollback = new DatabaseSync(path);
            expect(rollback.prepare('SELECT email, password_hash FROM users WHERE id = ?').get('existing-admin-email')).toBeTruthy();
            rollback.close();
        }
        finally {
            rmSync(dir, { recursive: true, force: true });
        }
    });
    it('keeps at most 1000 reports and removes expired reports during reads', () => {
        const dir = mkdtempSync(join(tmpdir(), 'admin-retention-'));
        const path = join(dir, 'db.sqlite');
        const storage = new SqliteStorage(path);
        try {
            const fixture = new DatabaseSync(path);
            fixture.exec('BEGIN');
            const insert = fixture.prepare('INSERT INTO application_crash_reports (id, source, error_name, location, frames_json, created_at) VALUES (?, ?, ?, ?, ?, ?)');
            for (let i = 0; i < 1001; i++)
                insert.run(`crash-${i}`, 'browser', 'Error', '/home', '[]', new Date().toISOString());
            fixture.exec('COMMIT');
            fixture.close();
            storage.recordApplicationCrash({ id: 'newest', source: 'browser', errorName: 'Error', location: '/home', frames: [] });
            expect(storage.listApplicationCrashes(0).total).toBe(1000);
            const db = new DatabaseSync(path);
            db.prepare('UPDATE application_crash_reports SET created_at = ?').run(new Date(Date.now() - 31 * 86400_000).toISOString());
            db.close();
            expect(storage.listApplicationCrashes(0).total).toBe(0);
        }
        finally {
            storage.close();
            rmSync(dir, { recursive: true, force: true });
        }
    });
});
//# sourceMappingURL=platform-admin-storage.test.js.map