import { createHash, createHmac, randomBytes } from 'node:crypto';

function sha256Hex(data: string | Buffer): string {
  return createHash('sha256').update(data).digest('hex');
}

function hmacSha256(key: string | Buffer, data: string): Buffer {
  return createHmac('sha256', key).update(data).digest();
}

export function signAwsSigV4(params: {
  method: string;
  url: URL;
  headers: Array<{ key: string; value: string }>;
  body: Buffer | null;
  accessKeyId: string;
  secretAccessKey: string;
  sessionToken?: string;
  region: string;
  service: string;
  now?: Date;
}): { headers: Array<{ key: string; value: string }>; secretValues: string[] } {
  const date = params.now ?? new Date();
  const amzDate = date.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = sha256Hex(params.body ?? Buffer.alloc(0));

  const canonicalHeadersMap = new Map<string, string>();
  for (const h of params.headers) {
    canonicalHeadersMap.set(h.key.toLowerCase(), h.value.trim().replace(/\s+/g, ' '));
  }
  canonicalHeadersMap.set('host', params.url.host);
  canonicalHeadersMap.set('x-amz-date', amzDate);
  if (params.sessionToken) {
    canonicalHeadersMap.set('x-amz-security-token', params.sessionToken);
  }

  const sortedKeys = Array.from(canonicalHeadersMap.keys()).sort();
  const canonicalHeaders = sortedKeys.map((k) => `${k}:${canonicalHeadersMap.get(k)}\n`).join('');
  const signedHeaders = sortedKeys.join(';');

  const queryPairs = Array.from(params.url.searchParams.entries())
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join('&');

  const canonicalRequest = [
    params.method.toUpperCase(),
    params.url.pathname || '/',
    queryPairs,
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const credentialScope = `${dateStamp}/${params.region}/${params.service}/aws4_request`;
  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, credentialScope, sha256Hex(canonicalRequest)].join('\n');

  const kDate = hmacSha256(`AWS4${params.secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, params.region);
  const kService = hmacSha256(kRegion, params.service);
  const kSigning = hmacSha256(kService, 'aws4_request');
  const signature = createHmac('sha256', kSigning).update(stringToSign).digest('hex');

  const authHeader =
    `AWS4-HMAC-SHA256 Credential=${params.accessKeyId}/${credentialScope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const outHeaders: Array<{ key: string; value: string }> = [
    { key: 'X-Amz-Date', value: amzDate },
    { key: 'Authorization', value: authHeader },
  ];
  if (params.sessionToken) {
    outHeaders.push({ key: 'X-Amz-Security-Token', value: params.sessionToken });
  }
  return {
    headers: outHeaders,
    secretValues: [params.secretAccessKey, ...(params.sessionToken ? [params.sessionToken] : [])].filter(Boolean),
  };
}

function rfc3986Encode(str: string): string {
  return encodeURIComponent(str).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}

export function signOAuth1HmacSha1(params: {
  method: string;
  url: URL;
  consumerKey: string;
  consumerSecret: string;
  token?: string;
  tokenSecret?: string;
  timestamp?: string;
  nonce?: string;
}): { authorizationHeader: string; secretValues: string[] } {
  const oauthParams: Record<string, string> = {
    oauth_consumer_key: params.consumerKey,
    oauth_nonce: params.nonce ?? randomBytes(12).toString('hex'),
    oauth_signature_method: 'HMAC-SHA1',
    oauth_timestamp: params.timestamp ?? Math.floor(Date.now() / 1000).toString(),
    oauth_version: '1.0',
  };
  if (params.token) oauthParams.oauth_token = params.token;

  const allPairs: Array<[string, string]> = [];
  for (const [k, v] of Object.entries(oauthParams)) allPairs.push([k, v]);
  for (const [k, v] of params.url.searchParams.entries()) allPairs.push([k, v]);

  const normalizedParams = allPairs
    .map(([k, v]) => [rfc3986Encode(k), rfc3986Encode(v)] as const)
    .sort(([a1, b1], [a2, b2]) => (a1 === a2 ? (b1 < b2 ? -1 : b1 > b2 ? 1 : 0) : a1 < a2 ? -1 : 1))
    .map(([k, v]) => `${k}=${v}`)
    .join('&');

  const baseUrl = `${params.url.origin}${params.url.pathname}`;
  const baseString = [
    params.method.toUpperCase(),
    rfc3986Encode(baseUrl),
    rfc3986Encode(normalizedParams),
  ].join('&');

  const signingKey = `${rfc3986Encode(params.consumerSecret)}&${rfc3986Encode(params.tokenSecret ?? '')}`;
  const signature = createHmac('sha1', signingKey).update(baseString).digest('base64');

  const headerParts = Object.entries({ ...oauthParams, oauth_signature: signature })
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${rfc3986Encode(k)}="${rfc3986Encode(v)}"`);

  return {
    authorizationHeader: `OAuth ${headerParts.join(', ')}`,
    secretValues: [params.consumerSecret, ...(params.tokenSecret ? [params.tokenSecret] : [])].filter(Boolean),
  };
}

export function buildDigestAuthHeader(params: {
  method: string;
  uri: string;
  username: string;
  password: string;
  challengeHeader: string;
  nc?: string;
  cnonce?: string;
}): { authorizationHeader: string; secretValues: string[] } {
  const attrs: Record<string, string> = {};
  const regex = /([a-zA-Z0-9_-]+)=(?:"([^"]*)"|([^,\s]+))/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(params.challengeHeader)) !== null) {
    attrs[match[1]!.toLowerCase()] = (match[2] ?? match[3] ?? '').trim();
  }
  const realm = attrs.realm ?? '';
  const nonce = attrs.nonce ?? '';
  const qop = attrs.qop?.split(',').map((s) => s.trim()).includes('auth') ? 'auth' : attrs.qop ?? '';
  const algo = (attrs.algorithm ?? 'MD5').toUpperCase();
  const hashFn = (s: string) =>
    createHash(algo.startsWith('SHA-256') ? 'sha256' : 'md5').update(s).digest('hex');

  const ha1 = hashFn(`${params.username}:${realm}:${params.password}`);
  const ha2 = hashFn(`${params.method.toUpperCase()}:${params.uri}`);
  const nc = params.nc ?? '00000001';
  const cnonce = params.cnonce ?? randomBytes(8).toString('hex');

  const response = qop
    ? hashFn(`${ha1}:${nonce}:${nc}:${cnonce}:${qop}:${ha2}`)
    : hashFn(`${ha1}:${nonce}:${ha2}`);

  const fields = [
    `username="${params.username}"`,
    `realm="${realm}"`,
    `nonce="${nonce}"`,
    `uri="${params.uri}"`,
    ...(qop ? [`qop=${qop}`, `nc=${nc}`, `cnonce="${cnonce}"`] : []),
    `response="${response}"`,
    ...(attrs.opaque ? [`opaque="${attrs.opaque}"`] : []),
  ];

  return {
    authorizationHeader: `Digest ${fields.join(', ')}`,
    secretValues: [params.password].filter(Boolean),
  };
}
