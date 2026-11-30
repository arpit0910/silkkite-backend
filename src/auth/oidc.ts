import { createRemoteJWKSet, jwtVerify } from 'jose';
import type { AuthSessionUser } from './session.js';

interface OidcDiscoveryDoc {
  issuer: string;
  jwks_uri: string;
}

const discoveryCache = new Map<string, { jwks: ReturnType<typeof createRemoteJWKSet>; issuer: string }>();

export async function verifyOidcAccessToken(token: string): Promise<AuthSessionUser | null> {
  const issuerUrl = process.env.OIDC_ISSUER_URL;
  if (!issuerUrl) return null;

  try {
    let cached = discoveryCache.get(issuerUrl);
    if (!cached) {
      const wellKnownUrl = `${issuerUrl.replace(/\/$/, '')}/.well-known/openid-configuration`;
      const res = await fetch(wellKnownUrl);
      if (!res.ok) return null;
      const doc = (await res.json()) as OidcDiscoveryDoc;
      if (!doc.jwks_uri || !doc.issuer) return null;
      cached = {
        issuer: doc.issuer,
        jwks: createRemoteJWKSet(new URL(doc.jwks_uri)),
      };
      discoveryCache.set(issuerUrl, cached);
    }

    const audience = process.env.OIDC_CLIENT_ID || undefined;
    const { payload } = await jwtVerify(token, cached.jwks, {
      issuer: cached.issuer,
      audience,
    });

    const sub = typeof payload.sub === 'string' ? payload.sub : null;
    if (!sub) return null;

    const email = typeof payload.email === 'string' ? payload.email : `${sub}@oidc.local`;
    const displayName =
      typeof payload.name === 'string'
        ? payload.name
        : typeof payload.preferred_username === 'string'
          ? payload.preferred_username
          : email;
    const organisationId =
      typeof payload.org_id === 'string' ? payload.org_id : 'org-default';

    return {
      userId: sub,
      email,
      displayName,
      organisationId,
      role: 'VIEWER',
    };
  } catch {
    return null;
  }
}

export function clearOidcDiscoveryCache(): void {
  discoveryCache.clear();
}
