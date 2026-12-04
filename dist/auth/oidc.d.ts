import type { AuthSessionUser } from './session.js';
export declare function verifyOidcAccessToken(token: string): Promise<AuthSessionUser | null>;
export declare function clearOidcDiscoveryCache(): void;
