export interface OAuth2TokenResponse {
    accessToken: string;
    refreshToken?: string;
    tokenType: string;
    expiresIn?: number;
    expiresAt?: string;
    scope?: string;
}
export declare function generatePkcePair(): {
    codeVerifier: string;
    codeChallenge: string;
    state: string;
};
export declare function buildAuthorizationUrl(params: {
    authorizationUrl: string;
    clientId: string;
    redirectUri: string;
    scope?: string;
    state: string;
    codeChallenge: string;
}): string;
export declare function exchangeClientCredentials(params: {
    tokenUrl: string;
    clientId: string;
    clientSecret: string;
    scope?: string;
}): Promise<OAuth2TokenResponse>;
export declare function exchangeAuthorizationCode(params: {
    tokenUrl: string;
    clientId: string;
    clientSecret?: string;
    code: string;
    redirectUri: string;
    codeVerifier: string;
}): Promise<OAuth2TokenResponse>;
export declare function refreshOAuth2Token(params: {
    tokenUrl: string;
    clientId: string;
    clientSecret?: string;
    refreshToken: string;
    scope?: string;
}): Promise<OAuth2TokenResponse>;
