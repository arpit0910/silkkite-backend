import { EventEmitter } from 'node:events';
import { afterEach, expect, it, vi } from 'vitest';
import { startSmtpListener } from './smtp-listener.js';
import { startOptionalSmtpListener } from './smtp-startup.js';
vi.mock('./smtp-listener.js', () => ({ startSmtpListener: vi.fn() }));
afterEach(() => { vi.resetAllMocks(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });
it('does not open SMTP on an explicitly HTTP-only host', async () => {
    vi.stubEnv('EMAIL_SMTP_ENABLED', 'false');
    vi.spyOn(console, 'log').mockImplementation(() => { });
    expect(await startOptionalSmtpListener({})).toBeNull();
    expect(startSmtpListener).not.toHaveBeenCalled();
});
it('contains SMTP bind failures without exposing transport details', async () => {
    vi.stubEnv('EMAIL_SMTP_ENABLED', 'true');
    vi.mocked(startSmtpListener).mockRejectedValue(Object.assign(new Error('private-path-and-credential-fixture'), { code: 'EADDRINUSE' }));
    const log = vi.spyOn(console, 'error').mockImplementation(() => { });
    expect(await startOptionalSmtpListener({})).toBeNull();
    expect(log).toHaveBeenCalledWith(expect.stringContaining('HTTP API remains available'));
    expect(JSON.stringify(log.mock.calls)).not.toContain('private-path-and-credential-fixture');
});
it('retains the listener for shutdown and handles later SMTP errors', async () => {
    vi.stubEnv('EMAIL_SMTP_ENABLED', 'true');
    const server = new EventEmitter();
    vi.mocked(startSmtpListener).mockResolvedValue(server);
    const log = vi.spyOn(console, 'error').mockImplementation(() => { });
    expect(await startOptionalSmtpListener({})).toBe(server);
    expect(() => server.emit('error', new Error('private-transport-detail'))).not.toThrow();
    expect(log).toHaveBeenCalledTimes(1);
});
//# sourceMappingURL=smtp-startup.test.js.map