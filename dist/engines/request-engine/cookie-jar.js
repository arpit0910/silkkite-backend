export class CookieJar {
    cookies = new Map();
    setFromHeaders(requestUrl, setCookieHeaders) {
        for (const raw of setCookieHeaders) {
            const parsed = parseSetCookie(raw, requestUrl);
            if (!parsed)
                continue;
            const key = `${parsed.domain}|${parsed.path}|${parsed.name}`;
            if (parsed.expires && Date.parse(parsed.expires) <= Date.now()) {
                this.cookies.delete(key);
            }
            else {
                this.cookies.set(key, parsed);
            }
        }
    }
    getCookieHeader(requestUrl) {
        const host = requestUrl.hostname.toLowerCase();
        const pathname = requestUrl.pathname || '/';
        const isHttps = requestUrl.protocol === 'https:';
        const now = Date.now();
        const pairs = [];
        for (const [key, cookie] of this.cookies.entries()) {
            if (cookie.expires && Date.parse(cookie.expires) <= now) {
                this.cookies.delete(key);
                continue;
            }
            if (cookie.secure && !isHttps)
                continue;
            const domainMatch = host === cookie.domain ||
                (cookie.domain.startsWith('.') && host.endsWith(cookie.domain)) ||
                host.endsWith(`.${cookie.domain}`);
            if (!domainMatch)
                continue;
            if (!pathname.startsWith(cookie.path))
                continue;
            pairs.push(`${cookie.name}=${cookie.value}`);
        }
        return pairs.length > 0 ? pairs.join('; ') : null;
    }
    list() {
        return Array.from(this.cookies.values());
    }
    clear() {
        this.cookies.clear();
    }
}
export function parseSetCookie(headerValue, requestUrl) {
    const parts = headerValue.split(';').map((p) => p.trim());
    const first = parts[0];
    if (!first)
        return null;
    const eqIdx = first.indexOf('=');
    if (eqIdx <= 0)
        return null;
    const name = first.slice(0, eqIdx).trim();
    const value = first.slice(eqIdx + 1).trim();
    let domain = requestUrl.hostname.toLowerCase();
    let path = '/';
    let httpOnly = false;
    let secure = false;
    let expires;
    for (const attr of parts.slice(1)) {
        const [rawKey, ...rest] = attr.split('=');
        const key = rawKey?.trim().toLowerCase();
        const attrVal = rest.join('=').trim();
        if (key === 'domain' && attrVal)
            domain = attrVal.toLowerCase().replace(/^\./, '');
        else if (key === 'path' && attrVal)
            path = attrVal;
        else if (key === 'httponly')
            httpOnly = true;
        else if (key === 'secure')
            secure = true;
        else if (key === 'max-age' && attrVal) {
            const secs = Number(attrVal);
            if (Number.isFinite(secs))
                expires = new Date(Date.now() + secs * 1000).toISOString();
        }
        else if (key === 'expires' && attrVal) {
            const ts = Date.parse(attrVal);
            if (Number.isFinite(ts))
                expires = new Date(ts).toISOString();
        }
    }
    return { name, value, domain, path, httpOnly, secure, expires };
}
//# sourceMappingURL=cookie-jar.js.map