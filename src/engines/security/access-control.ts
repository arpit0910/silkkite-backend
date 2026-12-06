import { z } from 'zod';
import type { RequestDefinition } from '../../contracts/index.js';
import { prepareAndExecuteHttpRequest, type HttpExecuteOptions } from '../request-engine/index.js';
import type { ScopedVariableMap } from '../variable-engine/index.js';

export const AccessControlInputSchema = z.object({
  requestId: z.string().min(1),
  environmentId: z.string().min(1).optional(),
  authorized: z.literal(true),
  identities: z.array(z.object({
    name: z.string().trim().min(1).max(80),
    token: z.string().trim().max(8192).regex(/^[A-Za-z0-9._~+/-]*=*$/, 'Enter a bearer token without its prefix').default(''),
    tokenVariable: z.string().trim().min(1).max(200).optional(),
    expected: z.enum(['allow', 'deny']),
  })).min(2).max(6).superRefine((identities, ctx) => {
    if (!identities.some((i) => i.expected === 'allow' && (i.token || i.tokenVariable))) {
      ctx.addIssue({ code: 'custom', message: 'Add a bearer identity expected to have access.' });
    }
    if (!identities.some((i) => i.expected === 'deny')) {
      ctx.addIssue({ code: 'custom', message: 'Add an identity expected to be denied.' });
    }
    if (identities.some((i) => i.token && i.tokenVariable)) ctx.addIssue({ code: 'custom', message: 'Choose a token or a variable reference, not both.' });
    if (new Set(identities.map((i) => i.name)).size !== identities.length) {
      ctx.addIssue({ code: 'custom', message: 'Identity names must be unique.' });
    }
  }),
});

export function resolveAccessIdentities(identities: z.infer<typeof AccessControlInputSchema>['identities'], scopes: ScopedVariableMap) {
  const variables = new Map([...(scopes.collection ?? []), ...(scopes.environment ?? [])].filter((v) => v.enabled).map((v) => [v.key, v.value]));
  return identities.map((identity) => {
    if (!identity.tokenVariable) return identity;
    const token = variables.get(identity.tokenVariable)?.trim();
    if (!token || !/^[A-Za-z0-9._~+/-]+=*$/.test(token)) throw new Error(`Configure a valid bearer token for variable "${identity.tokenVariable}" in the selected environment or collection.`);
    return { name: identity.name, expected: identity.expected, token };
  });
}

export interface AccessControlReport {
  requestId: string;
  testedAt: string;
  results: Array<{
    identity: string;
    expected: 'allow' | 'deny';
    statusCode: number | null;
    outcome: 'passed' | 'failed' | 'inconclusive';
    message: string;
  }>;
}

/** Bearer-only GET checks. Do not inherit credentials or return response bodies. */
export async function runAccessControlChecks(params: {
  request: RequestDefinition;
  identities: z.infer<typeof AccessControlInputSchema>['identities'];
  scopes: ScopedVariableMap;
  signal: AbortSignal;
  allowUrlHost: NonNullable<HttpExecuteOptions['allowUrlHost']>;
}): Promise<AccessControlReport> {
  const report: AccessControlReport = { requestId: params.request.id, testedAt: new Date().toISOString(), results: [] };
  const ordered = [...params.identities].sort((a, b) => Number(b.expected === 'allow') - Number(a.expected === 'allow'));
  let baselinePassed = false;
  for (const identity of ordered) {
    if (params.signal.aborted) break;
    const result = await prepareAndExecuteHttpRequest({
      runId: `security-${crypto.randomUUID()}`,
      executionMode: 'backend-runner',
      request: {
        ...params.request,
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
    let outcome: AccessControlReport['results'][number]['outcome'] = 'inconclusive';
    let message = result.error?.code === 'QUERY_CREDENTIALS'
      ? 'Remove URL credentials before testing a bearer-only endpoint.'
      : 'No access decision established. Check the endpoint, identity and server health.';
    if (identity.expected === 'allow') {
      if (allowed) {
        baselinePassed = true;
        outcome = 'passed'; message = 'Expected access returned a 2xx response.';
      } else if (denied) {
        outcome = 'failed'; message = 'Expected access was denied. Check this test identity and its permissions.';
      }
    } else if (!baselinePassed) {
      message = 'No allowed identity succeeded; fix the baseline before assessing denied identities.';
    } else if (allowed) {
      outcome = 'failed'; message = 'Unexpected 2xx response. Review the response and enforce ownership, tenant and role checks on the server.';
    } else if (denied) {
      outcome = 'passed'; message = 'Expected denial returned HTTP 401 or 403.';
    }
    report.results.push({ identity: identity.name, expected: identity.expected, statusCode, outcome, message });
  }
  return report;
}
