import { createHash, randomBytes } from 'node:crypto';

export interface OAuth2TokenResponse {
  accessToken: string;
  refreshToken?: string;
  tokenType: string;
  expiresIn?: number;
  expiresAt?: string;
  scope?: string;
}

export function generatePkcePair(): {
  codeVerifier: string;
  codeChallenge: string;
  state: string;
} {
  const codeVerifier = randomBytes(32).toString('base64url');
  const codeChallenge = createHash('sha256').update(codeVerifier).digest('base64url');
  const state = randomBytes(16).toString('hex');
  return { codeVerifier, codeChallenge, state };
}

export function buildAuthorizationUrl(params: {
  authorizationUrl: string;
  clientId: string;
  redirectUri: string;
  scope?: string;
  state: string;
  codeChallenge: string;
}): string {
  const url = new URL(params.authorizationUrl);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('client_id', params.clientId);
  url.searchParams.set('redirect_uri', params.redirectUri);
  url.searchParams.set('state', params.state);
  url.searchParams.set('code_challenge', params.codeChallenge);
  url.searchParams.set('code_challenge_method', 'S256');
  if (params.scope?.trim()) url.searchParams.set('scope', params.scope.trim());
  return url.toString();
}

async function postTokenEndpoint(
  tokenUrl: string,
  formParams: Record<string, string>,
): Promise<OAuth2TokenResponse> {
  const body = new URLSearchParams(formParams);
  const res = await fetch(tokenUrl, {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(15_000),
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: body.toString(),
  });
  const payload = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const errMsg =
      typeof payload.error_description === 'string'
        ? payload.error_description
        : typeof payload.error === 'string'
          ? payload.error
          : `OAuth2 token request failed with HTTP ${res.status}`;
    throw new Error(errMsg);
  }
  const accessToken = typeof payload.access_token === 'string' ? payload.access_token : '';
  if (!accessToken) {
    throw new Error('OAuth2 token response missing access_token');
  }
  const expiresIn = typeof payload.expires_in === 'number' ? payload.expires_in : undefined;
  return {
    accessToken,
    refreshToken: typeof payload.refresh_token === 'string' ? payload.refresh_token : undefined,
    tokenType: typeof payload.token_type === 'string' ? payload.token_type : 'Bearer',
    expiresIn,
    expiresAt: expiresIn ? new Date(Date.now() + expiresIn * 1000).toISOString() : undefined,
    scope: typeof payload.scope === 'string' ? payload.scope : undefined,
  };
}

export async function exchangeClientCredentials(params: {
  tokenUrl: string;
  clientId: string;
  clientSecret: string;
  scope?: string;
}): Promise<OAuth2TokenResponse> {
  const form: Record<string, string> = {
    grant_type: 'client_credentials',
    client_id: params.clientId,
    client_secret: params.clientSecret,
  };
  if (params.scope?.trim()) form.scope = params.scope.trim();
  return postTokenEndpoint(params.tokenUrl, form);
}

export async function exchangeAuthorizationCode(params: {
  tokenUrl: string;
  clientId: string;
  clientSecret?: string;
  code: string;
  redirectUri: string;
  codeVerifier: string;
}): Promise<OAuth2TokenResponse> {
  const form: Record<string, string> = {
    grant_type: 'authorization_code',
    client_id: params.clientId,
    code: params.code,
    redirect_uri: params.redirectUri,
    code_verifier: params.codeVerifier,
  };
  if (params.clientSecret) form.client_secret = params.clientSecret;
  return postTokenEndpoint(params.tokenUrl, form);
}

export async function refreshOAuth2Token(params: {
  tokenUrl: string;
  clientId: string;
  clientSecret?: string;
  refreshToken: string;
  scope?: string;
}): Promise<OAuth2TokenResponse> {
  const form: Record<string, string> = {
    grant_type: 'refresh_token',
    client_id: params.clientId,
    refresh_token: params.refreshToken,
  };
  if (params.clientSecret) form.client_secret = params.clientSecret;
  if (params.scope?.trim()) form.scope = params.scope.trim();
  return postTokenEndpoint(params.tokenUrl, form);
}
