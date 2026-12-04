import { createHmac, randomBytes } from 'node:crypto';
import { resolveTemplate } from '../variable-engine/index.js';
import { buildDigestAuthHeader, signAwsSigV4, signOAuth1HmacSha1 } from './advanced-auth.js';
export function resolveEffectiveAuth(hierarchy) {
    if (hierarchy.requestAuth.type !== 'inherit') {
        return hierarchy.requestAuth;
    }
    if (hierarchy.folderAuths) {
        for (const folderAuth of hierarchy.folderAuths) {
            if (folderAuth.type !== 'inherit') {
                return folderAuth;
            }
        }
    }
    if (hierarchy.collectionAuth && hierarchy.collectionAuth.type !== 'inherit') {
        return hierarchy.collectionAuth;
    }
    if (hierarchy.workspaceAuth && hierarchy.workspaceAuth.type !== 'inherit') {
        return hierarchy.workspaceAuth;
    }
    return { type: 'none' };
}
export function applyAuthToRequest(auth, table, requestContext) {
    const headers = [];
    const queryParams = [];
    const secretValues = [];
    switch (auth.type) {
        case 'none':
        case 'inherit':
            break;
        case 'basic': {
            const username = resolveTemplate(auth.username, table);
            const password = resolveTemplate(auth.password, table);
            const encoded = Buffer.from(`${username}:${password}`, 'utf8').toString('base64');
            headers.push({ key: 'Authorization', value: `Basic ${encoded}` });
            secretValues.push(`Basic ${encoded}`);
            if (password)
                secretValues.push(password);
            break;
        }
        case 'bearer': {
            const token = resolveTemplate(auth.token, table);
            const prefix = auth.prefix || 'Bearer';
            headers.push({ key: 'Authorization', value: `${prefix} ${token}` });
            if (token)
                secretValues.push(token);
            break;
        }
        case 'apikey': {
            const key = resolveTemplate(auth.key, table);
            const value = resolveTemplate(auth.value, table);
            if (key) {
                if (auth.in === 'header')
                    headers.push({ key, value });
                else
                    queryParams.push({ key, value });
            }
            if (value)
                secretValues.push(value);
            break;
        }
        case 'oauth2': {
            const token = resolveTemplate(auth.accessToken, table);
            if (token) {
                const prefix = auth.headerPrefix || 'Bearer';
                headers.push({ key: 'Authorization', value: `${prefix} ${token}` });
                secretValues.push(token);
            }
            break;
        }
        case 'awsv4': {
            if (!requestContext)
                break;
            const signed = signAwsSigV4({
                method: requestContext.method,
                url: requestContext.url,
                headers: requestContext.headers ?? [],
                body: requestContext.body ?? null,
                accessKeyId: resolveTemplate(auth.accessKeyId, table),
                secretAccessKey: resolveTemplate(auth.secretAccessKey, table),
                sessionToken: auth.sessionToken ? resolveTemplate(auth.sessionToken, table) : undefined,
                region: resolveTemplate(auth.region, table),
                service: resolveTemplate(auth.service, table),
            });
            headers.push(...signed.headers);
            secretValues.push(...signed.secretValues);
            break;
        }
        case 'oauth1': {
            if (!requestContext)
                break;
            const signed = signOAuth1HmacSha1({
                method: requestContext.method,
                url: requestContext.url,
                consumerKey: resolveTemplate(auth.consumerKey, table),
                consumerSecret: resolveTemplate(auth.consumerSecret, table),
                token: auth.token ? resolveTemplate(auth.token, table) : undefined,
                tokenSecret: auth.tokenSecret ? resolveTemplate(auth.tokenSecret, table) : undefined,
            });
            headers.push({ key: 'Authorization', value: signed.authorizationHeader });
            secretValues.push(...signed.secretValues);
            break;
        }
        case 'digest': {
            if (!requestContext || !auth.challengeHeader)
                break;
            const digest = buildDigestAuthHeader({
                method: requestContext.method,
                uri: `${requestContext.url.pathname}${requestContext.url.search}`,
                username: resolveTemplate(auth.username, table),
                password: resolveTemplate(auth.password, table),
                challengeHeader: resolveTemplate(auth.challengeHeader, table),
            });
            headers.push({ key: 'Authorization', value: digest.authorizationHeader });
            secretValues.push(...digest.secretValues);
            break;
        }
        case 'ntlm': {
            const user = resolveTemplate(auth.username, table);
            const pass = resolveTemplate(auth.password, table);
            const dom = resolveTemplate(auth.domain, table);
            const principal = dom ? `${dom}\\${user}` : user;
            const encoded = Buffer.from(`${principal}:${pass}`, 'utf8').toString('base64');
            headers.push({ key: 'Authorization', value: `NTLM ${encoded}` });
            if (pass)
                secretValues.push(pass);
            break;
        }
        case 'hawk': {
            if (!requestContext)
                break;
            const id = resolveTemplate(auth.authId, table);
            const key = resolveTemplate(auth.authKey, table);
            const ts = Math.floor(Date.now() / 1000).toString();
            const nonce = randomBytes(6).toString('hex');
            const port = requestContext.url.port || (requestContext.url.protocol === 'https:' ? '443' : '80');
            const normalized = [
                'hawk.1.header',
                ts,
                nonce,
                requestContext.method.toUpperCase(),
                `${requestContext.url.pathname}${requestContext.url.search}`,
                requestContext.url.hostname,
                port,
                '',
                '',
                '',
            ].join('\n');
            const mac = createHmac(auth.algorithm, key).update(normalized).digest('base64');
            headers.push({
                key: 'Authorization',
                value: `Hawk id="${id}", ts="${ts}", nonce="${nonce}", mac="${mac}"`,
            });
            if (key)
                secretValues.push(key);
            break;
        }
    }
    return { headers, queryParams, secretValues };
}
//# sourceMappingURL=index.js.map