import type { ResponseCookie } from '../../contracts/index.js';
export interface StoredCookie extends ResponseCookie {
    domain: string;
    path: string;
}
export declare class CookieJar {
    private readonly cookies;
    setFromHeaders(requestUrl: URL, setCookieHeaders: string[]): void;
    getCookieHeader(requestUrl: URL): string | null;
    list(): StoredCookie[];
    clear(): void;
}
export declare function parseSetCookie(headerValue: string, requestUrl: URL): StoredCookie | null;
