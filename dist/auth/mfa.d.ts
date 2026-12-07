export declare function generateMfaSecret(): string;
export declare function totp(secret: string, time?: number, digits?: number): string;
export declare function matchTotpStep(secret: string, code: string, time?: number): number | null;
export declare function sealMfa(secret: string, userId: string): string;
export declare function openMfa(sealed: string, userId: string): string;
export declare const recoveryDigest: (code: string) => string;
