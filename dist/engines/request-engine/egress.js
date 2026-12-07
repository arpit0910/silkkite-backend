import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
function isBlockedIpAddress(ip) {
    const normalized = ip.toLowerCase().replace(/^\[|\]$/g, '');
    if (normalized === '::1' || normalized === '::')
        return true;
    if (normalized.startsWith('fc') || normalized.startsWith('fd') || normalized.startsWith('fe80:'))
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
    if (a === 10 || a === 127 || a === 0)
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
//# sourceMappingURL=egress.js.map