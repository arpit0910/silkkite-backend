import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
function key() { const value = process.env.MASTER_KEY_ENCRYPTION_KEY; if (!value)
    throw new Error('Configure MASTER_KEY_ENCRYPTION_KEY for encrypted secrets.'); return createHash('sha256').update(value).digest(); }
export function sealSecret(value, context) {
    const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', key(), iv);
    cipher.setAAD(Buffer.from(context));
    const data = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
    return [iv, cipher.getAuthTag(), data].map(item => item.toString('base64url')).join('.');
}
export function openSecret(value, context) {
    const [iv, tag, data] = value.split('.');
    if (!iv || !tag || data === undefined)
        throw new Error('Invalid encrypted secret');
    const decipher = createDecipheriv('aes-256-gcm', key(), Buffer.from(iv, 'base64url'));
    decipher.setAAD(Buffer.from(context));
    decipher.setAuthTag(Buffer.from(tag, 'base64url'));
    return Buffer.concat([decipher.update(Buffer.from(data, 'base64url')), decipher.final()]).toString('utf8');
}
//# sourceMappingURL=encryption.js.map