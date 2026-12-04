import { randomBytes, timingSafeEqual } from 'node:crypto';
export function createAgentPairingToken(allowedOrigin, ttlMs = 5 * 60 * 1000) {
    const origin = new URL(allowedOrigin).origin;
    return {
        pairingToken: `pp_agent_${randomBytes(16).toString('hex')}`,
        allowedOrigin: origin,
        expiresAt: Date.now() + ttlMs,
    };
}
export function verifyAgentPairingOrigin(pairing, providedToken, requestOrigin) {
    if (Date.now() > pairing.expiresAt)
        return false;
    if (requestOrigin !== pairing.allowedOrigin)
        return false;
    const a = Buffer.from(pairing.pairingToken);
    const b = Buffer.from(providedToken);
    if (a.length !== b.length)
        return false;
    return timingSafeEqual(a, b);
}
export function validateTransportConfig(config) {
    const secretValues = [];
    let proxyUrl;
    if (config.proxyUrl) {
        const parsed = new URL(config.proxyUrl);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
            throw new Error(`Unsupported proxy protocol "${parsed.protocol}"`);
        }
        if (parsed.password)
            secretValues.push(decodeURIComponent(parsed.password));
        proxyUrl = parsed.toString();
    }
    let tlsOptions;
    if (config.mtls) {
        if (!config.mtls.certPem.includes('BEGIN CERTIFICATE') || !config.mtls.keyPem.includes('BEGIN')) {
            throw new Error('mTLS configuration requires valid PEM certificate and private key');
        }
        secretValues.push(config.mtls.keyPem);
        tlsOptions = {
            cert: config.mtls.certPem,
            key: config.mtls.keyPem,
            ca: config.mtls.caPem,
            rejectUnauthorized: config.mtls.rejectUnauthorized ?? true,
        };
    }
    return { proxyUrl, tlsOptions, secretValues };
}
//# sourceMappingURL=transport-security.js.map