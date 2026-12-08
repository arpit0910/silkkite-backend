import { z } from 'zod';
import { prepareAndExecuteHttpRequest } from '../request-engine/index.js';
export const AccessControlInputSchema = z.object({
    requestId: z.string().min(1),
    environmentId: z.string().min(1).optional(),
    authorized: z.literal(true),
    identities: z.array(z.object({
        name: z.string().trim().min(1).max(80),
        token: z.string().trim().max(8192).regex(/^[A-Za-z0-9._~+/-]*=*$/, 'Enter a bearer token without its prefix').default(''),
        tokenVariable: z.string().trim().min(1).max(200).optional(),
        expected: z.enum(['allow', 'deny']),
        pathVariables: z.record(z.string().regex(/^[A-Za-z_][A-Za-z0-9_]{0,49}$/), z.string().max(200)).refine(value => Object.keys(value).length <= 10).optional(),
        expectedJson: z.object({ path: z.string().regex(/^[A-Za-z0-9_.[\]-]{1,200}$/).refine(value => !value.replaceAll('[', '.').replaceAll(']', '').split('.').some(part => ['__proto__', 'constructor', 'prototype'].includes(part))), equals: z.union([z.string().max(1000), z.number(), z.boolean(), z.null()]) }).optional(),
    })).min(2).max(6).superRefine((identities, ctx) => {
        if (!identities.some((i) => i.expected === 'allow' && (i.token || i.tokenVariable))) {
            ctx.addIssue({ code: 'custom', message: 'Add a bearer identity expected to have access.' });
        }
        if (!identities.some((i) => i.expected === 'deny')) {
            ctx.addIssue({ code: 'custom', message: 'Add an identity expected to be denied.' });
        }
        if (identities.some((i) => i.token && i.tokenVariable))
            ctx.addIssue({ code: 'custom', message: 'Choose a token or a variable reference, not both.' });
        if (new Set(identities.map((i) => i.name)).size !== identities.length) {
            ctx.addIssue({ code: 'custom', message: 'Identity names must be unique.' });
        }
    }),
});
export function resolveAccessIdentities(identities, scopes) {
    const variables = new Map([...(scopes.collection ?? []), ...(scopes.environment ?? [])].filter((v) => v.enabled).map((v) => [v.key, v.value]));
    return identities.map((identity) => {
        if (!identity.tokenVariable)
            return identity;
        const token = variables.get(identity.tokenVariable)?.trim();
        if (!token || !/^[A-Za-z0-9._~+/-]+=*$/.test(token))
            throw new Error(`Configure a valid bearer token for variable "${identity.tokenVariable}" in the selected environment or collection.`);
        return { ...identity, token, tokenVariable: undefined };
    });
}
/** Bearer-only GET checks. Do not inherit credentials or return response bodies. */
export async function runAccessControlChecks(params) {
    const report = { requestId: params.request.id, testedAt: new Date().toISOString(), results: [] };
    const ordered = [...params.identities].sort((a, b) => Number(b.expected === 'allow') - Number(a.expected === 'allow'));
    let baselinePassed = false;
    for (const identity of ordered) {
        if (params.signal.aborted)
            break;
        let urlTemplate = params.request.urlTemplate;
        for (const [name, value] of Object.entries(identity.pathVariables ?? {})) {
            const prefix = urlTemplate.match(/^(https?:\/\/[^/]+|\{\{[^}]+\}\})/)?.[0] || '';
            const [path, ...query] = urlTemplate.slice(prefix.length).split('?');
            urlTemplate = prefix + path.split('/').map(segment => segment === `{${name}}` || segment === `:${name}` ? encodeURIComponent(value) : segment).join('/') + (query.length ? `?${query.join('?')}` : '');
        }
        const result = await prepareAndExecuteHttpRequest({
            runId: `security-${crypto.randomUUID()}`,
            executionMode: 'backend-runner',
            request: {
                ...params.request, urlTemplate,
                headers: [{ id: 'security-accept', key: 'Accept', value: 'application/json', enabled: true }],
                auth: identity.token ? { type: 'bearer', token: identity.token, prefix: 'Bearer' } : { type: 'none' },
                body: { mode: 'none' },
                scripts: { preRequest: { code: '', approved: true }, postResponse: { code: '', approved: true } },
                settings: {
                    ...params.request.settings, followRedirects: false, verifyTls: true,
                    sendCookies: false, storeCookies: false, retryCount: 0,
                    timeoutMs: Math.min(params.request.settings.timeoutMs, 10_000), maxResponseBytes: 65_536,
                },
            },
            scopes: params.scopes,
            signal: params.signal,
            allowUrlHost: async (url) => {
                if (url.username || url.password || [...url.searchParams.keys()].some((key) => /token|secret|password|api.?key|authorization|signature/i.test(key))) {
                    throw { category: 'policy_blocked', code: 'QUERY_CREDENTIALS', message: 'Use a bearer-only URL without embedded credentials.' };
                }
                await params.allowUrlHost(url);
            },
        });
        const statusCode = result.statusCode;
        const allowed = result.status === 'completed' && statusCode !== null && statusCode >= 200 && statusCode < 300;
        const denied = result.status === 'completed' && (statusCode === 401 || statusCode === 403);
        let outcome = 'inconclusive';
        let message = result.error?.code === 'QUERY_CREDENTIALS'
            ? 'Remove URL credentials before testing a bearer-only endpoint.'
            : 'No access decision established. Check the endpoint, identity and server health.';
        if (identity.expected === 'allow') {
            if (allowed) {
                let matches = true;
                if (identity.expectedJson) {
                    try {
                        let value = JSON.parse(result.bodyText || 'null');
                        for (const part of identity.expectedJson.path.replace(/\[(\d+)\]/g, '.$1').split('.')) {
                            if (!value || typeof value !== 'object' || !Object.prototype.hasOwnProperty.call(value, part)) {
                                value = undefined;
                                break;
                            }
                            value = value[part];
                        }
                        matches = value === identity.expectedJson.equals;
                    }
                    catch {
                        matches = false;
                    }
                }
                baselinePassed ||= matches;
                outcome = matches ? 'passed' : 'failed';
                message = matches ? identity.expectedJson ? 'Expected access and ownership assertion passed.' : 'Expected access returned a 2xx response.' : 'Access succeeded but the ownership/content assertion failed. Review resource and tenant isolation.';
            }
            else if (denied) {
                outcome = 'failed';
                message = 'Expected access was denied. Check this test identity and its permissions.';
            }
        }
        else if (!baselinePassed) {
            message = 'No allowed identity succeeded; fix the baseline before assessing denied identities.';
        }
        else if (allowed) {
            outcome = 'failed';
            message = 'Unexpected 2xx response. Review the response and enforce ownership, tenant and role checks on the server.';
        }
        else if (denied) {
            outcome = 'passed';
            message = 'Expected denial returned HTTP 401 or 403.';
        }
        report.results.push({ identity: identity.name, expected: identity.expected, statusCode, outcome, message });
    }
    return report;
}
//# sourceMappingURL=access-control.js.map