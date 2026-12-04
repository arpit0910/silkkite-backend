export declare function signAwsSigV4(params: {
    method: string;
    url: URL;
    headers: Array<{
        key: string;
        value: string;
    }>;
    body: Buffer | null;
    accessKeyId: string;
    secretAccessKey: string;
    sessionToken?: string;
    region: string;
    service: string;
    now?: Date;
}): {
    headers: Array<{
        key: string;
        value: string;
    }>;
    secretValues: string[];
};
export declare function signOAuth1HmacSha1(params: {
    method: string;
    url: URL;
    consumerKey: string;
    consumerSecret: string;
    token?: string;
    tokenSecret?: string;
    timestamp?: string;
    nonce?: string;
}): {
    authorizationHeader: string;
    secretValues: string[];
};
export declare function buildDigestAuthHeader(params: {
    method: string;
    uri: string;
    username: string;
    password: string;
    challengeHeader: string;
    nc?: string;
    cnonce?: string;
}): {
    authorizationHeader: string;
    secretValues: string[];
};
