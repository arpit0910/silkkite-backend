import { createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
const ROLE_RANK = {
    VIEWER: 1,
    TESTER: 2,
    EDITOR: 3,
    ADMIN: 4,
    OWNER: 5,
};
export function hasMinimumRole(actual, required) {
    return ROLE_RANK[actual] >= ROLE_RANK[required];
}
let ephemeralProdJwtSecret = null;
export function getJwtSecret() {
    const configured = process.env.JWT_SIGNING_SECRET?.trim();
    const isProd = process.env.NODE_ENV === 'production';
    if (configured && (!isProd || (!configured.startsWith('dev_only_') && configured.length >= 32))) {
        return configured;
    }
    if (isProd) {
        if (!ephemeralProdJwtSecret) {
            ephemeralProdJwtSecret = randomBytes(32).toString('hex');
            console.warn('[security] JWT_SIGNING_SECRET is missing, insecure, or <32 chars in production; using ephemeral per-process secret.');
        }
        return ephemeralProdJwtSecret;
    }
    return configured || 'dev_only_local_jwt_secret_minimum_32_chars_long';
}
export function signSessionToken(payload) {
    const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
    const exp = Math.floor(Date.now() / 1000) + 60 * 60 * 8;
    const body = Buffer.from(JSON.stringify({ ...payload, exp })).toString('base64url');
    const sig = createHmac('sha256', getJwtSecret()).update(`${header}.${body}`).digest('base64url');
    return `${header}.${body}.${sig}`;
}
export function verifySessionToken(token) {
    const parts = token.split('.');
    if (parts.length !== 3)
        return null;
    const [header, body, sig] = parts;
    if (!header || !body || !sig)
        return null;
    const expected = createHmac('sha256', getJwtSecret()).update(`${header}.${body}`).digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b))
        return null;
    try {
        const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
        if (parsed.exp && parsed.exp < Math.floor(Date.now() / 1000))
            return null;
        if (process.env.NODE_ENV === 'production' && !parsed.sid)
            return null;
        return {
            userId: parsed.userId,
            email: parsed.email,
            displayName: parsed.displayName,
            organisationId: parsed.organisationId,
            role: parsed.role,
            ...(parsed.sid ? { sid: parsed.sid } : {}),
            ...(parsed.platformMfa === true ? { platformMfa: true } : {}),
        };
    }
    catch {
        return null;
    }
}
export function newId(prefix) {
    return `${prefix}-${randomUUID().slice(0, 12)}`;
}
//# sourceMappingURL=session.js.map