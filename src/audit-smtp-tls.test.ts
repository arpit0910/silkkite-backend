import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import type { AddressInfo } from 'node:net';
import nodemailer from 'nodemailer';
import type { SMTPServer } from 'smtp-server';
import { afterEach, expect, it, vi } from 'vitest';
import { createSmtpServer } from './email/smtp-listener.js';
import { EmailSandboxService } from './email/email-sandbox.service.js';
import { ControlPlaneStore } from './storage/control-plane-store.js';
import type { SyncGateway } from './modules/sync.gateway.js';

afterEach(() => vi.unstubAllEnvs());
it('requires STARTTLS before production SMTP authentication and durably stores a TLS submission', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'silkkite-smtp-tls-'));
  let server: SMTPServer | undefined, store: ControlPlaneStore | undefined;
  try {
    const key = join(directory, 'fixture.key'), cert = join(directory, 'fixture.crt');
    const certificate = spawnSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', cert, '-days', '1', '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost,IP:127.0.0.1'], { encoding: 'utf8' });
    expect(certificate.status, certificate.stderr).toBe(0);
    vi.stubEnv('MASTER_KEY_ENCRYPTION_KEY', 'tls-fixture-only');
    store = new ControlPlaneStore(':memory:');
    const service = new EmailSandboxService(store, { emitEmailUpdate: vi.fn() } as unknown as SyncGateway);
    const inbox = await service.createInbox('org-default', 'ws-default', 'user-local-owner', 'TLS fixture');
    vi.stubEnv('NODE_ENV', 'production'); vi.stubEnv('EMAIL_SMTP_TLS_KEY', key); vi.stubEnv('EMAIL_SMTP_TLS_CERT', cert);
    server = await createSmtpServer(service);
    await new Promise<void>((resolve, reject) => { server!.once('error', reject); server!.listen(0, '127.0.0.1', resolve); });
    const options = { host: '127.0.0.1', port: (server.server.address() as AddressInfo).port, secure: false, auth: { user: inbox.smtp.username!, pass: inbox.password }, connectionTimeout: 3000, socketTimeout: 3000 };
    const mail = { from: 'app@example.test', to: 'capture-only@example.test', subject: 'TLS fixture', text: 'Durable over STARTTLS' };
    await expect(nodemailer.createTransport({ ...options, ignoreTLS: true }).sendMail(mail)).rejects.toThrow();
    expect(service.listMessages('org-default', inbox.id, '', 25, 0)!.total).toBe(0);
    // Self-signed acceptance is limited to this disposable loopback fixture.
    const result = await nodemailer.createTransport({ ...options, requireTLS: true, tls: { rejectUnauthorized: false } }).sendMail(mail);
    expect(result.accepted).toContain('capture-only@example.test');
    expect(service.listMessages('org-default', inbox.id, 'TLS fixture', 25, 0)!.total).toBe(1);
  } finally {
    if (server) await new Promise<void>(resolve => server!.close(() => resolve()));
    store?.onModuleDestroy(); rmSync(directory, { recursive: true, force: true });
  }
});
