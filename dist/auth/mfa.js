import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function generateMfaSecret() { return Array.from(randomBytes(32), byte => alphabet[byte & 31]).join(''); }
function decode(secret) { let bits = ''; for (const char of secret) {
    const value = alphabet.indexOf(char);
    if (value < 0)
        throw new Error('Invalid MFA secret');
    bits += value.toString(2).padStart(5, '0');
} return Buffer.from(bits.match(/.{8}/g)?.map(value => parseInt(value, 2)) || []); }
export function totp(secret, time = Date.now(), digits = 6) {
    const counter = Buffer.alloc(8);
    counter.writeBigUInt64BE(BigInt(Math.floor(time / 30_000)));
    const digest = createHmac('sha1', decode(secret)).update(counter).digest();
    const offset = digest[digest.length - 1] & 15;
    return String((digest.readUInt32BE(offset) & 0x7fffffff) % 10 ** digits).padStart(digits, '0');
}
export function matchTotpStep(secret, code, time = Date.now()) {
    if (!/^\d{6}$/.test(code))
        return null;
    for (const shift of [-1, 0, 1])
        if (timingSafeEqual(Buffer.from(totp(secret, time + shift * 30_000)), Buffer.from(code)))
            return Math.floor(time / 30_000) + shift;
    return null;
}
function encryptionKey() { const key = process.env.MASTER_KEY_ENCRYPTION_KEY; if (!key)
    throw new Error('Configure MASTER_KEY_ENCRYPTION_KEY for MFA.'); return createHash('sha256').update(key).digest(); }
export function sealMfa(secret, userId) { const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv); cipher.setAAD(Buffer.from(userId)); const data = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]); return [iv, cipher.getAuthTag(), data].map(value => value.toString('base64url')).join('.'); }
export function openMfa(sealed, userId) { const [iv, tag, data] = sealed.split('.'); if (!iv || !tag || !data)
    throw new Error('Invalid MFA configuration'); const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), Buffer.from(iv, 'base64url')); decipher.setAAD(Buffer.from(userId)); decipher.setAuthTag(Buffer.from(tag, 'base64url')); return Buffer.concat([decipher.update(Buffer.from(data, 'base64url')), decipher.final()]).toString('utf8'); }
export const recoveryDigest = (code) => createHash('sha256').update(code.toUpperCase().replace(/-/g, '')).digest('hex');
//# sourceMappingURL=mfa.js.map