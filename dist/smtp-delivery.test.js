import { sendMonitorEmail } from './services/monitor-email.js';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:tls';
import nodemailer from 'nodemailer';
import { expect, it, vi } from 'vitest';
import { AccountEmail } from './auth/account-email.js';
it('delivers a message through an authenticated local TLS SMTP server', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'silkkite-smtp-'));
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', join(dir, 'key.pem'), '-out', join(dir, 'cert.pem'), '-days', '1', '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost'], { stdio: 'ignore' });
    const cert = readFileSync(join(dir, 'cert.pem'));
    let message = '';
    let authenticated = false;
    const server = createServer({ key: readFileSync(join(dir, 'key.pem')), cert }, socket => {
        socket.setEncoding('utf8');
        socket.write('220 localhost ESMTP\r\n');
        let buffer = '';
        let data = false;
        socket.on('data', chunk => {
            buffer += chunk;
            let end;
            while ((end = buffer.indexOf('\r\n')) !== -1) {
                const line = buffer.slice(0, end);
                buffer = buffer.slice(end + 2);
                if (data) {
                    if (line === '.') {
                        data = false;
                        socket.write('250 message accepted\r\n');
                    }
                    else
                        message += line + '\n';
                }
                else if (line.startsWith('EHLO'))
                    socket.write('250-localhost\r\n250 AUTH PLAIN\r\n');
                else if (line.startsWith('AUTH PLAIN ')) {
                    authenticated = Buffer.from(line.slice(11), 'base64').toString() === '\0info@arogio.com\0fixture-password';
                    socket.write(authenticated ? '235 authenticated\r\n' : '535 rejected\r\n');
                }
                else if (line.startsWith('MAIL FROM') || line.startsWith('RCPT TO'))
                    socket.write('250 ok\r\n');
                else if (line === 'DATA') {
                    data = true;
                    socket.write('354 send message\r\n');
                }
                else if (line === 'QUIT')
                    socket.end('221 bye\r\n');
                else
                    socket.write('250 ok\r\n');
            }
        });
    });
    try {
        await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
        vi.stubEnv('SMTP_HOST', '127.0.0.1');
        vi.stubEnv('SMTP_PORT', String(server.address().port));
        vi.stubEnv('SMTP_SECURE', 'true');
        vi.stubEnv('SMTP_USER', 'info@arogio.com');
        vi.stubEnv('SMTP_PASSWORD', 'fixture-password');
        vi.stubEnv('FRONTEND_URL', 'https://silkkite.arogio.com');
        const original = nodemailer.createTransport.bind(nodemailer);
        // Trust only this test's certificate, while keeping certificate verification enabled.
        vi.spyOn(nodemailer, 'createTransport').mockImplementation(((options) => original({ ...options, tls: { ...options.tls, ca: cert, servername: 'localhost' } })));
        expect(await new AccountEmail().send('developer@example.com', 'reset', 'a'.repeat(43))).toBe(true);
        expect(authenticated).toBe(true);
        expect(message).toContain('From: SilkKite <info@arogio.com>');
        expect(message).toContain('To: developer@example.com');
        expect(message).toContain('Subject: Reset your SilkKite password');
        expect(message.replaceAll('=\n', '').replaceAll('=3D', '=')).toContain('https://silkkite.arogio.com/home#reset=');
        message = '';
        expect(await sendMonitorEmail('developer@example.com', 'API <production>', false)).toBe(true);
        expect(message.replaceAll('=\n', '').replaceAll('=3D', '=')).toContain('API &lt;production&gt;');
        expect(message).toContain('Your monitor needs attention');
        message = '';
        expect(await sendMonitorEmail('developer@example.com', 'API health', true)).toBe(true);
        expect(message).toContain('Your monitor has recovered');
    }
    finally {
        await new Promise(resolve => server.close(() => resolve()));
        vi.restoreAllMocks();
        vi.unstubAllEnvs();
        rmSync(dir, { recursive: true, force: true });
    }
}, 15_000);
//# sourceMappingURL=smtp-delivery.test.js.map