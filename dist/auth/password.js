import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
const KEY_LENGTH = 64;
export function hashPassword(password) {
    const salt = randomBytes(16).toString('hex');
    const derived = scryptSync(password, salt, KEY_LENGTH).toString('hex');
    return `${salt}:${derived}`;
}
export function verifyPassword(password, storedHash) {
    const [salt, keyHex] = storedHash.split(':');
    if (!salt || !keyHex)
        return false;
    const expected = Buffer.from(keyHex, 'hex');
    const actual = scryptSync(password, salt, KEY_LENGTH);
    if (expected.length !== actual.length)
        return false;
    return timingSafeEqual(expected, actual);
}
//# sourceMappingURL=password.js.map