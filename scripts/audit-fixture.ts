import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import http from 'node:http';
import { randomBytes } from 'node:crypto';
import { AppModule } from '../src/app.module.js';
import { ControlPlaneStore } from '../src/storage/control-plane-store.js';
import { hashPassword } from '../src/auth/password.js';
import { CollectionSchema, RequestDefinitionSchema, WorkspaceSchema } from '../src/contracts/index.js';
import { EmailSandboxService } from '../src/email/email-sandbox.service.js';
import { startSmtpListener } from '../src/email/smtp-listener.js';
import { browserMethodOverride } from '../src/common/browser-method-override.js';
import type { SMTPServerSession } from 'smtp-server';

if (process.env.SILKKITE_AUDIT_FIXTURE !== 'true' || process.env.NODE_ENV !== 'test') throw new Error('This disposable fixture requires SILKKITE_AUDIT_FIXTURE=true and NODE_ENV=test.');
const dir = mkdtempSync(join(tmpdir(), 'silkkite-browser-audit-'));
const apiPort = Number(process.env.AUDIT_API_PORT ?? 4100);
const targetPort = Number(process.env.AUDIT_TARGET_PORT ?? 4101);
Object.assign(process.env, { SQLITE_DB_PATH: join(dir, 'fixture.sqlite'), BACKUP_ENABLED: 'false', MONITOR_SCHEDULER_ENABLED: 'false', REQUIRE_AUTH: 'true', ALLOW_LOCALHOST_EXECUTION: 'true', MASTER_KEY_ENCRYPTION_KEY: randomBytes(32).toString('base64'), JWT_SIGNING_SECRET: randomBytes(48).toString('base64') });
const app = await NestFactory.create(AppModule, { logger: false }); app.setGlobalPrefix('api/v1');
app.use(browserMethodOverride);
const store = app.get(ControlPlaneStore);
for (const [name, org, role] of [['owner', 'a', 'OWNER'], ['admin', 'a', 'ADMIN'], ['editor', 'a', 'EDITOR'], ['viewer', 'a', 'VIEWER'], ['tester', 'a', 'TESTER'], ['other', 'b', 'OWNER']] as const) {
  const userId = `audit-${name}`, now = new Date().toISOString(), email = `${name}@audit.example.test`;
  store.sqlite.createUser({ id: userId, email, displayName: `Audit ${name}`, passwordHash: hashPassword('AuditFixture9!'), createdAt: now });
  const verification = `fixture-verification-${name}`; store.sqlite.createEmailVerification(userId, verification, new Date(Date.now() + 60_000).toISOString(), now); store.sqlite.verifyEmail(verification, now);
  store.ensureOrg({ id: `audit-${org}`, name: `Audit team ${org}`, slug: `audit-${org}`, createdAt: now }, { userId, email, displayName: `Audit ${name}`, role });
}
for (const org of ['a', 'b']) store.sqlite.upsertWorkspace(WorkspaceSchema.parse({ id: `audit-ws-${org}`, organisationId: `audit-${org}`, projectId: 'audit', name: `Audit workspace ${org}` }));
store.sqlite.saveCollection(CollectionSchema.parse({ id: 'audit-collection', workspaceId: 'audit-ws-a', name: 'Audit collection' }));
store.sqlite.saveRequest(RequestDefinitionSchema.parse({ id: 'audit-request', workspaceId: 'audit-ws-a', collectionId: 'audit-collection', name: 'Audit echo', method: 'GET', urlTemplate: `http://127.0.0.1:${targetPort}/echo` }));
const target = http.createServer((_req, res) => { res.setHeader('Content-Type', 'application/json'); res.end('{"ok":true,"id":9007199254740993}'); });
await new Promise<void>((resolve, reject) => { target.once('error', reject); target.listen(targetPort, '127.0.0.1', resolve); });
const emails = app.get(EmailSandboxService);
const inbox = await emails.createInbox('audit-a', 'audit-ws-a', 'audit-owner', 'Audit inbox');
await emails.storeMessage(inbox.id, Buffer.from('From: bot@example.test\r\nTo: fixture@example.test\r\nSubject: Audit captured email\r\nContent-Type: text/html\r\n\r\n<h1>Fixture email</h1><script>window.parent.auditUnsafe=true</script><img src="https://tracking.example.test/pixel"><a href="https://example.test/">Untrusted link</a>'), { envelope: { rcptTo: [{ address: 'fixture@example.test' }] } } as SMTPServerSession);
const scale = Number(process.env.AUDIT_DATASET_SCALE ?? 0);
if (!Number.isInteger(scale) || scale < 0 || scale > 20) throw new Error('AUDIT_DATASET_SCALE must be an integer from 0 to 20');
for (let group = 0; group < scale; group++) {
  const collectionId = `profile-collection-${group}`;
  store.sqlite.saveCollection(CollectionSchema.parse({ id: collectionId, workspaceId: 'audit-ws-a', name: `Synthetic collection ${group}` }));
  for (let index = 0; index < 25; index++) store.sqlite.saveRequest(RequestDefinitionSchema.parse({ id: `profile-request-${group}-${index}`, workspaceId: 'audit-ws-a', collectionId, name: `Synthetic request ${group}/${index}`, urlTemplate: `http://127.0.0.1:${targetPort}/echo?fixture=${'x'.repeat(256)}` }));
}
if (scale) for (let index = 0; index < 50; index++) await emails.storeMessage(inbox.id, Buffer.from(`From: bot@example.test\r\nTo: fixture@example.test\r\nSubject: Synthetic profile ${index}\r\n\r\n${'Synthetic fixture only. '.repeat(700)}`), { envelope: { rcptTo: [{ address: 'fixture@example.test' }] } } as SMTPServerSession);
await app.listen(apiPort, '127.0.0.1'); const smtp = await startSmtpListener(emails);
console.log(`Disposable audit API ready at http://127.0.0.1:${apiPort}; target at :${targetPort}.`);
let stopping = false;
const stop = async () => { if (stopping) return; stopping = true; smtp.close(); await app.close(); await new Promise<void>(resolve => target.close(() => resolve())); rmSync(dir, { recursive: true, force: true }); };
process.once('SIGINT', () => { void stop(); }); process.once('SIGTERM', () => { void stop(); });
