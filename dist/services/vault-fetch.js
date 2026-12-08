import { BadRequestException } from '@nestjs/common';
import { validateExecutionTarget } from '../engines/request-engine/egress.js';
export async function fetchVault(value, options = {}) {
    try {
        const url = new URL(value);
        if (url.username || url.password)
            throw new Error('Use a vault endpoint without URL credentials.');
        await validateExecutionTarget(url);
        const response = await fetch(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(10000) });
        if (!response.body)
            return response;
        const reader = response.body.getReader(), chunks = [];
        let size = 0;
        try {
            while (true) {
                const chunk = await reader.read();
                if (chunk.done)
                    break;
                size += chunk.value.byteLength;
                if (size > 2 * 1024 * 1024)
                    throw new Error('Vault response exceeds 2 MB.');
                chunks.push(chunk.value);
            }
        }
        finally {
            await reader.cancel().catch(() => { });
        }
        const data = Buffer.concat(chunks);
        if (response.ok) {
            try {
                JSON.parse(data.toString('utf8'));
            }
            catch {
                throw new BadRequestException({ code: 'VAULT_INVALID_RESPONSE', message: 'The vault did not return valid JSON.' });
            }
        }
        return new Response(data, { status: response.status, statusText: response.statusText, headers: response.headers });
    }
    catch (error) {
        if (error instanceof BadRequestException)
            throw error;
        throw new BadRequestException({ code: 'VAULT_CONNECTION_FAILED', message: 'Could not reach the vault. Check its endpoint, credentials, certificate trust and backend network policy.' });
    }
}
//# sourceMappingURL=vault-fetch.js.map