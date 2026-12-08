import dns from 'node:dns';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
function isBlockedIpAddress(ip) {
    const normalized = ip.toLowerCase().replace(/^\[|\]$/g, '');
    if (normalized === '::1' || normalized === '::')
        return true;
    if (normalized.startsWith('fc') || normalized.startsWith('fd') || /^fe[89ab]/.test(normalized) || normalized.startsWith('ff'))
        return true;
    let v4Candidate = normalized.startsWith('::ffff:') ? normalized.slice(7) : normalized;
    const hexMapped = /^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(v4Candidate);
    if (hexMapped) {
        const hi = parseInt(hexMapped[1], 16);
        const lo = parseInt(hexMapped[2], 16);
        v4Candidate = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
    }
    const parts = v4Candidate.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n)))
        return false;
    const [a, b] = parts;
    if (a === 10 || a === 127 || a === 0 || a >= 224)
        return true;
    if (a === 169 && b === 254)
        return true;
    if (a === 172 && b >= 16 && b <= 31)
        return true;
    if (a === 192 && b === 168)
        return true;
    if (a === 100 && b >= 64 && b <= 127)
        return true;
    return false;
}
export async function validateExecutionTarget(url) {
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
        throw {
            category: 'policy_blocked',
            code: 'DISALLOWED_PROTOCOL',
            message: `Protocol "${url.protocol}" is not permitted`,
        };
    }
    const allowLocalhost = process.env.ALLOW_LOCALHOST_EXECUTION === 'true';
    const allowPrivate = process.env.REMOTE_RUNNER_ALLOW_PRIVATE_CIDRS === 'true';
    if (allowPrivate)
        return;
    const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (allowLocalhost && (host === '127.0.0.1' || host === 'localhost' || host === '::1'))
        return;
    if (isIP(host)) {
        if (isBlockedIpAddress(host)) {
            throw {
                category: 'policy_blocked',
                code: 'SSRF_BLOCKED_IP',
                message: `Target IP "${host}" is blocked by egress policy`,
            };
        }
        return;
    }
    const resolved = await lookup(host, { all: true });
    for (const record of resolved) {
        if (isBlockedIpAddress(record.address)) {
            throw {
                category: 'policy_blocked',
                code: 'SSRF_BLOCKED_DNS',
                message: `Target hostname "${host}" resolved to blocked address`,
            };
        }
    }
}
// Validate the DNS answer actually supplied to the socket, closing the gap between
// a preflight DNS check and a later connection lookup (DNS rebinding).
export function assertExecutionAddress(hostname, address) {
    if (process.env.REMOTE_RUNNER_ALLOW_PRIVATE_CIDRS === 'true')
        return;
    const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (process.env.ALLOW_LOCALHOST_EXECUTION === 'true' && ['localhost', '127.0.0.1', '::1'].includes(host) && ['127.0.0.1', '::1'].includes(address))
        return;
    if (isBlockedIpAddress(address))
        throw Object.assign(new Error('The connection resolved to a blocked address.'), { code: 'SSRF_BLOCKED_DNS' });
}
export const executionLookup = (hostname, options, callback) => {
    dns.lookup(hostname, { ...options, all: true }, (error, addresses) => {
        if (error) {
            callback(error, '', 0);
            return;
        }
        try {
            for (const answer of addresses)
                assertExecutionAddress(hostname, answer.address);
            if (!addresses.length)
                throw Object.assign(new Error('Target has no DNS addresses.'), { code: 'ENOTFOUND' });
        }
        catch (error) {
            callback(error, '', 0);
            return;
        }
        if (options.all)
            callback(null, addresses);
        else
            callback(null, addresses[0].address, addresses[0].family);
    });
};
//# sourceMappingURL=egress.js.map