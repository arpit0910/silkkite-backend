import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
it('keeps production login/logout available without SMTP certificates and returns readable CORS errors', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'silkkite-login-startup-'));
    const origin = 'https://frontend.example.test';
    const child = spawn(process.execPath, ['--import', 'tsx', 'src/main.ts'], {
        env: { ...process.env, NODE_ENV: 'production', PORT: '0', SQLITE_DB_PATH: join(directory, 'fixture.sqlite'),
            JWT_SIGNING_SECRET: randomBytes(48).toString('base64'), MASTER_KEY_ENCRYPTION_KEY: randomBytes(32).toString('base64'),
            REQUIRE_AUTH: 'true', CORS_ALLOWED_ORIGINS: origin, MONITOR_SCHEDULER_ENABLED: 'false', BACKUP_ENABLED: 'false',
            ALLOW_LOCALHOST_EXECUTION: 'false', REMOTE_RUNNER_ALLOW_PRIVATE_CIDRS: 'false', POSTPECKER_EXPOSE_RESET_TOKEN: 'false',
            DISABLE_RATE_LIMIT: 'false', EMAIL_SMTP_ENABLED: 'true', EMAIL_SMTP_TLS_KEY: '', EMAIL_SMTP_TLS_CERT: '',
            SMTP_HOST: '', SMTP_USER: '', SMTP_PASS: '', SMTP_PASSWORD: '' },
        stdio: ['ignore', 'pipe', 'pipe'],
    });
    const exited = once(child, 'exit');
    let output = '', errors = '';
    child.stdout.on('data', chunk => { output += String(chunk); });
    child.stderr.on('data', chunk => { errors += String(chunk); });
    try {
        const base = await new Promise((resolve, reject) => {
            const timer = setTimeout(() => { cleanup(); reject(new Error('Production fixture startup timed out')); }, 15000);
            const cleanup = () => { clearTimeout(timer); child.stdout.off('data', ready); child.off('exit', failed); };
            const ready = () => { const match = /Postpecker backend listening on (http:\/\/[^\s]+)/.exec(output); if (match) {
                cleanup();
                resolve(match[1]);
            } };
            const failed = () => { cleanup(); reject(new Error('Production fixture exited before HTTP startup')); };
            child.stdout.on('data', ready);
            child.once('exit', failed);
            ready();
        });
        const call = (path, body, token) => fetch(base + path, {
            method: body === undefined ? 'GET' : 'POST', signal: AbortSignal.timeout(5000),
            headers: { Origin: origin, ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
            ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
        });
        expect((await call('/health/ready')).status).toBe(200);
        const credentials = { email: 'startup-login@example.test', password: 'StartupFixture9!' };
        const registered = await call('/auth/register', credentials);
        expect(registered.status).toBe(201);
        let { accessToken } = await registered.json();
        for (let cycle = 0; cycle < 2; cycle++) {
            expect((await call('/me', undefined, accessToken)).status).toBe(200);
            expect((await call('/workspaces', undefined, accessToken)).status).toBe(200);
            expect((await call('/auth/logout', {}, accessToken)).ok).toBe(true);
            expect((await call('/me', undefined, accessToken)).status).toBe(401);
            const loggedIn = await call('/auth/login', credentials);
            expect(loggedIn.ok).toBe(true);
            accessToken = (await loggedIn.json()).accessToken;
        }
        expect((await call('/me', undefined, accessToken)).status).toBe(200);
        expect(errors).toContain('SMTP listener unavailable');
        const malformed = await fetch(base + '/auth/login', { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: '{' });
        expect(malformed.status).toBe(400);
        expect(malformed.headers.get('access-control-allow-origin')).toBe(origin);
        let limited;
        for (let i = 0; i < 26; i++) {
            limited = await call('/auth/login', { email: 'missing-startup-user@example.test', password: 'IncorrectFixture9!' });
            if (limited.status === 429)
                break;
        }
        expect(limited?.status).toBe(429);
        expect(limited?.headers.get('access-control-allow-origin')).toBe(origin);
        expect(limited?.headers.get('retry-after')).toBeTruthy();
        const preflight = await fetch(base + '/auth/login', { method: 'OPTIONS', headers: { Origin: origin, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type,authorization' } });
        expect(preflight.status).toBe(204);
        expect(preflight.headers.get('access-control-allow-origin')).toBe(origin);
    }
    finally {
        const force = setTimeout(() => child.kill('SIGKILL'), 5000);
        if (child.exitCode === null && child.signalCode === null)
            child.kill('SIGTERM');
        await exited;
        clearTimeout(force);
        await rm(directory, { recursive: true, force: true });
    }
}, 30000);
//# sourceMappingURL=startup-login.e2e.test.js.map