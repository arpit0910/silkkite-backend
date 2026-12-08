export declare function generateMfaSecret(): string;
export declare function totp(secret: string, time?: number, digits?: number): string;
export declare function matchTotpStep(secret: string, code: string, time?: number): number | null;
export { sealSecret as sealMfa, openSecret as openMfa } from './encryption.js';
export declare const recoveryDigest: (code: string) => string;
