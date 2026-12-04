import { z } from 'zod';
export declare const RoleSchema: z.ZodEnum<["OWNER", "ADMIN", "EDITOR", "TESTER", "VIEWER"]>;
export type Role = z.infer<typeof RoleSchema>;
export declare const ProtocolSchema: z.ZodEnum<["http", "graphql", "websocket", "sse", "grpc"]>;
export type Protocol = z.infer<typeof ProtocolSchema>;
export declare const KeyValueEntrySchema: z.ZodObject<{
    id: z.ZodString;
    key: z.ZodString;
    value: z.ZodString;
    enabled: z.ZodDefault<z.ZodBoolean>;
    description: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    value: string;
    id: string;
    key: string;
    enabled: boolean;
    description?: string | undefined;
}, {
    value: string;
    id: string;
    key: string;
    enabled?: boolean | undefined;
    description?: string | undefined;
}>;
export type KeyValueEntry = z.infer<typeof KeyValueEntrySchema>;
export declare const MultipartFieldSchema: z.ZodDiscriminatedUnion<"fieldType", [z.ZodObject<{
    id: z.ZodString;
    fieldType: z.ZodLiteral<"text">;
    key: z.ZodString;
    value: z.ZodString;
    enabled: z.ZodDefault<z.ZodBoolean>;
    contentType: z.ZodOptional<z.ZodString>;
    description: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    value: string;
    id: string;
    key: string;
    enabled: boolean;
    fieldType: "text";
    description?: string | undefined;
    contentType?: string | undefined;
}, {
    value: string;
    id: string;
    key: string;
    fieldType: "text";
    enabled?: boolean | undefined;
    description?: string | undefined;
    contentType?: string | undefined;
}>, z.ZodObject<{
    id: z.ZodString;
    fieldType: z.ZodLiteral<"file">;
    key: z.ZodString;
    fileName: z.ZodString;
    filePath: z.ZodOptional<z.ZodString>;
    contentBase64: z.ZodOptional<z.ZodString>;
    mimeType: z.ZodOptional<z.ZodString>;
    enabled: z.ZodDefault<z.ZodBoolean>;
    description: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    id: string;
    key: string;
    enabled: boolean;
    fieldType: "file";
    fileName: string;
    description?: string | undefined;
    filePath?: string | undefined;
    contentBase64?: string | undefined;
    mimeType?: string | undefined;
}, {
    id: string;
    key: string;
    fieldType: "file";
    fileName: string;
    enabled?: boolean | undefined;
    description?: string | undefined;
    filePath?: string | undefined;
    contentBase64?: string | undefined;
    mimeType?: string | undefined;
}>]>;
export type MultipartField = z.infer<typeof MultipartFieldSchema>;
export declare const RawLanguageSchema: z.ZodEnum<["json", "xml", "text", "html", "javascript"]>;
export type RawLanguage = z.infer<typeof RawLanguageSchema>;
export declare const BodyConfigSchema: z.ZodDiscriminatedUnion<"mode", [z.ZodObject<{
    mode: z.ZodLiteral<"none">;
}, "strip", z.ZodTypeAny, {
    mode: "none";
}, {
    mode: "none";
}>, z.ZodObject<{
    mode: z.ZodLiteral<"raw">;
    language: z.ZodDefault<z.ZodEnum<["json", "xml", "text", "html", "javascript"]>>;
    raw: z.ZodDefault<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    mode: "raw";
    raw: string;
    language: "text" | "json" | "xml" | "html" | "javascript";
}, {
    mode: "raw";
    raw?: string | undefined;
    language?: "text" | "json" | "xml" | "html" | "javascript" | undefined;
}>, z.ZodObject<{
    mode: z.ZodLiteral<"urlencoded">;
    entries: z.ZodDefault<z.ZodArray<z.ZodObject<{
        id: z.ZodString;
        key: z.ZodString;
        value: z.ZodString;
        enabled: z.ZodDefault<z.ZodBoolean>;
        description: z.ZodOptional<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        value: string;
        id: string;
        key: string;
        enabled: boolean;
        description?: string | undefined;
    }, {
        value: string;
        id: string;
        key: string;
        enabled?: boolean | undefined;
        description?: string | undefined;
    }>, "many">>;
}, "strip", z.ZodTypeAny, {
    entries: {
        value: string;
        id: string;
        key: string;
        enabled: boolean;
        description?: string | undefined;
    }[];
    mode: "urlencoded";
}, {
    mode: "urlencoded";
    entries?: {
        value: string;
        id: string;
        key: string;
        enabled?: boolean | undefined;
        description?: string | undefined;
    }[] | undefined;
}>, z.ZodObject<{
    mode: z.ZodLiteral<"multipart">;
    entries: z.ZodDefault<z.ZodArray<z.ZodDiscriminatedUnion<"fieldType", [z.ZodObject<{
        id: z.ZodString;
        fieldType: z.ZodLiteral<"text">;
        key: z.ZodString;
        value: z.ZodString;
        enabled: z.ZodDefault<z.ZodBoolean>;
        contentType: z.ZodOptional<z.ZodString>;
        description: z.ZodOptional<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        value: string;
        id: string;
        key: string;
        enabled: boolean;
        fieldType: "text";
        description?: string | undefined;
        contentType?: string | undefined;
    }, {
        value: string;
        id: string;
        key: string;
        fieldType: "text";
        enabled?: boolean | undefined;
        description?: string | undefined;
        contentType?: string | undefined;
    }>, z.ZodObject<{
        id: z.ZodString;
        fieldType: z.ZodLiteral<"file">;
        key: z.ZodString;
        fileName: z.ZodString;
        filePath: z.ZodOptional<z.ZodString>;
        contentBase64: z.ZodOptional<z.ZodString>;
        mimeType: z.ZodOptional<z.ZodString>;
        enabled: z.ZodDefault<z.ZodBoolean>;
        description: z.ZodOptional<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        id: string;
        key: string;
        enabled: boolean;
        fieldType: "file";
        fileName: string;
        description?: string | undefined;
        filePath?: string | undefined;
        contentBase64?: string | undefined;
        mimeType?: string | undefined;
    }, {
        id: string;
        key: string;
        fieldType: "file";
        fileName: string;
        enabled?: boolean | undefined;
        description?: string | undefined;
        filePath?: string | undefined;
        contentBase64?: string | undefined;
        mimeType?: string | undefined;
    }>]>, "many">>;
}, "strip", z.ZodTypeAny, {
    entries: ({
        value: string;
        id: string;
        key: string;
        enabled: boolean;
        fieldType: "text";
        description?: string | undefined;
        contentType?: string | undefined;
    } | {
        id: string;
        key: string;
        enabled: boolean;
        fieldType: "file";
        fileName: string;
        description?: string | undefined;
        filePath?: string | undefined;
        contentBase64?: string | undefined;
        mimeType?: string | undefined;
    })[];
    mode: "multipart";
}, {
    mode: "multipart";
    entries?: ({
        value: string;
        id: string;
        key: string;
        fieldType: "text";
        enabled?: boolean | undefined;
        description?: string | undefined;
        contentType?: string | undefined;
    } | {
        id: string;
        key: string;
        fieldType: "file";
        fileName: string;
        enabled?: boolean | undefined;
        description?: string | undefined;
        filePath?: string | undefined;
        contentBase64?: string | undefined;
        mimeType?: string | undefined;
    })[] | undefined;
}>, z.ZodObject<{
    mode: z.ZodLiteral<"binary">;
    fileName: z.ZodDefault<z.ZodString>;
    filePath: z.ZodOptional<z.ZodString>;
    contentBase64: z.ZodOptional<z.ZodString>;
    mimeType: z.ZodDefault<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    fileName: string;
    mimeType: string;
    mode: "binary";
    filePath?: string | undefined;
    contentBase64?: string | undefined;
}, {
    mode: "binary";
    fileName?: string | undefined;
    filePath?: string | undefined;
    contentBase64?: string | undefined;
    mimeType?: string | undefined;
}>, z.ZodObject<{
    mode: z.ZodLiteral<"graphql">;
    query: z.ZodDefault<z.ZodString>;
    variables: z.ZodDefault<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    mode: "graphql";
    query: string;
    variables: string;
}, {
    mode: "graphql";
    query?: string | undefined;
    variables?: string | undefined;
}>]>;
export type BodyConfig = z.infer<typeof BodyConfigSchema>;
export declare const AuthConfigSchema: z.ZodDiscriminatedUnion<"type", [z.ZodObject<{
    type: z.ZodLiteral<"inherit">;
}, "strip", z.ZodTypeAny, {
    type: "inherit";
}, {
    type: "inherit";
}>, z.ZodObject<{
    type: z.ZodLiteral<"none">;
}, "strip", z.ZodTypeAny, {
    type: "none";
}, {
    type: "none";
}>, z.ZodObject<{
    type: z.ZodLiteral<"basic">;
    username: z.ZodDefault<z.ZodString>;
    password: z.ZodDefault<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    type: "basic";
    username: string;
    password: string;
}, {
    type: "basic";
    username?: string | undefined;
    password?: string | undefined;
}>, z.ZodObject<{
    type: z.ZodLiteral<"bearer">;
    token: z.ZodDefault<z.ZodString>;
    prefix: z.ZodDefault<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    type: "bearer";
    token: string;
    prefix: string;
}, {
    type: "bearer";
    token?: string | undefined;
    prefix?: string | undefined;
}>, z.ZodObject<{
    type: z.ZodLiteral<"apikey">;
    key: z.ZodDefault<z.ZodString>;
    value: z.ZodDefault<z.ZodString>;
    in: z.ZodDefault<z.ZodEnum<["header", "query"]>>;
}, "strip", z.ZodTypeAny, {
    value: string;
    type: "apikey";
    key: string;
    in: "query" | "header";
}, {
    type: "apikey";
    value?: string | undefined;
    key?: string | undefined;
    in?: "query" | "header" | undefined;
}>, z.ZodObject<{
    type: z.ZodLiteral<"oauth2">;
    grantType: z.ZodDefault<z.ZodEnum<["authorization_code_pkce", "client_credentials"]>>;
    accessToken: z.ZodDefault<z.ZodString>;
    tokenUrl: z.ZodDefault<z.ZodString>;
    authorizationUrl: z.ZodDefault<z.ZodString>;
    clientId: z.ZodDefault<z.ZodString>;
    clientSecretRef: z.ZodOptional<z.ZodString>;
    scope: z.ZodDefault<z.ZodString>;
    headerPrefix: z.ZodDefault<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    type: "oauth2";
    grantType: "authorization_code_pkce" | "client_credentials";
    accessToken: string;
    tokenUrl: string;
    authorizationUrl: string;
    clientId: string;
    scope: string;
    headerPrefix: string;
    clientSecretRef?: string | undefined;
}, {
    type: "oauth2";
    grantType?: "authorization_code_pkce" | "client_credentials" | undefined;
    accessToken?: string | undefined;
    tokenUrl?: string | undefined;
    authorizationUrl?: string | undefined;
    clientId?: string | undefined;
    clientSecretRef?: string | undefined;
    scope?: string | undefined;
    headerPrefix?: string | undefined;
}>, z.ZodObject<{
    type: z.ZodLiteral<"awsv4">;
    accessKeyId: z.ZodDefault<z.ZodString>;
    secretAccessKey: z.ZodDefault<z.ZodString>;
    sessionToken: z.ZodDefault<z.ZodString>;
    region: z.ZodDefault<z.ZodString>;
    service: z.ZodDefault<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    type: "awsv4";
    accessKeyId: string;
    secretAccessKey: string;
    sessionToken: string;
    region: string;
    service: string;
}, {
    type: "awsv4";
    accessKeyId?: string | undefined;
    secretAccessKey?: string | undefined;
    sessionToken?: string | undefined;
    region?: string | undefined;
    service?: string | undefined;
}>, z.ZodObject<{
    type: z.ZodLiteral<"oauth1">;
    consumerKey: z.ZodDefault<z.ZodString>;
    consumerSecret: z.ZodDefault<z.ZodString>;
    token: z.ZodDefault<z.ZodString>;
    tokenSecret: z.ZodDefault<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    type: "oauth1";
    token: string;
    consumerKey: string;
    consumerSecret: string;
    tokenSecret: string;
}, {
    type: "oauth1";
    token?: string | undefined;
    consumerKey?: string | undefined;
    consumerSecret?: string | undefined;
    tokenSecret?: string | undefined;
}>, z.ZodObject<{
    type: z.ZodLiteral<"digest">;
    username: z.ZodDefault<z.ZodString>;
    password: z.ZodDefault<z.ZodString>;
    challengeHeader: z.ZodDefault<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    type: "digest";
    username: string;
    password: string;
    challengeHeader: string;
}, {
    type: "digest";
    username?: string | undefined;
    password?: string | undefined;
    challengeHeader?: string | undefined;
}>, z.ZodObject<{
    type: z.ZodLiteral<"ntlm">;
    username: z.ZodDefault<z.ZodString>;
    password: z.ZodDefault<z.ZodString>;
    domain: z.ZodDefault<z.ZodString>;
    workstation: z.ZodDefault<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    type: "ntlm";
    username: string;
    password: string;
    domain: string;
    workstation: string;
}, {
    type: "ntlm";
    username?: string | undefined;
    password?: string | undefined;
    domain?: string | undefined;
    workstation?: string | undefined;
}>, z.ZodObject<{
    type: z.ZodLiteral<"hawk">;
    authId: z.ZodDefault<z.ZodString>;
    authKey: z.ZodDefault<z.ZodString>;
    algorithm: z.ZodDefault<z.ZodEnum<["sha256", "sha1"]>>;
}, "strip", z.ZodTypeAny, {
    type: "hawk";
    authId: string;
    authKey: string;
    algorithm: "sha256" | "sha1";
}, {
    type: "hawk";
    authId?: string | undefined;
    authKey?: string | undefined;
    algorithm?: "sha256" | "sha1" | undefined;
}>]>;
export type AuthConfig = z.infer<typeof AuthConfigSchema>;
export declare const ScriptBlockSchema: z.ZodObject<{
    code: z.ZodDefault<z.ZodString>;
    approved: z.ZodDefault<z.ZodBoolean>;
    importedFrom: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    code: string;
    approved: boolean;
    importedFrom?: string | undefined;
}, {
    code?: string | undefined;
    approved?: boolean | undefined;
    importedFrom?: string | undefined;
}>;
export declare const RequestScriptsSchema: z.ZodObject<{
    preRequest: z.ZodDefault<z.ZodObject<{
        code: z.ZodDefault<z.ZodString>;
        approved: z.ZodDefault<z.ZodBoolean>;
        importedFrom: z.ZodOptional<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        code: string;
        approved: boolean;
        importedFrom?: string | undefined;
    }, {
        code?: string | undefined;
        approved?: boolean | undefined;
        importedFrom?: string | undefined;
    }>>;
    postResponse: z.ZodDefault<z.ZodObject<{
        code: z.ZodDefault<z.ZodString>;
        approved: z.ZodDefault<z.ZodBoolean>;
        importedFrom: z.ZodOptional<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        code: string;
        approved: boolean;
        importedFrom?: string | undefined;
    }, {
        code?: string | undefined;
        approved?: boolean | undefined;
        importedFrom?: string | undefined;
    }>>;
}, "strip", z.ZodTypeAny, {
    preRequest: {
        code: string;
        approved: boolean;
        importedFrom?: string | undefined;
    };
    postResponse: {
        code: string;
        approved: boolean;
        importedFrom?: string | undefined;
    };
}, {
    preRequest?: {
        code?: string | undefined;
        approved?: boolean | undefined;
        importedFrom?: string | undefined;
    } | undefined;
    postResponse?: {
        code?: string | undefined;
        approved?: boolean | undefined;
        importedFrom?: string | undefined;
    } | undefined;
}>;
export declare const RequestSettingsSchema: z.ZodObject<{
    timeoutMs: z.ZodDefault<z.ZodNumber>;
    followRedirects: z.ZodDefault<z.ZodBoolean>;
    maxRedirects: z.ZodDefault<z.ZodNumber>;
    verifyTls: z.ZodDefault<z.ZodBoolean>;
    decompress: z.ZodDefault<z.ZodBoolean>;
    maxResponseBytes: z.ZodDefault<z.ZodNumber>;
    preserveHeaderOrder: z.ZodDefault<z.ZodBoolean>;
    engine: z.ZodDefault<z.ZodEnum<["auto", "undici", "node-http"]>>;
    sendCookies: z.ZodDefault<z.ZodBoolean>;
    storeCookies: z.ZodDefault<z.ZodBoolean>;
    forwardAuthOnCrossOriginRedirect: z.ZodDefault<z.ZodBoolean>;
    retryCount: z.ZodOptional<z.ZodNumber>;
    retryDelayMs: z.ZodOptional<z.ZodNumber>;
}, "strip", z.ZodTypeAny, {
    timeoutMs: number;
    followRedirects: boolean;
    maxRedirects: number;
    verifyTls: boolean;
    decompress: boolean;
    maxResponseBytes: number;
    preserveHeaderOrder: boolean;
    engine: "auto" | "undici" | "node-http";
    sendCookies: boolean;
    storeCookies: boolean;
    forwardAuthOnCrossOriginRedirect: boolean;
    retryCount?: number | undefined;
    retryDelayMs?: number | undefined;
}, {
    timeoutMs?: number | undefined;
    followRedirects?: boolean | undefined;
    maxRedirects?: number | undefined;
    verifyTls?: boolean | undefined;
    decompress?: boolean | undefined;
    maxResponseBytes?: number | undefined;
    preserveHeaderOrder?: boolean | undefined;
    engine?: "auto" | "undici" | "node-http" | undefined;
    sendCookies?: boolean | undefined;
    storeCookies?: boolean | undefined;
    forwardAuthOnCrossOriginRedirect?: boolean | undefined;
    retryCount?: number | undefined;
    retryDelayMs?: number | undefined;
}>;
export declare const RequestDefinitionSchema: z.ZodObject<{
    id: z.ZodString;
    workspaceId: z.ZodString;
    collectionId: z.ZodString;
    folderId: z.ZodDefault<z.ZodNullable<z.ZodString>>;
    name: z.ZodString;
    protocol: z.ZodDefault<z.ZodEnum<["http", "graphql", "websocket", "sse", "grpc"]>>;
    method: z.ZodDefault<z.ZodString>;
    urlTemplate: z.ZodDefault<z.ZodString>;
    queryParams: z.ZodDefault<z.ZodArray<z.ZodObject<{
        id: z.ZodString;
        key: z.ZodString;
        value: z.ZodString;
        enabled: z.ZodDefault<z.ZodBoolean>;
        description: z.ZodOptional<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        value: string;
        id: string;
        key: string;
        enabled: boolean;
        description?: string | undefined;
    }, {
        value: string;
        id: string;
        key: string;
        enabled?: boolean | undefined;
        description?: string | undefined;
    }>, "many">>;
    headers: z.ZodDefault<z.ZodArray<z.ZodObject<{
        id: z.ZodString;
        key: z.ZodString;
        value: z.ZodString;
        enabled: z.ZodDefault<z.ZodBoolean>;
        description: z.ZodOptional<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        value: string;
        id: string;
        key: string;
        enabled: boolean;
        description?: string | undefined;
    }, {
        value: string;
        id: string;
        key: string;
        enabled?: boolean | undefined;
        description?: string | undefined;
    }>, "many">>;
    auth: z.ZodDefault<z.ZodDiscriminatedUnion<"type", [z.ZodObject<{
        type: z.ZodLiteral<"inherit">;
    }, "strip", z.ZodTypeAny, {
        type: "inherit";
    }, {
        type: "inherit";
    }>, z.ZodObject<{
        type: z.ZodLiteral<"none">;
    }, "strip", z.ZodTypeAny, {
        type: "none";
    }, {
        type: "none";
    }>, z.ZodObject<{
        type: z.ZodLiteral<"basic">;
        username: z.ZodDefault<z.ZodString>;
        password: z.ZodDefault<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        type: "basic";
        username: string;
        password: string;
    }, {
        type: "basic";
        username?: string | undefined;
        password?: string | undefined;
    }>, z.ZodObject<{
        type: z.ZodLiteral<"bearer">;
        token: z.ZodDefault<z.ZodString>;
        prefix: z.ZodDefault<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        type: "bearer";
        token: string;
        prefix: string;
    }, {
        type: "bearer";
        token?: string | undefined;
        prefix?: string | undefined;
    }>, z.ZodObject<{
        type: z.ZodLiteral<"apikey">;
        key: z.ZodDefault<z.ZodString>;
        value: z.ZodDefault<z.ZodString>;
        in: z.ZodDefault<z.ZodEnum<["header", "query"]>>;
    }, "strip", z.ZodTypeAny, {
        value: string;
        type: "apikey";
        key: string;
        in: "query" | "header";
    }, {
        type: "apikey";
        value?: string | undefined;
        key?: string | undefined;
        in?: "query" | "header" | undefined;
    }>, z.ZodObject<{
        type: z.ZodLiteral<"oauth2">;
        grantType: z.ZodDefault<z.ZodEnum<["authorization_code_pkce", "client_credentials"]>>;
        accessToken: z.ZodDefault<z.ZodString>;
        tokenUrl: z.ZodDefault<z.ZodString>;
        authorizationUrl: z.ZodDefault<z.ZodString>;
        clientId: z.ZodDefault<z.ZodString>;
        clientSecretRef: z.ZodOptional<z.ZodString>;
        scope: z.ZodDefault<z.ZodString>;
        headerPrefix: z.ZodDefault<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        type: "oauth2";
        grantType: "authorization_code_pkce" | "client_credentials";
        accessToken: string;
        tokenUrl: string;
        authorizationUrl: string;
        clientId: string;
        scope: string;
        headerPrefix: string;
        clientSecretRef?: string | undefined;
    }, {
        type: "oauth2";
        grantType?: "authorization_code_pkce" | "client_credentials" | undefined;
        accessToken?: string | undefined;
        tokenUrl?: string | undefined;
        authorizationUrl?: string | undefined;
        clientId?: string | undefined;
        clientSecretRef?: string | undefined;
        scope?: string | undefined;
        headerPrefix?: string | undefined;
    }>, z.ZodObject<{
        type: z.ZodLiteral<"awsv4">;
        accessKeyId: z.ZodDefault<z.ZodString>;
        secretAccessKey: z.ZodDefault<z.ZodString>;
        sessionToken: z.ZodDefault<z.ZodString>;
        region: z.ZodDefault<z.ZodString>;
        service: z.ZodDefault<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        type: "awsv4";
        accessKeyId: string;
        secretAccessKey: string;
        sessionToken: string;
        region: string;
        service: string;
    }, {
        type: "awsv4";
        accessKeyId?: string | undefined;
        secretAccessKey?: string | undefined;
        sessionToken?: string | undefined;
        region?: string | undefined;
        service?: string | undefined;
    }>, z.ZodObject<{
        type: z.ZodLiteral<"oauth1">;
        consumerKey: z.ZodDefault<z.ZodString>;
        consumerSecret: z.ZodDefault<z.ZodString>;
        token: z.ZodDefault<z.ZodString>;
        tokenSecret: z.ZodDefault<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        type: "oauth1";
        token: string;
        consumerKey: string;
        consumerSecret: string;
        tokenSecret: string;
    }, {
        type: "oauth1";
        token?: string | undefined;
        consumerKey?: string | undefined;
        consumerSecret?: string | undefined;
        tokenSecret?: string | undefined;
    }>, z.ZodObject<{
        type: z.ZodLiteral<"digest">;
        username: z.ZodDefault<z.ZodString>;
        password: z.ZodDefault<z.ZodString>;
        challengeHeader: z.ZodDefault<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        type: "digest";
        username: string;
        password: string;
        challengeHeader: string;
    }, {
        type: "digest";
        username?: string | undefined;
        password?: string | undefined;
        challengeHeader?: string | undefined;
    }>, z.ZodObject<{
        type: z.ZodLiteral<"ntlm">;
        username: z.ZodDefault<z.ZodString>;
        password: z.ZodDefault<z.ZodString>;
        domain: z.ZodDefault<z.ZodString>;
        workstation: z.ZodDefault<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        type: "ntlm";
        username: string;
        password: string;
        domain: string;
        workstation: string;
    }, {
        type: "ntlm";
        username?: string | undefined;
        password?: string | undefined;
        domain?: string | undefined;
        workstation?: string | undefined;
    }>, z.ZodObject<{
        type: z.ZodLiteral<"hawk">;
        authId: z.ZodDefault<z.ZodString>;
        authKey: z.ZodDefault<z.ZodString>;
        algorithm: z.ZodDefault<z.ZodEnum<["sha256", "sha1"]>>;
    }, "strip", z.ZodTypeAny, {
        type: "hawk";
        authId: string;
        authKey: string;
        algorithm: "sha256" | "sha1";
    }, {
        type: "hawk";
        authId?: string | undefined;
        authKey?: string | undefined;
        algorithm?: "sha256" | "sha1" | undefined;
    }>]>>;
    body: z.ZodDefault<z.ZodDiscriminatedUnion<"mode", [z.ZodObject<{
        mode: z.ZodLiteral<"none">;
    }, "strip", z.ZodTypeAny, {
        mode: "none";
    }, {
        mode: "none";
    }>, z.ZodObject<{
        mode: z.ZodLiteral<"raw">;
        language: z.ZodDefault<z.ZodEnum<["json", "xml", "text", "html", "javascript"]>>;
        raw: z.ZodDefault<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        mode: "raw";
        raw: string;
        language: "text" | "json" | "xml" | "html" | "javascript";
    }, {
        mode: "raw";
        raw?: string | undefined;
        language?: "text" | "json" | "xml" | "html" | "javascript" | undefined;
    }>, z.ZodObject<{
        mode: z.ZodLiteral<"urlencoded">;
        entries: z.ZodDefault<z.ZodArray<z.ZodObject<{
            id: z.ZodString;
            key: z.ZodString;
            value: z.ZodString;
            enabled: z.ZodDefault<z.ZodBoolean>;
            description: z.ZodOptional<z.ZodString>;
        }, "strip", z.ZodTypeAny, {
            value: string;
            id: string;
            key: string;
            enabled: boolean;
            description?: string | undefined;
        }, {
            value: string;
            id: string;
            key: string;
            enabled?: boolean | undefined;
            description?: string | undefined;
        }>, "many">>;
    }, "strip", z.ZodTypeAny, {
        entries: {
            value: string;
            id: string;
            key: string;
            enabled: boolean;
            description?: string | undefined;
        }[];
        mode: "urlencoded";
    }, {
        mode: "urlencoded";
        entries?: {
            value: string;
            id: string;
            key: string;
            enabled?: boolean | undefined;
            description?: string | undefined;
        }[] | undefined;
    }>, z.ZodObject<{
        mode: z.ZodLiteral<"multipart">;
        entries: z.ZodDefault<z.ZodArray<z.ZodDiscriminatedUnion<"fieldType", [z.ZodObject<{
            id: z.ZodString;
            fieldType: z.ZodLiteral<"text">;
            key: z.ZodString;
            value: z.ZodString;
            enabled: z.ZodDefault<z.ZodBoolean>;
            contentType: z.ZodOptional<z.ZodString>;
            description: z.ZodOptional<z.ZodString>;
        }, "strip", z.ZodTypeAny, {
            value: string;
            id: string;
            key: string;
            enabled: boolean;
            fieldType: "text";
            description?: string | undefined;
            contentType?: string | undefined;
        }, {
            value: string;
            id: string;
            key: string;
            fieldType: "text";
            enabled?: boolean | undefined;
            description?: string | undefined;
            contentType?: string | undefined;
        }>, z.ZodObject<{
            id: z.ZodString;
            fieldType: z.ZodLiteral<"file">;
            key: z.ZodString;
            fileName: z.ZodString;
            filePath: z.ZodOptional<z.ZodString>;
            contentBase64: z.ZodOptional<z.ZodString>;
            mimeType: z.ZodOptional<z.ZodString>;
            enabled: z.ZodDefault<z.ZodBoolean>;
            description: z.ZodOptional<z.ZodString>;
        }, "strip", z.ZodTypeAny, {
            id: string;
            key: string;
            enabled: boolean;
            fieldType: "file";
            fileName: string;
            description?: string | undefined;
            filePath?: string | undefined;
            contentBase64?: string | undefined;
            mimeType?: string | undefined;
        }, {
            id: string;
            key: string;
            fieldType: "file";
            fileName: string;
            enabled?: boolean | undefined;
            description?: string | undefined;
            filePath?: string | undefined;
            contentBase64?: string | undefined;
            mimeType?: string | undefined;
        }>]>, "many">>;
    }, "strip", z.ZodTypeAny, {
        entries: ({
            value: string;
            id: string;
            key: string;
            enabled: boolean;
            fieldType: "text";
            description?: string | undefined;
            contentType?: string | undefined;
        } | {
            id: string;
            key: string;
            enabled: boolean;
            fieldType: "file";
            fileName: string;
            description?: string | undefined;
            filePath?: string | undefined;
            contentBase64?: string | undefined;
            mimeType?: string | undefined;
        })[];
        mode: "multipart";
    }, {
        mode: "multipart";
        entries?: ({
            value: string;
            id: string;
            key: string;
            fieldType: "text";
            enabled?: boolean | undefined;
            description?: string | undefined;
            contentType?: string | undefined;
        } | {
            id: string;
            key: string;
            fieldType: "file";
            fileName: string;
            enabled?: boolean | undefined;
            description?: string | undefined;
            filePath?: string | undefined;
            contentBase64?: string | undefined;
            mimeType?: string | undefined;
        })[] | undefined;
    }>, z.ZodObject<{
        mode: z.ZodLiteral<"binary">;
        fileName: z.ZodDefault<z.ZodString>;
        filePath: z.ZodOptional<z.ZodString>;
        contentBase64: z.ZodOptional<z.ZodString>;
        mimeType: z.ZodDefault<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        fileName: string;
        mimeType: string;
        mode: "binary";
        filePath?: string | undefined;
        contentBase64?: string | undefined;
    }, {
        mode: "binary";
        fileName?: string | undefined;
        filePath?: string | undefined;
        contentBase64?: string | undefined;
        mimeType?: string | undefined;
    }>, z.ZodObject<{
        mode: z.ZodLiteral<"graphql">;
        query: z.ZodDefault<z.ZodString>;
        variables: z.ZodDefault<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        mode: "graphql";
        query: string;
        variables: string;
    }, {
        mode: "graphql";
        query?: string | undefined;
        variables?: string | undefined;
    }>]>>;
    scripts: z.ZodDefault<z.ZodObject<{
        preRequest: z.ZodDefault<z.ZodObject<{
            code: z.ZodDefault<z.ZodString>;
            approved: z.ZodDefault<z.ZodBoolean>;
            importedFrom: z.ZodOptional<z.ZodString>;
        }, "strip", z.ZodTypeAny, {
            code: string;
            approved: boolean;
            importedFrom?: string | undefined;
        }, {
            code?: string | undefined;
            approved?: boolean | undefined;
            importedFrom?: string | undefined;
        }>>;
        postResponse: z.ZodDefault<z.ZodObject<{
            code: z.ZodDefault<z.ZodString>;
            approved: z.ZodDefault<z.ZodBoolean>;
            importedFrom: z.ZodOptional<z.ZodString>;
        }, "strip", z.ZodTypeAny, {
            code: string;
            approved: boolean;
            importedFrom?: string | undefined;
        }, {
            code?: string | undefined;
            approved?: boolean | undefined;
            importedFrom?: string | undefined;
        }>>;
    }, "strip", z.ZodTypeAny, {
        preRequest: {
            code: string;
            approved: boolean;
            importedFrom?: string | undefined;
        };
        postResponse: {
            code: string;
            approved: boolean;
            importedFrom?: string | undefined;
        };
    }, {
        preRequest?: {
            code?: string | undefined;
            approved?: boolean | undefined;
            importedFrom?: string | undefined;
        } | undefined;
        postResponse?: {
            code?: string | undefined;
            approved?: boolean | undefined;
            importedFrom?: string | undefined;
        } | undefined;
    }>>;
    settings: z.ZodDefault<z.ZodObject<{
        timeoutMs: z.ZodDefault<z.ZodNumber>;
        followRedirects: z.ZodDefault<z.ZodBoolean>;
        maxRedirects: z.ZodDefault<z.ZodNumber>;
        verifyTls: z.ZodDefault<z.ZodBoolean>;
        decompress: z.ZodDefault<z.ZodBoolean>;
        maxResponseBytes: z.ZodDefault<z.ZodNumber>;
        preserveHeaderOrder: z.ZodDefault<z.ZodBoolean>;
        engine: z.ZodDefault<z.ZodEnum<["auto", "undici", "node-http"]>>;
        sendCookies: z.ZodDefault<z.ZodBoolean>;
        storeCookies: z.ZodDefault<z.ZodBoolean>;
        forwardAuthOnCrossOriginRedirect: z.ZodDefault<z.ZodBoolean>;
        retryCount: z.ZodOptional<z.ZodNumber>;
        retryDelayMs: z.ZodOptional<z.ZodNumber>;
    }, "strip", z.ZodTypeAny, {
        timeoutMs: number;
        followRedirects: boolean;
        maxRedirects: number;
        verifyTls: boolean;
        decompress: boolean;
        maxResponseBytes: number;
        preserveHeaderOrder: boolean;
        engine: "auto" | "undici" | "node-http";
        sendCookies: boolean;
        storeCookies: boolean;
        forwardAuthOnCrossOriginRedirect: boolean;
        retryCount?: number | undefined;
        retryDelayMs?: number | undefined;
    }, {
        timeoutMs?: number | undefined;
        followRedirects?: boolean | undefined;
        maxRedirects?: number | undefined;
        verifyTls?: boolean | undefined;
        decompress?: boolean | undefined;
        maxResponseBytes?: number | undefined;
        preserveHeaderOrder?: boolean | undefined;
        engine?: "auto" | "undici" | "node-http" | undefined;
        sendCookies?: boolean | undefined;
        storeCookies?: boolean | undefined;
        forwardAuthOnCrossOriginRedirect?: boolean | undefined;
        retryCount?: number | undefined;
        retryDelayMs?: number | undefined;
    }>>;
    documentation: z.ZodDefault<z.ZodString>;
    sortOrder: z.ZodDefault<z.ZodNumber>;
    version: z.ZodDefault<z.ZodNumber>;
    createdAt: z.ZodOptional<z.ZodString>;
    updatedAt: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    id: string;
    workspaceId: string;
    collectionId: string;
    folderId: string | null;
    name: string;
    protocol: "http" | "graphql" | "websocket" | "sse" | "grpc";
    method: string;
    urlTemplate: string;
    queryParams: {
        value: string;
        id: string;
        key: string;
        enabled: boolean;
        description?: string | undefined;
    }[];
    headers: {
        value: string;
        id: string;
        key: string;
        enabled: boolean;
        description?: string | undefined;
    }[];
    auth: {
        type: "inherit";
    } | {
        type: "none";
    } | {
        type: "basic";
        username: string;
        password: string;
    } | {
        type: "bearer";
        token: string;
        prefix: string;
    } | {
        value: string;
        type: "apikey";
        key: string;
        in: "query" | "header";
    } | {
        type: "oauth2";
        grantType: "authorization_code_pkce" | "client_credentials";
        accessToken: string;
        tokenUrl: string;
        authorizationUrl: string;
        clientId: string;
        scope: string;
        headerPrefix: string;
        clientSecretRef?: string | undefined;
    } | {
        type: "awsv4";
        accessKeyId: string;
        secretAccessKey: string;
        sessionToken: string;
        region: string;
        service: string;
    } | {
        type: "oauth1";
        token: string;
        consumerKey: string;
        consumerSecret: string;
        tokenSecret: string;
    } | {
        type: "digest";
        username: string;
        password: string;
        challengeHeader: string;
    } | {
        type: "ntlm";
        username: string;
        password: string;
        domain: string;
        workstation: string;
    } | {
        type: "hawk";
        authId: string;
        authKey: string;
        algorithm: "sha256" | "sha1";
    };
    body: {
        mode: "none";
    } | {
        mode: "raw";
        raw: string;
        language: "text" | "json" | "xml" | "html" | "javascript";
    } | {
        entries: {
            value: string;
            id: string;
            key: string;
            enabled: boolean;
            description?: string | undefined;
        }[];
        mode: "urlencoded";
    } | {
        entries: ({
            value: string;
            id: string;
            key: string;
            enabled: boolean;
            fieldType: "text";
            description?: string | undefined;
            contentType?: string | undefined;
        } | {
            id: string;
            key: string;
            enabled: boolean;
            fieldType: "file";
            fileName: string;
            description?: string | undefined;
            filePath?: string | undefined;
            contentBase64?: string | undefined;
            mimeType?: string | undefined;
        })[];
        mode: "multipart";
    } | {
        fileName: string;
        mimeType: string;
        mode: "binary";
        filePath?: string | undefined;
        contentBase64?: string | undefined;
    } | {
        mode: "graphql";
        query: string;
        variables: string;
    };
    scripts: {
        preRequest: {
            code: string;
            approved: boolean;
            importedFrom?: string | undefined;
        };
        postResponse: {
            code: string;
            approved: boolean;
            importedFrom?: string | undefined;
        };
    };
    settings: {
        timeoutMs: number;
        followRedirects: boolean;
        maxRedirects: number;
        verifyTls: boolean;
        decompress: boolean;
        maxResponseBytes: number;
        preserveHeaderOrder: boolean;
        engine: "auto" | "undici" | "node-http";
        sendCookies: boolean;
        storeCookies: boolean;
        forwardAuthOnCrossOriginRedirect: boolean;
        retryCount?: number | undefined;
        retryDelayMs?: number | undefined;
    };
    documentation: string;
    sortOrder: number;
    version: number;
    createdAt?: string | undefined;
    updatedAt?: string | undefined;
}, {
    id: string;
    workspaceId: string;
    collectionId: string;
    name: string;
    folderId?: string | null | undefined;
    protocol?: "http" | "graphql" | "websocket" | "sse" | "grpc" | undefined;
    method?: string | undefined;
    urlTemplate?: string | undefined;
    queryParams?: {
        value: string;
        id: string;
        key: string;
        enabled?: boolean | undefined;
        description?: string | undefined;
    }[] | undefined;
    headers?: {
        value: string;
        id: string;
        key: string;
        enabled?: boolean | undefined;
        description?: string | undefined;
    }[] | undefined;
    auth?: {
        type: "inherit";
    } | {
        type: "none";
    } | {
        type: "basic";
        username?: string | undefined;
        password?: string | undefined;
    } | {
        type: "bearer";
        token?: string | undefined;
        prefix?: string | undefined;
    } | {
        type: "apikey";
        value?: string | undefined;
        key?: string | undefined;
        in?: "query" | "header" | undefined;
    } | {
        type: "oauth2";
        grantType?: "authorization_code_pkce" | "client_credentials" | undefined;
        accessToken?: string | undefined;
        tokenUrl?: string | undefined;
        authorizationUrl?: string | undefined;
        clientId?: string | undefined;
        clientSecretRef?: string | undefined;
        scope?: string | undefined;
        headerPrefix?: string | undefined;
    } | {
        type: "awsv4";
        accessKeyId?: string | undefined;
        secretAccessKey?: string | undefined;
        sessionToken?: string | undefined;
        region?: string | undefined;
        service?: string | undefined;
    } | {
        type: "oauth1";
        token?: string | undefined;
        consumerKey?: string | undefined;
        consumerSecret?: string | undefined;
        tokenSecret?: string | undefined;
    } | {
        type: "digest";
        username?: string | undefined;
        password?: string | undefined;
        challengeHeader?: string | undefined;
    } | {
        type: "ntlm";
        username?: string | undefined;
        password?: string | undefined;
        domain?: string | undefined;
        workstation?: string | undefined;
    } | {
        type: "hawk";
        authId?: string | undefined;
        authKey?: string | undefined;
        algorithm?: "sha256" | "sha1" | undefined;
    } | undefined;
    body?: {
        mode: "none";
    } | {
        mode: "raw";
        raw?: string | undefined;
        language?: "text" | "json" | "xml" | "html" | "javascript" | undefined;
    } | {
        mode: "urlencoded";
        entries?: {
            value: string;
            id: string;
            key: string;
            enabled?: boolean | undefined;
            description?: string | undefined;
        }[] | undefined;
    } | {
        mode: "multipart";
        entries?: ({
            value: string;
            id: string;
            key: string;
            fieldType: "text";
            enabled?: boolean | undefined;
            description?: string | undefined;
            contentType?: string | undefined;
        } | {
            id: string;
            key: string;
            fieldType: "file";
            fileName: string;
            enabled?: boolean | undefined;
            description?: string | undefined;
            filePath?: string | undefined;
            contentBase64?: string | undefined;
            mimeType?: string | undefined;
        })[] | undefined;
    } | {
        mode: "binary";
        fileName?: string | undefined;
        filePath?: string | undefined;
        contentBase64?: string | undefined;
        mimeType?: string | undefined;
    } | {
        mode: "graphql";
        query?: string | undefined;
        variables?: string | undefined;
    } | undefined;
    scripts?: {
        preRequest?: {
            code?: string | undefined;
            approved?: boolean | undefined;
            importedFrom?: string | undefined;
        } | undefined;
        postResponse?: {
            code?: string | undefined;
            approved?: boolean | undefined;
            importedFrom?: string | undefined;
        } | undefined;
    } | undefined;
    settings?: {
        timeoutMs?: number | undefined;
        followRedirects?: boolean | undefined;
        maxRedirects?: number | undefined;
        verifyTls?: boolean | undefined;
        decompress?: boolean | undefined;
        maxResponseBytes?: number | undefined;
        preserveHeaderOrder?: boolean | undefined;
        engine?: "auto" | "undici" | "node-http" | undefined;
        sendCookies?: boolean | undefined;
        storeCookies?: boolean | undefined;
        forwardAuthOnCrossOriginRedirect?: boolean | undefined;
        retryCount?: number | undefined;
        retryDelayMs?: number | undefined;
    } | undefined;
    documentation?: string | undefined;
    sortOrder?: number | undefined;
    version?: number | undefined;
    createdAt?: string | undefined;
    updatedAt?: string | undefined;
}>;
export type RequestDefinition = z.infer<typeof RequestDefinitionSchema>;
export declare const FolderSchema: z.ZodObject<{
    id: z.ZodString;
    workspaceId: z.ZodString;
    collectionId: z.ZodString;
    parentFolderId: z.ZodDefault<z.ZodNullable<z.ZodString>>;
    name: z.ZodString;
    description: z.ZodDefault<z.ZodString>;
    auth: z.ZodDefault<z.ZodDiscriminatedUnion<"type", [z.ZodObject<{
        type: z.ZodLiteral<"inherit">;
    }, "strip", z.ZodTypeAny, {
        type: "inherit";
    }, {
        type: "inherit";
    }>, z.ZodObject<{
        type: z.ZodLiteral<"none">;
    }, "strip", z.ZodTypeAny, {
        type: "none";
    }, {
        type: "none";
    }>, z.ZodObject<{
        type: z.ZodLiteral<"basic">;
        username: z.ZodDefault<z.ZodString>;
        password: z.ZodDefault<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        type: "basic";
        username: string;
        password: string;
    }, {
        type: "basic";
        username?: string | undefined;
        password?: string | undefined;
    }>, z.ZodObject<{
        type: z.ZodLiteral<"bearer">;
        token: z.ZodDefault<z.ZodString>;
        prefix: z.ZodDefault<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        type: "bearer";
        token: string;
        prefix: string;
    }, {
        type: "bearer";
        token?: string | undefined;
        prefix?: string | undefined;
    }>, z.ZodObject<{
        type: z.ZodLiteral<"apikey">;
        key: z.ZodDefault<z.ZodString>;
        value: z.ZodDefault<z.ZodString>;
        in: z.ZodDefault<z.ZodEnum<["header", "query"]>>;
    }, "strip", z.ZodTypeAny, {
        value: string;
        type: "apikey";
        key: string;
        in: "query" | "header";
    }, {
        type: "apikey";
        value?: string | undefined;
        key?: string | undefined;
        in?: "query" | "header" | undefined;
    }>, z.ZodObject<{
        type: z.ZodLiteral<"oauth2">;
        grantType: z.ZodDefault<z.ZodEnum<["authorization_code_pkce", "client_credentials"]>>;
        accessToken: z.ZodDefault<z.ZodString>;
        tokenUrl: z.ZodDefault<z.ZodString>;
        authorizationUrl: z.ZodDefault<z.ZodString>;
        clientId: z.ZodDefault<z.ZodString>;
        clientSecretRef: z.ZodOptional<z.ZodString>;
        scope: z.ZodDefault<z.ZodString>;
        headerPrefix: z.ZodDefault<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        type: "oauth2";
        grantType: "authorization_code_pkce" | "client_credentials";
        accessToken: string;
        tokenUrl: string;
        authorizationUrl: string;
        clientId: string;
        scope: string;
        headerPrefix: string;
        clientSecretRef?: string | undefined;
    }, {
        type: "oauth2";
        grantType?: "authorization_code_pkce" | "client_credentials" | undefined;
        accessToken?: string | undefined;
        tokenUrl?: string | undefined;
        authorizationUrl?: string | undefined;
        clientId?: string | undefined;
        clientSecretRef?: string | undefined;
        scope?: string | undefined;
        headerPrefix?: string | undefined;
    }>, z.ZodObject<{
        type: z.ZodLiteral<"awsv4">;
        accessKeyId: z.ZodDefault<z.ZodString>;
        secretAccessKey: z.ZodDefault<z.ZodString>;
        sessionToken: z.ZodDefault<z.ZodString>;
        region: z.ZodDefault<z.ZodString>;
        service: z.ZodDefault<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        type: "awsv4";
        accessKeyId: string;
        secretAccessKey: string;
        sessionToken: string;
        region: string;
        service: string;
    }, {
        type: "awsv4";
        accessKeyId?: string | undefined;
        secretAccessKey?: string | undefined;
        sessionToken?: string | undefined;
        region?: string | undefined;
        service?: string | undefined;
    }>, z.ZodObject<{
        type: z.ZodLiteral<"oauth1">;
        consumerKey: z.ZodDefault<z.ZodString>;
        consumerSecret: z.ZodDefault<z.ZodString>;
        token: z.ZodDefault<z.ZodString>;
        tokenSecret: z.ZodDefault<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        type: "oauth1";
        token: string;
        consumerKey: string;
        consumerSecret: string;
        tokenSecret: string;
    }, {
        type: "oauth1";
        token?: string | undefined;
        consumerKey?: string | undefined;
        consumerSecret?: string | undefined;
        tokenSecret?: string | undefined;
    }>, z.ZodObject<{
        type: z.ZodLiteral<"digest">;
        username: z.ZodDefault<z.ZodString>;
        password: z.ZodDefault<z.ZodString>;
        challengeHeader: z.ZodDefault<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        type: "digest";
        username: string;
        password: string;
        challengeHeader: string;
    }, {
        type: "digest";
        username?: string | undefined;
        password?: string | undefined;
        challengeHeader?: string | undefined;
    }>, z.ZodObject<{
        type: z.ZodLiteral<"ntlm">;
        username: z.ZodDefault<z.ZodString>;
        password: z.ZodDefault<z.ZodString>;
        domain: z.ZodDefault<z.ZodString>;
        workstation: z.ZodDefault<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        type: "ntlm";
        username: string;
        password: string;
        domain: string;
        workstation: string;
    }, {
        type: "ntlm";
        username?: string | undefined;
        password?: string | undefined;
        domain?: string | undefined;
        workstation?: string | undefined;
    }>, z.ZodObject<{
        type: z.ZodLiteral<"hawk">;
        authId: z.ZodDefault<z.ZodString>;
        authKey: z.ZodDefault<z.ZodString>;
        algorithm: z.ZodDefault<z.ZodEnum<["sha256", "sha1"]>>;
    }, "strip", z.ZodTypeAny, {
        type: "hawk";
        authId: string;
        authKey: string;
        algorithm: "sha256" | "sha1";
    }, {
        type: "hawk";
        authId?: string | undefined;
        authKey?: string | undefined;
        algorithm?: "sha256" | "sha1" | undefined;
    }>]>>;
    scripts: z.ZodDefault<z.ZodObject<{
        preRequest: z.ZodDefault<z.ZodObject<{
            code: z.ZodDefault<z.ZodString>;
            approved: z.ZodDefault<z.ZodBoolean>;
            importedFrom: z.ZodOptional<z.ZodString>;
        }, "strip", z.ZodTypeAny, {
            code: string;
            approved: boolean;
            importedFrom?: string | undefined;
        }, {
            code?: string | undefined;
            approved?: boolean | undefined;
            importedFrom?: string | undefined;
        }>>;
        postResponse: z.ZodDefault<z.ZodObject<{
            code: z.ZodDefault<z.ZodString>;
            approved: z.ZodDefault<z.ZodBoolean>;
            importedFrom: z.ZodOptional<z.ZodString>;
        }, "strip", z.ZodTypeAny, {
            code: string;
            approved: boolean;
            importedFrom?: string | undefined;
        }, {
            code?: string | undefined;
            approved?: boolean | undefined;
            importedFrom?: string | undefined;
        }>>;
    }, "strip", z.ZodTypeAny, {
        preRequest: {
            code: string;
            approved: boolean;
            importedFrom?: string | undefined;
        };
        postResponse: {
            code: string;
            approved: boolean;
            importedFrom?: string | undefined;
        };
    }, {
        preRequest?: {
            code?: string | undefined;
            approved?: boolean | undefined;
            importedFrom?: string | undefined;
        } | undefined;
        postResponse?: {
            code?: string | undefined;
            approved?: boolean | undefined;
            importedFrom?: string | undefined;
        } | undefined;
    }>>;
    sortOrder: z.ZodDefault<z.ZodNumber>;
    version: z.ZodDefault<z.ZodNumber>;
    createdAt: z.ZodOptional<z.ZodString>;
    updatedAt: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    id: string;
    description: string;
    workspaceId: string;
    collectionId: string;
    name: string;
    auth: {
        type: "inherit";
    } | {
        type: "none";
    } | {
        type: "basic";
        username: string;
        password: string;
    } | {
        type: "bearer";
        token: string;
        prefix: string;
    } | {
        value: string;
        type: "apikey";
        key: string;
        in: "query" | "header";
    } | {
        type: "oauth2";
        grantType: "authorization_code_pkce" | "client_credentials";
        accessToken: string;
        tokenUrl: string;
        authorizationUrl: string;
        clientId: string;
        scope: string;
        headerPrefix: string;
        clientSecretRef?: string | undefined;
    } | {
        type: "awsv4";
        accessKeyId: string;
        secretAccessKey: string;
        sessionToken: string;
        region: string;
        service: string;
    } | {
        type: "oauth1";
        token: string;
        consumerKey: string;
        consumerSecret: string;
        tokenSecret: string;
    } | {
        type: "digest";
        username: string;
        password: string;
        challengeHeader: string;
    } | {
        type: "ntlm";
        username: string;
        password: string;
        domain: string;
        workstation: string;
    } | {
        type: "hawk";
        authId: string;
        authKey: string;
        algorithm: "sha256" | "sha1";
    };
    scripts: {
        preRequest: {
            code: string;
            approved: boolean;
            importedFrom?: string | undefined;
        };
        postResponse: {
            code: string;
            approved: boolean;
            importedFrom?: string | undefined;
        };
    };
    sortOrder: number;
    version: number;
    parentFolderId: string | null;
    createdAt?: string | undefined;
    updatedAt?: string | undefined;
}, {
    id: string;
    workspaceId: string;
    collectionId: string;
    name: string;
    description?: string | undefined;
    auth?: {
        type: "inherit";
    } | {
        type: "none";
    } | {
        type: "basic";
        username?: string | undefined;
        password?: string | undefined;
    } | {
        type: "bearer";
        token?: string | undefined;
        prefix?: string | undefined;
    } | {
        type: "apikey";
        value?: string | undefined;
        key?: string | undefined;
        in?: "query" | "header" | undefined;
    } | {
        type: "oauth2";
        grantType?: "authorization_code_pkce" | "client_credentials" | undefined;
        accessToken?: string | undefined;
        tokenUrl?: string | undefined;
        authorizationUrl?: string | undefined;
        clientId?: string | undefined;
        clientSecretRef?: string | undefined;
        scope?: string | undefined;
        headerPrefix?: string | undefined;
    } | {
        type: "awsv4";
        accessKeyId?: string | undefined;
        secretAccessKey?: string | undefined;
        sessionToken?: string | undefined;
        region?: string | undefined;
        service?: string | undefined;
    } | {
        type: "oauth1";
        token?: string | undefined;
        consumerKey?: string | undefined;
        consumerSecret?: string | undefined;
        tokenSecret?: string | undefined;
    } | {
        type: "digest";
        username?: string | undefined;
        password?: string | undefined;
        challengeHeader?: string | undefined;
    } | {
        type: "ntlm";
        username?: string | undefined;
        password?: string | undefined;
        domain?: string | undefined;
        workstation?: string | undefined;
    } | {
        type: "hawk";
        authId?: string | undefined;
        authKey?: string | undefined;
        algorithm?: "sha256" | "sha1" | undefined;
    } | undefined;
    scripts?: {
        preRequest?: {
            code?: string | undefined;
            approved?: boolean | undefined;
            importedFrom?: string | undefined;
        } | undefined;
        postResponse?: {
            code?: string | undefined;
            approved?: boolean | undefined;
            importedFrom?: string | undefined;
        } | undefined;
    } | undefined;
    sortOrder?: number | undefined;
    version?: number | undefined;
    createdAt?: string | undefined;
    updatedAt?: string | undefined;
    parentFolderId?: string | null | undefined;
}>;
export type Folder = z.infer<typeof FolderSchema>;
export declare const CollectionSchema: z.ZodObject<{
    id: z.ZodString;
    workspaceId: z.ZodString;
    name: z.ZodString;
    description: z.ZodDefault<z.ZodString>;
    auth: z.ZodDefault<z.ZodDiscriminatedUnion<"type", [z.ZodObject<{
        type: z.ZodLiteral<"inherit">;
    }, "strip", z.ZodTypeAny, {
        type: "inherit";
    }, {
        type: "inherit";
    }>, z.ZodObject<{
        type: z.ZodLiteral<"none">;
    }, "strip", z.ZodTypeAny, {
        type: "none";
    }, {
        type: "none";
    }>, z.ZodObject<{
        type: z.ZodLiteral<"basic">;
        username: z.ZodDefault<z.ZodString>;
        password: z.ZodDefault<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        type: "basic";
        username: string;
        password: string;
    }, {
        type: "basic";
        username?: string | undefined;
        password?: string | undefined;
    }>, z.ZodObject<{
        type: z.ZodLiteral<"bearer">;
        token: z.ZodDefault<z.ZodString>;
        prefix: z.ZodDefault<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        type: "bearer";
        token: string;
        prefix: string;
    }, {
        type: "bearer";
        token?: string | undefined;
        prefix?: string | undefined;
    }>, z.ZodObject<{
        type: z.ZodLiteral<"apikey">;
        key: z.ZodDefault<z.ZodString>;
        value: z.ZodDefault<z.ZodString>;
        in: z.ZodDefault<z.ZodEnum<["header", "query"]>>;
    }, "strip", z.ZodTypeAny, {
        value: string;
        type: "apikey";
        key: string;
        in: "query" | "header";
    }, {
        type: "apikey";
        value?: string | undefined;
        key?: string | undefined;
        in?: "query" | "header" | undefined;
    }>, z.ZodObject<{
        type: z.ZodLiteral<"oauth2">;
        grantType: z.ZodDefault<z.ZodEnum<["authorization_code_pkce", "client_credentials"]>>;
        accessToken: z.ZodDefault<z.ZodString>;
        tokenUrl: z.ZodDefault<z.ZodString>;
        authorizationUrl: z.ZodDefault<z.ZodString>;
        clientId: z.ZodDefault<z.ZodString>;
        clientSecretRef: z.ZodOptional<z.ZodString>;
        scope: z.ZodDefault<z.ZodString>;
        headerPrefix: z.ZodDefault<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        type: "oauth2";
        grantType: "authorization_code_pkce" | "client_credentials";
        accessToken: string;
        tokenUrl: string;
        authorizationUrl: string;
        clientId: string;
        scope: string;
        headerPrefix: string;
        clientSecretRef?: string | undefined;
    }, {
        type: "oauth2";
        grantType?: "authorization_code_pkce" | "client_credentials" | undefined;
        accessToken?: string | undefined;
        tokenUrl?: string | undefined;
        authorizationUrl?: string | undefined;
        clientId?: string | undefined;
        clientSecretRef?: string | undefined;
        scope?: string | undefined;
        headerPrefix?: string | undefined;
    }>, z.ZodObject<{
        type: z.ZodLiteral<"awsv4">;
        accessKeyId: z.ZodDefault<z.ZodString>;
        secretAccessKey: z.ZodDefault<z.ZodString>;
        sessionToken: z.ZodDefault<z.ZodString>;
        region: z.ZodDefault<z.ZodString>;
        service: z.ZodDefault<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        type: "awsv4";
        accessKeyId: string;
        secretAccessKey: string;
        sessionToken: string;
        region: string;
        service: string;
    }, {
        type: "awsv4";
        accessKeyId?: string | undefined;
        secretAccessKey?: string | undefined;
        sessionToken?: string | undefined;
        region?: string | undefined;
        service?: string | undefined;
    }>, z.ZodObject<{
        type: z.ZodLiteral<"oauth1">;
        consumerKey: z.ZodDefault<z.ZodString>;
        consumerSecret: z.ZodDefault<z.ZodString>;
        token: z.ZodDefault<z.ZodString>;
        tokenSecret: z.ZodDefault<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        type: "oauth1";
        token: string;
        consumerKey: string;
        consumerSecret: string;
        tokenSecret: string;
    }, {
        type: "oauth1";
        token?: string | undefined;
        consumerKey?: string | undefined;
        consumerSecret?: string | undefined;
        tokenSecret?: string | undefined;
    }>, z.ZodObject<{
        type: z.ZodLiteral<"digest">;
        username: z.ZodDefault<z.ZodString>;
        password: z.ZodDefault<z.ZodString>;
        challengeHeader: z.ZodDefault<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        type: "digest";
        username: string;
        password: string;
        challengeHeader: string;
    }, {
        type: "digest";
        username?: string | undefined;
        password?: string | undefined;
        challengeHeader?: string | undefined;
    }>, z.ZodObject<{
        type: z.ZodLiteral<"ntlm">;
        username: z.ZodDefault<z.ZodString>;
        password: z.ZodDefault<z.ZodString>;
        domain: z.ZodDefault<z.ZodString>;
        workstation: z.ZodDefault<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        type: "ntlm";
        username: string;
        password: string;
        domain: string;
        workstation: string;
    }, {
        type: "ntlm";
        username?: string | undefined;
        password?: string | undefined;
        domain?: string | undefined;
        workstation?: string | undefined;
    }>, z.ZodObject<{
        type: z.ZodLiteral<"hawk">;
        authId: z.ZodDefault<z.ZodString>;
        authKey: z.ZodDefault<z.ZodString>;
        algorithm: z.ZodDefault<z.ZodEnum<["sha256", "sha1"]>>;
    }, "strip", z.ZodTypeAny, {
        type: "hawk";
        authId: string;
        authKey: string;
        algorithm: "sha256" | "sha1";
    }, {
        type: "hawk";
        authId?: string | undefined;
        authKey?: string | undefined;
        algorithm?: "sha256" | "sha1" | undefined;
    }>]>>;
    scripts: z.ZodDefault<z.ZodObject<{
        preRequest: z.ZodDefault<z.ZodObject<{
            code: z.ZodDefault<z.ZodString>;
            approved: z.ZodDefault<z.ZodBoolean>;
            importedFrom: z.ZodOptional<z.ZodString>;
        }, "strip", z.ZodTypeAny, {
            code: string;
            approved: boolean;
            importedFrom?: string | undefined;
        }, {
            code?: string | undefined;
            approved?: boolean | undefined;
            importedFrom?: string | undefined;
        }>>;
        postResponse: z.ZodDefault<z.ZodObject<{
            code: z.ZodDefault<z.ZodString>;
            approved: z.ZodDefault<z.ZodBoolean>;
            importedFrom: z.ZodOptional<z.ZodString>;
        }, "strip", z.ZodTypeAny, {
            code: string;
            approved: boolean;
            importedFrom?: string | undefined;
        }, {
            code?: string | undefined;
            approved?: boolean | undefined;
            importedFrom?: string | undefined;
        }>>;
    }, "strip", z.ZodTypeAny, {
        preRequest: {
            code: string;
            approved: boolean;
            importedFrom?: string | undefined;
        };
        postResponse: {
            code: string;
            approved: boolean;
            importedFrom?: string | undefined;
        };
    }, {
        preRequest?: {
            code?: string | undefined;
            approved?: boolean | undefined;
            importedFrom?: string | undefined;
        } | undefined;
        postResponse?: {
            code?: string | undefined;
            approved?: boolean | undefined;
            importedFrom?: string | undefined;
        } | undefined;
    }>>;
    variables: z.ZodDefault<z.ZodArray<z.ZodObject<{
        id: z.ZodString;
        key: z.ZodString;
        value: z.ZodString;
        enabled: z.ZodDefault<z.ZodBoolean>;
        isSecret: z.ZodDefault<z.ZodBoolean>;
        secretRef: z.ZodOptional<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        value: string;
        id: string;
        key: string;
        enabled: boolean;
        isSecret: boolean;
        secretRef?: string | undefined;
    }, {
        value: string;
        id: string;
        key: string;
        enabled?: boolean | undefined;
        isSecret?: boolean | undefined;
        secretRef?: string | undefined;
    }>, "many">>;
    sortOrder: z.ZodDefault<z.ZodNumber>;
    version: z.ZodDefault<z.ZodNumber>;
    createdAt: z.ZodOptional<z.ZodString>;
    updatedAt: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    id: string;
    description: string;
    variables: {
        value: string;
        id: string;
        key: string;
        enabled: boolean;
        isSecret: boolean;
        secretRef?: string | undefined;
    }[];
    workspaceId: string;
    name: string;
    auth: {
        type: "inherit";
    } | {
        type: "none";
    } | {
        type: "basic";
        username: string;
        password: string;
    } | {
        type: "bearer";
        token: string;
        prefix: string;
    } | {
        value: string;
        type: "apikey";
        key: string;
        in: "query" | "header";
    } | {
        type: "oauth2";
        grantType: "authorization_code_pkce" | "client_credentials";
        accessToken: string;
        tokenUrl: string;
        authorizationUrl: string;
        clientId: string;
        scope: string;
        headerPrefix: string;
        clientSecretRef?: string | undefined;
    } | {
        type: "awsv4";
        accessKeyId: string;
        secretAccessKey: string;
        sessionToken: string;
        region: string;
        service: string;
    } | {
        type: "oauth1";
        token: string;
        consumerKey: string;
        consumerSecret: string;
        tokenSecret: string;
    } | {
        type: "digest";
        username: string;
        password: string;
        challengeHeader: string;
    } | {
        type: "ntlm";
        username: string;
        password: string;
        domain: string;
        workstation: string;
    } | {
        type: "hawk";
        authId: string;
        authKey: string;
        algorithm: "sha256" | "sha1";
    };
    scripts: {
        preRequest: {
            code: string;
            approved: boolean;
            importedFrom?: string | undefined;
        };
        postResponse: {
            code: string;
            approved: boolean;
            importedFrom?: string | undefined;
        };
    };
    sortOrder: number;
    version: number;
    createdAt?: string | undefined;
    updatedAt?: string | undefined;
}, {
    id: string;
    workspaceId: string;
    name: string;
    description?: string | undefined;
    variables?: {
        value: string;
        id: string;
        key: string;
        enabled?: boolean | undefined;
        isSecret?: boolean | undefined;
        secretRef?: string | undefined;
    }[] | undefined;
    auth?: {
        type: "inherit";
    } | {
        type: "none";
    } | {
        type: "basic";
        username?: string | undefined;
        password?: string | undefined;
    } | {
        type: "bearer";
        token?: string | undefined;
        prefix?: string | undefined;
    } | {
        type: "apikey";
        value?: string | undefined;
        key?: string | undefined;
        in?: "query" | "header" | undefined;
    } | {
        type: "oauth2";
        grantType?: "authorization_code_pkce" | "client_credentials" | undefined;
        accessToken?: string | undefined;
        tokenUrl?: string | undefined;
        authorizationUrl?: string | undefined;
        clientId?: string | undefined;
        clientSecretRef?: string | undefined;
        scope?: string | undefined;
        headerPrefix?: string | undefined;
    } | {
        type: "awsv4";
        accessKeyId?: string | undefined;
        secretAccessKey?: string | undefined;
        sessionToken?: string | undefined;
        region?: string | undefined;
        service?: string | undefined;
    } | {
        type: "oauth1";
        token?: string | undefined;
        consumerKey?: string | undefined;
        consumerSecret?: string | undefined;
        tokenSecret?: string | undefined;
    } | {
        type: "digest";
        username?: string | undefined;
        password?: string | undefined;
        challengeHeader?: string | undefined;
    } | {
        type: "ntlm";
        username?: string | undefined;
        password?: string | undefined;
        domain?: string | undefined;
        workstation?: string | undefined;
    } | {
        type: "hawk";
        authId?: string | undefined;
        authKey?: string | undefined;
        algorithm?: "sha256" | "sha1" | undefined;
    } | undefined;
    scripts?: {
        preRequest?: {
            code?: string | undefined;
            approved?: boolean | undefined;
            importedFrom?: string | undefined;
        } | undefined;
        postResponse?: {
            code?: string | undefined;
            approved?: boolean | undefined;
            importedFrom?: string | undefined;
        } | undefined;
    } | undefined;
    sortOrder?: number | undefined;
    version?: number | undefined;
    createdAt?: string | undefined;
    updatedAt?: string | undefined;
}>;
export type Collection = z.infer<typeof CollectionSchema>;
export declare const VariableScopeSchema: z.ZodEnum<["global", "collection", "environment", "iterationData", "localRuntime"]>;
export type VariableScope = z.infer<typeof VariableScopeSchema>;
export declare const VariableEntrySchema: z.ZodObject<{
    id: z.ZodString;
    key: z.ZodString;
    value: z.ZodDefault<z.ZodString>;
    enabled: z.ZodDefault<z.ZodBoolean>;
    isSecret: z.ZodDefault<z.ZodBoolean>;
    secretRef: z.ZodOptional<z.ZodString>;
    localOverride: z.ZodOptional<z.ZodString>;
    description: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    value: string;
    id: string;
    key: string;
    enabled: boolean;
    isSecret: boolean;
    description?: string | undefined;
    secretRef?: string | undefined;
    localOverride?: string | undefined;
}, {
    id: string;
    key: string;
    value?: string | undefined;
    enabled?: boolean | undefined;
    description?: string | undefined;
    isSecret?: boolean | undefined;
    secretRef?: string | undefined;
    localOverride?: string | undefined;
}>;
export type VariableEntry = z.infer<typeof VariableEntrySchema>;
export declare const EnvironmentSchema: z.ZodObject<{
    id: z.ZodString;
    workspaceId: z.ZodString;
    name: z.ZodString;
    variables: z.ZodDefault<z.ZodArray<z.ZodObject<{
        id: z.ZodString;
        key: z.ZodString;
        value: z.ZodDefault<z.ZodString>;
        enabled: z.ZodDefault<z.ZodBoolean>;
        isSecret: z.ZodDefault<z.ZodBoolean>;
        secretRef: z.ZodOptional<z.ZodString>;
        localOverride: z.ZodOptional<z.ZodString>;
        description: z.ZodOptional<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        value: string;
        id: string;
        key: string;
        enabled: boolean;
        isSecret: boolean;
        description?: string | undefined;
        secretRef?: string | undefined;
        localOverride?: string | undefined;
    }, {
        id: string;
        key: string;
        value?: string | undefined;
        enabled?: boolean | undefined;
        description?: string | undefined;
        isSecret?: boolean | undefined;
        secretRef?: string | undefined;
        localOverride?: string | undefined;
    }>, "many">>;
    isActive: z.ZodDefault<z.ZodBoolean>;
    version: z.ZodDefault<z.ZodNumber>;
    createdAt: z.ZodOptional<z.ZodString>;
    updatedAt: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    id: string;
    variables: {
        value: string;
        id: string;
        key: string;
        enabled: boolean;
        isSecret: boolean;
        description?: string | undefined;
        secretRef?: string | undefined;
        localOverride?: string | undefined;
    }[];
    workspaceId: string;
    name: string;
    version: number;
    isActive: boolean;
    createdAt?: string | undefined;
    updatedAt?: string | undefined;
}, {
    id: string;
    workspaceId: string;
    name: string;
    variables?: {
        id: string;
        key: string;
        value?: string | undefined;
        enabled?: boolean | undefined;
        description?: string | undefined;
        isSecret?: boolean | undefined;
        secretRef?: string | undefined;
        localOverride?: string | undefined;
    }[] | undefined;
    version?: number | undefined;
    createdAt?: string | undefined;
    updatedAt?: string | undefined;
    isActive?: boolean | undefined;
}>;
export type Environment = z.infer<typeof EnvironmentSchema>;
export declare const WorkspaceSchema: z.ZodObject<{
    id: z.ZodString;
    organisationId: z.ZodString;
    projectId: z.ZodString;
    name: z.ZodString;
    visibility: z.ZodDefault<z.ZodEnum<["private", "team", "organisation"]>>;
    defaultAuth: z.ZodDefault<z.ZodDiscriminatedUnion<"type", [z.ZodObject<{
        type: z.ZodLiteral<"inherit">;
    }, "strip", z.ZodTypeAny, {
        type: "inherit";
    }, {
        type: "inherit";
    }>, z.ZodObject<{
        type: z.ZodLiteral<"none">;
    }, "strip", z.ZodTypeAny, {
        type: "none";
    }, {
        type: "none";
    }>, z.ZodObject<{
        type: z.ZodLiteral<"basic">;
        username: z.ZodDefault<z.ZodString>;
        password: z.ZodDefault<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        type: "basic";
        username: string;
        password: string;
    }, {
        type: "basic";
        username?: string | undefined;
        password?: string | undefined;
    }>, z.ZodObject<{
        type: z.ZodLiteral<"bearer">;
        token: z.ZodDefault<z.ZodString>;
        prefix: z.ZodDefault<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        type: "bearer";
        token: string;
        prefix: string;
    }, {
        type: "bearer";
        token?: string | undefined;
        prefix?: string | undefined;
    }>, z.ZodObject<{
        type: z.ZodLiteral<"apikey">;
        key: z.ZodDefault<z.ZodString>;
        value: z.ZodDefault<z.ZodString>;
        in: z.ZodDefault<z.ZodEnum<["header", "query"]>>;
    }, "strip", z.ZodTypeAny, {
        value: string;
        type: "apikey";
        key: string;
        in: "query" | "header";
    }, {
        type: "apikey";
        value?: string | undefined;
        key?: string | undefined;
        in?: "query" | "header" | undefined;
    }>, z.ZodObject<{
        type: z.ZodLiteral<"oauth2">;
        grantType: z.ZodDefault<z.ZodEnum<["authorization_code_pkce", "client_credentials"]>>;
        accessToken: z.ZodDefault<z.ZodString>;
        tokenUrl: z.ZodDefault<z.ZodString>;
        authorizationUrl: z.ZodDefault<z.ZodString>;
        clientId: z.ZodDefault<z.ZodString>;
        clientSecretRef: z.ZodOptional<z.ZodString>;
        scope: z.ZodDefault<z.ZodString>;
        headerPrefix: z.ZodDefault<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        type: "oauth2";
        grantType: "authorization_code_pkce" | "client_credentials";
        accessToken: string;
        tokenUrl: string;
        authorizationUrl: string;
        clientId: string;
        scope: string;
        headerPrefix: string;
        clientSecretRef?: string | undefined;
    }, {
        type: "oauth2";
        grantType?: "authorization_code_pkce" | "client_credentials" | undefined;
        accessToken?: string | undefined;
        tokenUrl?: string | undefined;
        authorizationUrl?: string | undefined;
        clientId?: string | undefined;
        clientSecretRef?: string | undefined;
        scope?: string | undefined;
        headerPrefix?: string | undefined;
    }>, z.ZodObject<{
        type: z.ZodLiteral<"awsv4">;
        accessKeyId: z.ZodDefault<z.ZodString>;
        secretAccessKey: z.ZodDefault<z.ZodString>;
        sessionToken: z.ZodDefault<z.ZodString>;
        region: z.ZodDefault<z.ZodString>;
        service: z.ZodDefault<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        type: "awsv4";
        accessKeyId: string;
        secretAccessKey: string;
        sessionToken: string;
        region: string;
        service: string;
    }, {
        type: "awsv4";
        accessKeyId?: string | undefined;
        secretAccessKey?: string | undefined;
        sessionToken?: string | undefined;
        region?: string | undefined;
        service?: string | undefined;
    }>, z.ZodObject<{
        type: z.ZodLiteral<"oauth1">;
        consumerKey: z.ZodDefault<z.ZodString>;
        consumerSecret: z.ZodDefault<z.ZodString>;
        token: z.ZodDefault<z.ZodString>;
        tokenSecret: z.ZodDefault<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        type: "oauth1";
        token: string;
        consumerKey: string;
        consumerSecret: string;
        tokenSecret: string;
    }, {
        type: "oauth1";
        token?: string | undefined;
        consumerKey?: string | undefined;
        consumerSecret?: string | undefined;
        tokenSecret?: string | undefined;
    }>, z.ZodObject<{
        type: z.ZodLiteral<"digest">;
        username: z.ZodDefault<z.ZodString>;
        password: z.ZodDefault<z.ZodString>;
        challengeHeader: z.ZodDefault<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        type: "digest";
        username: string;
        password: string;
        challengeHeader: string;
    }, {
        type: "digest";
        username?: string | undefined;
        password?: string | undefined;
        challengeHeader?: string | undefined;
    }>, z.ZodObject<{
        type: z.ZodLiteral<"ntlm">;
        username: z.ZodDefault<z.ZodString>;
        password: z.ZodDefault<z.ZodString>;
        domain: z.ZodDefault<z.ZodString>;
        workstation: z.ZodDefault<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        type: "ntlm";
        username: string;
        password: string;
        domain: string;
        workstation: string;
    }, {
        type: "ntlm";
        username?: string | undefined;
        password?: string | undefined;
        domain?: string | undefined;
        workstation?: string | undefined;
    }>, z.ZodObject<{
        type: z.ZodLiteral<"hawk">;
        authId: z.ZodDefault<z.ZodString>;
        authKey: z.ZodDefault<z.ZodString>;
        algorithm: z.ZodDefault<z.ZodEnum<["sha256", "sha1"]>>;
    }, "strip", z.ZodTypeAny, {
        type: "hawk";
        authId: string;
        authKey: string;
        algorithm: "sha256" | "sha1";
    }, {
        type: "hawk";
        authId?: string | undefined;
        authKey?: string | undefined;
        algorithm?: "sha256" | "sha1" | undefined;
    }>]>>;
    version: z.ZodDefault<z.ZodNumber>;
    createdAt: z.ZodOptional<z.ZodString>;
    updatedAt: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    id: string;
    name: string;
    version: number;
    organisationId: string;
    projectId: string;
    visibility: "private" | "team" | "organisation";
    defaultAuth: {
        type: "inherit";
    } | {
        type: "none";
    } | {
        type: "basic";
        username: string;
        password: string;
    } | {
        type: "bearer";
        token: string;
        prefix: string;
    } | {
        value: string;
        type: "apikey";
        key: string;
        in: "query" | "header";
    } | {
        type: "oauth2";
        grantType: "authorization_code_pkce" | "client_credentials";
        accessToken: string;
        tokenUrl: string;
        authorizationUrl: string;
        clientId: string;
        scope: string;
        headerPrefix: string;
        clientSecretRef?: string | undefined;
    } | {
        type: "awsv4";
        accessKeyId: string;
        secretAccessKey: string;
        sessionToken: string;
        region: string;
        service: string;
    } | {
        type: "oauth1";
        token: string;
        consumerKey: string;
        consumerSecret: string;
        tokenSecret: string;
    } | {
        type: "digest";
        username: string;
        password: string;
        challengeHeader: string;
    } | {
        type: "ntlm";
        username: string;
        password: string;
        domain: string;
        workstation: string;
    } | {
        type: "hawk";
        authId: string;
        authKey: string;
        algorithm: "sha256" | "sha1";
    };
    createdAt?: string | undefined;
    updatedAt?: string | undefined;
}, {
    id: string;
    name: string;
    organisationId: string;
    projectId: string;
    version?: number | undefined;
    createdAt?: string | undefined;
    updatedAt?: string | undefined;
    visibility?: "private" | "team" | "organisation" | undefined;
    defaultAuth?: {
        type: "inherit";
    } | {
        type: "none";
    } | {
        type: "basic";
        username?: string | undefined;
        password?: string | undefined;
    } | {
        type: "bearer";
        token?: string | undefined;
        prefix?: string | undefined;
    } | {
        type: "apikey";
        value?: string | undefined;
        key?: string | undefined;
        in?: "query" | "header" | undefined;
    } | {
        type: "oauth2";
        grantType?: "authorization_code_pkce" | "client_credentials" | undefined;
        accessToken?: string | undefined;
        tokenUrl?: string | undefined;
        authorizationUrl?: string | undefined;
        clientId?: string | undefined;
        clientSecretRef?: string | undefined;
        scope?: string | undefined;
        headerPrefix?: string | undefined;
    } | {
        type: "awsv4";
        accessKeyId?: string | undefined;
        secretAccessKey?: string | undefined;
        sessionToken?: string | undefined;
        region?: string | undefined;
        service?: string | undefined;
    } | {
        type: "oauth1";
        token?: string | undefined;
        consumerKey?: string | undefined;
        consumerSecret?: string | undefined;
        tokenSecret?: string | undefined;
    } | {
        type: "digest";
        username?: string | undefined;
        password?: string | undefined;
        challengeHeader?: string | undefined;
    } | {
        type: "ntlm";
        username?: string | undefined;
        password?: string | undefined;
        domain?: string | undefined;
        workstation?: string | undefined;
    } | {
        type: "hawk";
        authId?: string | undefined;
        authKey?: string | undefined;
        algorithm?: "sha256" | "sha1" | undefined;
    } | undefined;
}>;
export type Workspace = z.infer<typeof WorkspaceSchema>;
export declare const SavedExampleSchema: z.ZodObject<{
    id: z.ZodString;
    workspaceId: z.ZodString;
    requestId: z.ZodString;
    name: z.ZodString;
    statusCode: z.ZodNumber;
    statusText: z.ZodDefault<z.ZodString>;
    headers: z.ZodDefault<z.ZodArray<z.ZodObject<{
        id: z.ZodString;
        key: z.ZodString;
        value: z.ZodString;
        enabled: z.ZodDefault<z.ZodBoolean>;
        description: z.ZodOptional<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        value: string;
        id: string;
        key: string;
        enabled: boolean;
        description?: string | undefined;
    }, {
        value: string;
        id: string;
        key: string;
        enabled?: boolean | undefined;
        description?: string | undefined;
    }>, "many">>;
    body: z.ZodDefault<z.ZodString>;
    version: z.ZodDefault<z.ZodNumber>;
    createdAt: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    id: string;
    workspaceId: string;
    name: string;
    headers: {
        value: string;
        id: string;
        key: string;
        enabled: boolean;
        description?: string | undefined;
    }[];
    body: string;
    version: number;
    requestId: string;
    statusCode: number;
    statusText: string;
    createdAt?: string | undefined;
}, {
    id: string;
    workspaceId: string;
    name: string;
    requestId: string;
    statusCode: number;
    headers?: {
        value: string;
        id: string;
        key: string;
        enabled?: boolean | undefined;
        description?: string | undefined;
    }[] | undefined;
    body?: string | undefined;
    version?: number | undefined;
    createdAt?: string | undefined;
    statusText?: string | undefined;
}>;
export type SavedExample = z.infer<typeof SavedExampleSchema>;
export declare const ExecutionModeSchema: z.ZodEnum<["browser-direct", "backend-runner", "local-agent", "remote-runner", "cli"]>;
export type ExecutionMode = z.infer<typeof ExecutionModeSchema>;
export declare const ExecutionErrorCategorySchema: z.ZodEnum<["validation", "variable", "dns", "tls", "timeout", "cancelled", "transport", "redirect", "size_limit", "policy_blocked", "script", "assertion"]>;
export type ExecutionErrorCategory = z.infer<typeof ExecutionErrorCategorySchema>;
export declare const ExecutionErrorSchema: z.ZodObject<{
    category: z.ZodEnum<["validation", "variable", "dns", "tls", "timeout", "cancelled", "transport", "redirect", "size_limit", "policy_blocked", "script", "assertion"]>;
    code: z.ZodString;
    message: z.ZodString;
    details: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
}, "strip", z.ZodTypeAny, {
    code: string;
    message: string;
    category: "validation" | "variable" | "dns" | "tls" | "timeout" | "cancelled" | "transport" | "redirect" | "size_limit" | "policy_blocked" | "script" | "assertion";
    details?: Record<string, unknown> | undefined;
}, {
    code: string;
    message: string;
    category: "validation" | "variable" | "dns" | "tls" | "timeout" | "cancelled" | "transport" | "redirect" | "size_limit" | "policy_blocked" | "script" | "assertion";
    details?: Record<string, unknown> | undefined;
}>;
export type ExecutionError = z.infer<typeof ExecutionErrorSchema>;
export declare const ResponseHeaderSchema: z.ZodObject<{
    name: z.ZodString;
    value: z.ZodString;
}, "strip", z.ZodTypeAny, {
    value: string;
    name: string;
}, {
    value: string;
    name: string;
}>;
export type ResponseHeader = z.infer<typeof ResponseHeaderSchema>;
export declare const ResponseCookieSchema: z.ZodObject<{
    name: z.ZodString;
    value: z.ZodString;
    domain: z.ZodOptional<z.ZodString>;
    path: z.ZodOptional<z.ZodString>;
    httpOnly: z.ZodOptional<z.ZodBoolean>;
    secure: z.ZodOptional<z.ZodBoolean>;
    expires: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    value: string;
    name: string;
    path?: string | undefined;
    domain?: string | undefined;
    httpOnly?: boolean | undefined;
    secure?: boolean | undefined;
    expires?: string | undefined;
}, {
    value: string;
    name: string;
    path?: string | undefined;
    domain?: string | undefined;
    httpOnly?: boolean | undefined;
    secure?: boolean | undefined;
    expires?: string | undefined;
}>;
export type ResponseCookie = z.infer<typeof ResponseCookieSchema>;
export declare const TimingBreakdownSchema: z.ZodObject<{
    totalMs: z.ZodNumber;
    dnsMs: z.ZodDefault<z.ZodNullable<z.ZodNumber>>;
    connectMs: z.ZodDefault<z.ZodNullable<z.ZodNumber>>;
    tlsMs: z.ZodDefault<z.ZodNullable<z.ZodNumber>>;
    ttfbMs: z.ZodDefault<z.ZodNullable<z.ZodNumber>>;
    downloadMs: z.ZodDefault<z.ZodNullable<z.ZodNumber>>;
}, "strip", z.ZodTypeAny, {
    totalMs: number;
    dnsMs: number | null;
    connectMs: number | null;
    tlsMs: number | null;
    ttfbMs: number | null;
    downloadMs: number | null;
}, {
    totalMs: number;
    dnsMs?: number | null | undefined;
    connectMs?: number | null | undefined;
    tlsMs?: number | null | undefined;
    ttfbMs?: number | null | undefined;
    downloadMs?: number | null | undefined;
}>;
export declare const AssertionResultSchema: z.ZodObject<{
    id: z.ZodString;
    name: z.ZodString;
    passed: z.ZodBoolean;
    error: z.ZodOptional<z.ZodString>;
    durationMs: z.ZodDefault<z.ZodNumber>;
}, "strip", z.ZodTypeAny, {
    id: string;
    name: string;
    passed: boolean;
    durationMs: number;
    error?: string | undefined;
}, {
    id: string;
    name: string;
    passed: boolean;
    error?: string | undefined;
    durationMs?: number | undefined;
}>;
export declare const RunResultSchema: z.ZodObject<{
    runId: z.ZodString;
    requestId: z.ZodOptional<z.ZodString>;
    executionMode: z.ZodEnum<["browser-direct", "backend-runner", "local-agent", "remote-runner", "cli"]>;
    status: z.ZodEnum<["completed", "failed", "cancelled"]>;
    statusCode: z.ZodDefault<z.ZodNullable<z.ZodNumber>>;
    statusText: z.ZodDefault<z.ZodString>;
    headers: z.ZodDefault<z.ZodArray<z.ZodObject<{
        name: z.ZodString;
        value: z.ZodString;
    }, "strip", z.ZodTypeAny, {
        value: string;
        name: string;
    }, {
        value: string;
        name: string;
    }>, "many">>;
    cookies: z.ZodDefault<z.ZodArray<z.ZodObject<{
        name: z.ZodString;
        value: z.ZodString;
        domain: z.ZodOptional<z.ZodString>;
        path: z.ZodOptional<z.ZodString>;
        httpOnly: z.ZodOptional<z.ZodBoolean>;
        secure: z.ZodOptional<z.ZodBoolean>;
        expires: z.ZodOptional<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        value: string;
        name: string;
        path?: string | undefined;
        domain?: string | undefined;
        httpOnly?: boolean | undefined;
        secure?: boolean | undefined;
        expires?: string | undefined;
    }, {
        value: string;
        name: string;
        path?: string | undefined;
        domain?: string | undefined;
        httpOnly?: boolean | undefined;
        secure?: boolean | undefined;
        expires?: string | undefined;
    }>, "many">>;
    bodyText: z.ZodDefault<z.ZodNullable<z.ZodString>>;
    bodyBase64: z.ZodDefault<z.ZodNullable<z.ZodString>>;
    contentType: z.ZodDefault<z.ZodNullable<z.ZodString>>;
    byteCount: z.ZodDefault<z.ZodNumber>;
    truncated: z.ZodDefault<z.ZodBoolean>;
    timings: z.ZodObject<{
        totalMs: z.ZodNumber;
        dnsMs: z.ZodDefault<z.ZodNullable<z.ZodNumber>>;
        connectMs: z.ZodDefault<z.ZodNullable<z.ZodNumber>>;
        tlsMs: z.ZodDefault<z.ZodNullable<z.ZodNumber>>;
        ttfbMs: z.ZodDefault<z.ZodNullable<z.ZodNumber>>;
        downloadMs: z.ZodDefault<z.ZodNullable<z.ZodNumber>>;
    }, "strip", z.ZodTypeAny, {
        totalMs: number;
        dnsMs: number | null;
        connectMs: number | null;
        tlsMs: number | null;
        ttfbMs: number | null;
        downloadMs: number | null;
    }, {
        totalMs: number;
        dnsMs?: number | null | undefined;
        connectMs?: number | null | undefined;
        tlsMs?: number | null | undefined;
        ttfbMs?: number | null | undefined;
        downloadMs?: number | null | undefined;
    }>;
    assertions: z.ZodDefault<z.ZodArray<z.ZodObject<{
        id: z.ZodString;
        name: z.ZodString;
        passed: z.ZodBoolean;
        error: z.ZodOptional<z.ZodString>;
        durationMs: z.ZodDefault<z.ZodNumber>;
    }, "strip", z.ZodTypeAny, {
        id: string;
        name: string;
        passed: boolean;
        durationMs: number;
        error?: string | undefined;
    }, {
        id: string;
        name: string;
        passed: boolean;
        error?: string | undefined;
        durationMs?: number | undefined;
    }>, "many">>;
    consoleOutput: z.ZodDefault<z.ZodArray<z.ZodString, "many">>;
    visualizer: z.ZodOptional<z.ZodObject<{
        template: z.ZodString;
        data: z.ZodOptional<z.ZodUnknown>;
    }, "strip", z.ZodTypeAny, {
        template: string;
        data?: unknown;
    }, {
        template: string;
        data?: unknown;
    }>>;
    error: z.ZodDefault<z.ZodNullable<z.ZodObject<{
        category: z.ZodEnum<["validation", "variable", "dns", "tls", "timeout", "cancelled", "transport", "redirect", "size_limit", "policy_blocked", "script", "assertion"]>;
        code: z.ZodString;
        message: z.ZodString;
        details: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    }, "strip", z.ZodTypeAny, {
        code: string;
        message: string;
        category: "validation" | "variable" | "dns" | "tls" | "timeout" | "cancelled" | "transport" | "redirect" | "size_limit" | "policy_blocked" | "script" | "assertion";
        details?: Record<string, unknown> | undefined;
    }, {
        code: string;
        message: string;
        category: "validation" | "variable" | "dns" | "tls" | "timeout" | "cancelled" | "transport" | "redirect" | "size_limit" | "policy_blocked" | "script" | "assertion";
        details?: Record<string, unknown> | undefined;
    }>>>;
    redactedRequest: z.ZodOptional<z.ZodObject<{
        method: z.ZodString;
        url: z.ZodString;
        headers: z.ZodArray<z.ZodObject<{
            id: z.ZodString;
            key: z.ZodString;
            value: z.ZodString;
            enabled: z.ZodDefault<z.ZodBoolean>;
            description: z.ZodOptional<z.ZodString>;
        }, "strip", z.ZodTypeAny, {
            value: string;
            id: string;
            key: string;
            enabled: boolean;
            description?: string | undefined;
        }, {
            value: string;
            id: string;
            key: string;
            enabled?: boolean | undefined;
            description?: string | undefined;
        }>, "many">;
    }, "strip", z.ZodTypeAny, {
        method: string;
        headers: {
            value: string;
            id: string;
            key: string;
            enabled: boolean;
            description?: string | undefined;
        }[];
        url: string;
    }, {
        method: string;
        headers: {
            value: string;
            id: string;
            key: string;
            enabled?: boolean | undefined;
            description?: string | undefined;
        }[];
        url: string;
    }>>;
    startedAt: z.ZodString;
    finishedAt: z.ZodString;
}, "strip", z.ZodTypeAny, {
    status: "cancelled" | "completed" | "failed";
    contentType: string | null;
    headers: {
        value: string;
        name: string;
    }[];
    statusCode: number | null;
    statusText: string;
    error: {
        code: string;
        message: string;
        category: "validation" | "variable" | "dns" | "tls" | "timeout" | "cancelled" | "transport" | "redirect" | "size_limit" | "policy_blocked" | "script" | "assertion";
        details?: Record<string, unknown> | undefined;
    } | null;
    runId: string;
    executionMode: "browser-direct" | "backend-runner" | "local-agent" | "remote-runner" | "cli";
    cookies: {
        value: string;
        name: string;
        path?: string | undefined;
        domain?: string | undefined;
        httpOnly?: boolean | undefined;
        secure?: boolean | undefined;
        expires?: string | undefined;
    }[];
    bodyText: string | null;
    bodyBase64: string | null;
    byteCount: number;
    truncated: boolean;
    timings: {
        totalMs: number;
        dnsMs: number | null;
        connectMs: number | null;
        tlsMs: number | null;
        ttfbMs: number | null;
        downloadMs: number | null;
    };
    assertions: {
        id: string;
        name: string;
        passed: boolean;
        durationMs: number;
        error?: string | undefined;
    }[];
    consoleOutput: string[];
    startedAt: string;
    finishedAt: string;
    requestId?: string | undefined;
    visualizer?: {
        template: string;
        data?: unknown;
    } | undefined;
    redactedRequest?: {
        method: string;
        headers: {
            value: string;
            id: string;
            key: string;
            enabled: boolean;
            description?: string | undefined;
        }[];
        url: string;
    } | undefined;
}, {
    status: "cancelled" | "completed" | "failed";
    runId: string;
    executionMode: "browser-direct" | "backend-runner" | "local-agent" | "remote-runner" | "cli";
    timings: {
        totalMs: number;
        dnsMs?: number | null | undefined;
        connectMs?: number | null | undefined;
        tlsMs?: number | null | undefined;
        ttfbMs?: number | null | undefined;
        downloadMs?: number | null | undefined;
    };
    startedAt: string;
    finishedAt: string;
    contentType?: string | null | undefined;
    headers?: {
        value: string;
        name: string;
    }[] | undefined;
    requestId?: string | undefined;
    statusCode?: number | null | undefined;
    statusText?: string | undefined;
    error?: {
        code: string;
        message: string;
        category: "validation" | "variable" | "dns" | "tls" | "timeout" | "cancelled" | "transport" | "redirect" | "size_limit" | "policy_blocked" | "script" | "assertion";
        details?: Record<string, unknown> | undefined;
    } | null | undefined;
    cookies?: {
        value: string;
        name: string;
        path?: string | undefined;
        domain?: string | undefined;
        httpOnly?: boolean | undefined;
        secure?: boolean | undefined;
        expires?: string | undefined;
    }[] | undefined;
    bodyText?: string | null | undefined;
    bodyBase64?: string | null | undefined;
    byteCount?: number | undefined;
    truncated?: boolean | undefined;
    assertions?: {
        id: string;
        name: string;
        passed: boolean;
        error?: string | undefined;
        durationMs?: number | undefined;
    }[] | undefined;
    consoleOutput?: string[] | undefined;
    visualizer?: {
        template: string;
        data?: unknown;
    } | undefined;
    redactedRequest?: {
        method: string;
        headers: {
            value: string;
            id: string;
            key: string;
            enabled?: boolean | undefined;
            description?: string | undefined;
        }[];
        url: string;
    } | undefined;
}>;
export type RunResult = z.infer<typeof RunResultSchema>;
export declare const ExecutionEventSchema: z.ZodDiscriminatedUnion<"type", [z.ZodObject<{
    type: z.ZodLiteral<"started">;
    runId: z.ZodString;
    timestamp: z.ZodString;
}, "strip", z.ZodTypeAny, {
    type: "started";
    runId: string;
    timestamp: string;
}, {
    type: "started";
    runId: string;
    timestamp: string;
}>, z.ZodObject<{
    type: z.ZodLiteral<"variables_resolved">;
    runId: z.ZodString;
    timestamp: z.ZodString;
}, "strip", z.ZodTypeAny, {
    type: "variables_resolved";
    runId: string;
    timestamp: string;
}, {
    type: "variables_resolved";
    runId: string;
    timestamp: string;
}>, z.ZodObject<{
    type: z.ZodLiteral<"pre_script_completed">;
    runId: z.ZodString;
    timestamp: z.ZodString;
}, "strip", z.ZodTypeAny, {
    type: "pre_script_completed";
    runId: string;
    timestamp: string;
}, {
    type: "pre_script_completed";
    runId: string;
    timestamp: string;
}>, z.ZodObject<{
    type: z.ZodLiteral<"headers_received">;
    runId: z.ZodString;
    statusCode: z.ZodNumber;
    timestamp: z.ZodString;
}, "strip", z.ZodTypeAny, {
    type: "headers_received";
    statusCode: number;
    runId: string;
    timestamp: string;
}, {
    type: "headers_received";
    statusCode: number;
    runId: string;
    timestamp: string;
}>, z.ZodObject<{
    type: z.ZodLiteral<"chunk_received">;
    runId: z.ZodString;
    bytes: z.ZodNumber;
    timestamp: z.ZodString;
}, "strip", z.ZodTypeAny, {
    type: "chunk_received";
    runId: string;
    timestamp: string;
    bytes: number;
}, {
    type: "chunk_received";
    runId: string;
    timestamp: string;
    bytes: number;
}>, z.ZodObject<{
    type: z.ZodLiteral<"completed">;
    runId: z.ZodString;
    result: z.ZodObject<{
        runId: z.ZodString;
        requestId: z.ZodOptional<z.ZodString>;
        executionMode: z.ZodEnum<["browser-direct", "backend-runner", "local-agent", "remote-runner", "cli"]>;
        status: z.ZodEnum<["completed", "failed", "cancelled"]>;
        statusCode: z.ZodDefault<z.ZodNullable<z.ZodNumber>>;
        statusText: z.ZodDefault<z.ZodString>;
        headers: z.ZodDefault<z.ZodArray<z.ZodObject<{
            name: z.ZodString;
            value: z.ZodString;
        }, "strip", z.ZodTypeAny, {
            value: string;
            name: string;
        }, {
            value: string;
            name: string;
        }>, "many">>;
        cookies: z.ZodDefault<z.ZodArray<z.ZodObject<{
            name: z.ZodString;
            value: z.ZodString;
            domain: z.ZodOptional<z.ZodString>;
            path: z.ZodOptional<z.ZodString>;
            httpOnly: z.ZodOptional<z.ZodBoolean>;
            secure: z.ZodOptional<z.ZodBoolean>;
            expires: z.ZodOptional<z.ZodString>;
        }, "strip", z.ZodTypeAny, {
            value: string;
            name: string;
            path?: string | undefined;
            domain?: string | undefined;
            httpOnly?: boolean | undefined;
            secure?: boolean | undefined;
            expires?: string | undefined;
        }, {
            value: string;
            name: string;
            path?: string | undefined;
            domain?: string | undefined;
            httpOnly?: boolean | undefined;
            secure?: boolean | undefined;
            expires?: string | undefined;
        }>, "many">>;
        bodyText: z.ZodDefault<z.ZodNullable<z.ZodString>>;
        bodyBase64: z.ZodDefault<z.ZodNullable<z.ZodString>>;
        contentType: z.ZodDefault<z.ZodNullable<z.ZodString>>;
        byteCount: z.ZodDefault<z.ZodNumber>;
        truncated: z.ZodDefault<z.ZodBoolean>;
        timings: z.ZodObject<{
            totalMs: z.ZodNumber;
            dnsMs: z.ZodDefault<z.ZodNullable<z.ZodNumber>>;
            connectMs: z.ZodDefault<z.ZodNullable<z.ZodNumber>>;
            tlsMs: z.ZodDefault<z.ZodNullable<z.ZodNumber>>;
            ttfbMs: z.ZodDefault<z.ZodNullable<z.ZodNumber>>;
            downloadMs: z.ZodDefault<z.ZodNullable<z.ZodNumber>>;
        }, "strip", z.ZodTypeAny, {
            totalMs: number;
            dnsMs: number | null;
            connectMs: number | null;
            tlsMs: number | null;
            ttfbMs: number | null;
            downloadMs: number | null;
        }, {
            totalMs: number;
            dnsMs?: number | null | undefined;
            connectMs?: number | null | undefined;
            tlsMs?: number | null | undefined;
            ttfbMs?: number | null | undefined;
            downloadMs?: number | null | undefined;
        }>;
        assertions: z.ZodDefault<z.ZodArray<z.ZodObject<{
            id: z.ZodString;
            name: z.ZodString;
            passed: z.ZodBoolean;
            error: z.ZodOptional<z.ZodString>;
            durationMs: z.ZodDefault<z.ZodNumber>;
        }, "strip", z.ZodTypeAny, {
            id: string;
            name: string;
            passed: boolean;
            durationMs: number;
            error?: string | undefined;
        }, {
            id: string;
            name: string;
            passed: boolean;
            error?: string | undefined;
            durationMs?: number | undefined;
        }>, "many">>;
        consoleOutput: z.ZodDefault<z.ZodArray<z.ZodString, "many">>;
        visualizer: z.ZodOptional<z.ZodObject<{
            template: z.ZodString;
            data: z.ZodOptional<z.ZodUnknown>;
        }, "strip", z.ZodTypeAny, {
            template: string;
            data?: unknown;
        }, {
            template: string;
            data?: unknown;
        }>>;
        error: z.ZodDefault<z.ZodNullable<z.ZodObject<{
            category: z.ZodEnum<["validation", "variable", "dns", "tls", "timeout", "cancelled", "transport", "redirect", "size_limit", "policy_blocked", "script", "assertion"]>;
            code: z.ZodString;
            message: z.ZodString;
            details: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
        }, "strip", z.ZodTypeAny, {
            code: string;
            message: string;
            category: "validation" | "variable" | "dns" | "tls" | "timeout" | "cancelled" | "transport" | "redirect" | "size_limit" | "policy_blocked" | "script" | "assertion";
            details?: Record<string, unknown> | undefined;
        }, {
            code: string;
            message: string;
            category: "validation" | "variable" | "dns" | "tls" | "timeout" | "cancelled" | "transport" | "redirect" | "size_limit" | "policy_blocked" | "script" | "assertion";
            details?: Record<string, unknown> | undefined;
        }>>>;
        redactedRequest: z.ZodOptional<z.ZodObject<{
            method: z.ZodString;
            url: z.ZodString;
            headers: z.ZodArray<z.ZodObject<{
                id: z.ZodString;
                key: z.ZodString;
                value: z.ZodString;
                enabled: z.ZodDefault<z.ZodBoolean>;
                description: z.ZodOptional<z.ZodString>;
            }, "strip", z.ZodTypeAny, {
                value: string;
                id: string;
                key: string;
                enabled: boolean;
                description?: string | undefined;
            }, {
                value: string;
                id: string;
                key: string;
                enabled?: boolean | undefined;
                description?: string | undefined;
            }>, "many">;
        }, "strip", z.ZodTypeAny, {
            method: string;
            headers: {
                value: string;
                id: string;
                key: string;
                enabled: boolean;
                description?: string | undefined;
            }[];
            url: string;
        }, {
            method: string;
            headers: {
                value: string;
                id: string;
                key: string;
                enabled?: boolean | undefined;
                description?: string | undefined;
            }[];
            url: string;
        }>>;
        startedAt: z.ZodString;
        finishedAt: z.ZodString;
    }, "strip", z.ZodTypeAny, {
        status: "cancelled" | "completed" | "failed";
        contentType: string | null;
        headers: {
            value: string;
            name: string;
        }[];
        statusCode: number | null;
        statusText: string;
        error: {
            code: string;
            message: string;
            category: "validation" | "variable" | "dns" | "tls" | "timeout" | "cancelled" | "transport" | "redirect" | "size_limit" | "policy_blocked" | "script" | "assertion";
            details?: Record<string, unknown> | undefined;
        } | null;
        runId: string;
        executionMode: "browser-direct" | "backend-runner" | "local-agent" | "remote-runner" | "cli";
        cookies: {
            value: string;
            name: string;
            path?: string | undefined;
            domain?: string | undefined;
            httpOnly?: boolean | undefined;
            secure?: boolean | undefined;
            expires?: string | undefined;
        }[];
        bodyText: string | null;
        bodyBase64: string | null;
        byteCount: number;
        truncated: boolean;
        timings: {
            totalMs: number;
            dnsMs: number | null;
            connectMs: number | null;
            tlsMs: number | null;
            ttfbMs: number | null;
            downloadMs: number | null;
        };
        assertions: {
            id: string;
            name: string;
            passed: boolean;
            durationMs: number;
            error?: string | undefined;
        }[];
        consoleOutput: string[];
        startedAt: string;
        finishedAt: string;
        requestId?: string | undefined;
        visualizer?: {
            template: string;
            data?: unknown;
        } | undefined;
        redactedRequest?: {
            method: string;
            headers: {
                value: string;
                id: string;
                key: string;
                enabled: boolean;
                description?: string | undefined;
            }[];
            url: string;
        } | undefined;
    }, {
        status: "cancelled" | "completed" | "failed";
        runId: string;
        executionMode: "browser-direct" | "backend-runner" | "local-agent" | "remote-runner" | "cli";
        timings: {
            totalMs: number;
            dnsMs?: number | null | undefined;
            connectMs?: number | null | undefined;
            tlsMs?: number | null | undefined;
            ttfbMs?: number | null | undefined;
            downloadMs?: number | null | undefined;
        };
        startedAt: string;
        finishedAt: string;
        contentType?: string | null | undefined;
        headers?: {
            value: string;
            name: string;
        }[] | undefined;
        requestId?: string | undefined;
        statusCode?: number | null | undefined;
        statusText?: string | undefined;
        error?: {
            code: string;
            message: string;
            category: "validation" | "variable" | "dns" | "tls" | "timeout" | "cancelled" | "transport" | "redirect" | "size_limit" | "policy_blocked" | "script" | "assertion";
            details?: Record<string, unknown> | undefined;
        } | null | undefined;
        cookies?: {
            value: string;
            name: string;
            path?: string | undefined;
            domain?: string | undefined;
            httpOnly?: boolean | undefined;
            secure?: boolean | undefined;
            expires?: string | undefined;
        }[] | undefined;
        bodyText?: string | null | undefined;
        bodyBase64?: string | null | undefined;
        byteCount?: number | undefined;
        truncated?: boolean | undefined;
        assertions?: {
            id: string;
            name: string;
            passed: boolean;
            error?: string | undefined;
            durationMs?: number | undefined;
        }[] | undefined;
        consoleOutput?: string[] | undefined;
        visualizer?: {
            template: string;
            data?: unknown;
        } | undefined;
        redactedRequest?: {
            method: string;
            headers: {
                value: string;
                id: string;
                key: string;
                enabled?: boolean | undefined;
                description?: string | undefined;
            }[];
            url: string;
        } | undefined;
    }>;
}, "strip", z.ZodTypeAny, {
    type: "completed";
    runId: string;
    result: {
        status: "cancelled" | "completed" | "failed";
        contentType: string | null;
        headers: {
            value: string;
            name: string;
        }[];
        statusCode: number | null;
        statusText: string;
        error: {
            code: string;
            message: string;
            category: "validation" | "variable" | "dns" | "tls" | "timeout" | "cancelled" | "transport" | "redirect" | "size_limit" | "policy_blocked" | "script" | "assertion";
            details?: Record<string, unknown> | undefined;
        } | null;
        runId: string;
        executionMode: "browser-direct" | "backend-runner" | "local-agent" | "remote-runner" | "cli";
        cookies: {
            value: string;
            name: string;
            path?: string | undefined;
            domain?: string | undefined;
            httpOnly?: boolean | undefined;
            secure?: boolean | undefined;
            expires?: string | undefined;
        }[];
        bodyText: string | null;
        bodyBase64: string | null;
        byteCount: number;
        truncated: boolean;
        timings: {
            totalMs: number;
            dnsMs: number | null;
            connectMs: number | null;
            tlsMs: number | null;
            ttfbMs: number | null;
            downloadMs: number | null;
        };
        assertions: {
            id: string;
            name: string;
            passed: boolean;
            durationMs: number;
            error?: string | undefined;
        }[];
        consoleOutput: string[];
        startedAt: string;
        finishedAt: string;
        requestId?: string | undefined;
        visualizer?: {
            template: string;
            data?: unknown;
        } | undefined;
        redactedRequest?: {
            method: string;
            headers: {
                value: string;
                id: string;
                key: string;
                enabled: boolean;
                description?: string | undefined;
            }[];
            url: string;
        } | undefined;
    };
}, {
    type: "completed";
    runId: string;
    result: {
        status: "cancelled" | "completed" | "failed";
        runId: string;
        executionMode: "browser-direct" | "backend-runner" | "local-agent" | "remote-runner" | "cli";
        timings: {
            totalMs: number;
            dnsMs?: number | null | undefined;
            connectMs?: number | null | undefined;
            tlsMs?: number | null | undefined;
            ttfbMs?: number | null | undefined;
            downloadMs?: number | null | undefined;
        };
        startedAt: string;
        finishedAt: string;
        contentType?: string | null | undefined;
        headers?: {
            value: string;
            name: string;
        }[] | undefined;
        requestId?: string | undefined;
        statusCode?: number | null | undefined;
        statusText?: string | undefined;
        error?: {
            code: string;
            message: string;
            category: "validation" | "variable" | "dns" | "tls" | "timeout" | "cancelled" | "transport" | "redirect" | "size_limit" | "policy_blocked" | "script" | "assertion";
            details?: Record<string, unknown> | undefined;
        } | null | undefined;
        cookies?: {
            value: string;
            name: string;
            path?: string | undefined;
            domain?: string | undefined;
            httpOnly?: boolean | undefined;
            secure?: boolean | undefined;
            expires?: string | undefined;
        }[] | undefined;
        bodyText?: string | null | undefined;
        bodyBase64?: string | null | undefined;
        byteCount?: number | undefined;
        truncated?: boolean | undefined;
        assertions?: {
            id: string;
            name: string;
            passed: boolean;
            error?: string | undefined;
            durationMs?: number | undefined;
        }[] | undefined;
        consoleOutput?: string[] | undefined;
        visualizer?: {
            template: string;
            data?: unknown;
        } | undefined;
        redactedRequest?: {
            method: string;
            headers: {
                value: string;
                id: string;
                key: string;
                enabled?: boolean | undefined;
                description?: string | undefined;
            }[];
            url: string;
        } | undefined;
    };
}>, z.ZodObject<{
    type: z.ZodLiteral<"failed">;
    runId: z.ZodString;
    error: z.ZodObject<{
        category: z.ZodEnum<["validation", "variable", "dns", "tls", "timeout", "cancelled", "transport", "redirect", "size_limit", "policy_blocked", "script", "assertion"]>;
        code: z.ZodString;
        message: z.ZodString;
        details: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    }, "strip", z.ZodTypeAny, {
        code: string;
        message: string;
        category: "validation" | "variable" | "dns" | "tls" | "timeout" | "cancelled" | "transport" | "redirect" | "size_limit" | "policy_blocked" | "script" | "assertion";
        details?: Record<string, unknown> | undefined;
    }, {
        code: string;
        message: string;
        category: "validation" | "variable" | "dns" | "tls" | "timeout" | "cancelled" | "transport" | "redirect" | "size_limit" | "policy_blocked" | "script" | "assertion";
        details?: Record<string, unknown> | undefined;
    }>;
}, "strip", z.ZodTypeAny, {
    type: "failed";
    error: {
        code: string;
        message: string;
        category: "validation" | "variable" | "dns" | "tls" | "timeout" | "cancelled" | "transport" | "redirect" | "size_limit" | "policy_blocked" | "script" | "assertion";
        details?: Record<string, unknown> | undefined;
    };
    runId: string;
}, {
    type: "failed";
    error: {
        code: string;
        message: string;
        category: "validation" | "variable" | "dns" | "tls" | "timeout" | "cancelled" | "transport" | "redirect" | "size_limit" | "policy_blocked" | "script" | "assertion";
        details?: Record<string, unknown> | undefined;
    };
    runId: string;
}>, z.ZodObject<{
    type: z.ZodLiteral<"cancelled">;
    runId: z.ZodString;
    timestamp: z.ZodString;
}, "strip", z.ZodTypeAny, {
    type: "cancelled";
    runId: string;
    timestamp: string;
}, {
    type: "cancelled";
    runId: string;
    timestamp: string;
}>]>;
export type ExecutionEvent = z.infer<typeof ExecutionEventSchema>;
export declare const ExecuteRequestPayloadSchema: z.ZodObject<{
    request: z.ZodObject<{
        id: z.ZodString;
        workspaceId: z.ZodString;
        collectionId: z.ZodString;
        folderId: z.ZodDefault<z.ZodNullable<z.ZodString>>;
        name: z.ZodString;
        protocol: z.ZodDefault<z.ZodEnum<["http", "graphql", "websocket", "sse", "grpc"]>>;
        method: z.ZodDefault<z.ZodString>;
        urlTemplate: z.ZodDefault<z.ZodString>;
        queryParams: z.ZodDefault<z.ZodArray<z.ZodObject<{
            id: z.ZodString;
            key: z.ZodString;
            value: z.ZodString;
            enabled: z.ZodDefault<z.ZodBoolean>;
            description: z.ZodOptional<z.ZodString>;
        }, "strip", z.ZodTypeAny, {
            value: string;
            id: string;
            key: string;
            enabled: boolean;
            description?: string | undefined;
        }, {
            value: string;
            id: string;
            key: string;
            enabled?: boolean | undefined;
            description?: string | undefined;
        }>, "many">>;
        headers: z.ZodDefault<z.ZodArray<z.ZodObject<{
            id: z.ZodString;
            key: z.ZodString;
            value: z.ZodString;
            enabled: z.ZodDefault<z.ZodBoolean>;
            description: z.ZodOptional<z.ZodString>;
        }, "strip", z.ZodTypeAny, {
            value: string;
            id: string;
            key: string;
            enabled: boolean;
            description?: string | undefined;
        }, {
            value: string;
            id: string;
            key: string;
            enabled?: boolean | undefined;
            description?: string | undefined;
        }>, "many">>;
        auth: z.ZodDefault<z.ZodDiscriminatedUnion<"type", [z.ZodObject<{
            type: z.ZodLiteral<"inherit">;
        }, "strip", z.ZodTypeAny, {
            type: "inherit";
        }, {
            type: "inherit";
        }>, z.ZodObject<{
            type: z.ZodLiteral<"none">;
        }, "strip", z.ZodTypeAny, {
            type: "none";
        }, {
            type: "none";
        }>, z.ZodObject<{
            type: z.ZodLiteral<"basic">;
            username: z.ZodDefault<z.ZodString>;
            password: z.ZodDefault<z.ZodString>;
        }, "strip", z.ZodTypeAny, {
            type: "basic";
            username: string;
            password: string;
        }, {
            type: "basic";
            username?: string | undefined;
            password?: string | undefined;
        }>, z.ZodObject<{
            type: z.ZodLiteral<"bearer">;
            token: z.ZodDefault<z.ZodString>;
            prefix: z.ZodDefault<z.ZodString>;
        }, "strip", z.ZodTypeAny, {
            type: "bearer";
            token: string;
            prefix: string;
        }, {
            type: "bearer";
            token?: string | undefined;
            prefix?: string | undefined;
        }>, z.ZodObject<{
            type: z.ZodLiteral<"apikey">;
            key: z.ZodDefault<z.ZodString>;
            value: z.ZodDefault<z.ZodString>;
            in: z.ZodDefault<z.ZodEnum<["header", "query"]>>;
        }, "strip", z.ZodTypeAny, {
            value: string;
            type: "apikey";
            key: string;
            in: "query" | "header";
        }, {
            type: "apikey";
            value?: string | undefined;
            key?: string | undefined;
            in?: "query" | "header" | undefined;
        }>, z.ZodObject<{
            type: z.ZodLiteral<"oauth2">;
            grantType: z.ZodDefault<z.ZodEnum<["authorization_code_pkce", "client_credentials"]>>;
            accessToken: z.ZodDefault<z.ZodString>;
            tokenUrl: z.ZodDefault<z.ZodString>;
            authorizationUrl: z.ZodDefault<z.ZodString>;
            clientId: z.ZodDefault<z.ZodString>;
            clientSecretRef: z.ZodOptional<z.ZodString>;
            scope: z.ZodDefault<z.ZodString>;
            headerPrefix: z.ZodDefault<z.ZodString>;
        }, "strip", z.ZodTypeAny, {
            type: "oauth2";
            grantType: "authorization_code_pkce" | "client_credentials";
            accessToken: string;
            tokenUrl: string;
            authorizationUrl: string;
            clientId: string;
            scope: string;
            headerPrefix: string;
            clientSecretRef?: string | undefined;
        }, {
            type: "oauth2";
            grantType?: "authorization_code_pkce" | "client_credentials" | undefined;
            accessToken?: string | undefined;
            tokenUrl?: string | undefined;
            authorizationUrl?: string | undefined;
            clientId?: string | undefined;
            clientSecretRef?: string | undefined;
            scope?: string | undefined;
            headerPrefix?: string | undefined;
        }>, z.ZodObject<{
            type: z.ZodLiteral<"awsv4">;
            accessKeyId: z.ZodDefault<z.ZodString>;
            secretAccessKey: z.ZodDefault<z.ZodString>;
            sessionToken: z.ZodDefault<z.ZodString>;
            region: z.ZodDefault<z.ZodString>;
            service: z.ZodDefault<z.ZodString>;
        }, "strip", z.ZodTypeAny, {
            type: "awsv4";
            accessKeyId: string;
            secretAccessKey: string;
            sessionToken: string;
            region: string;
            service: string;
        }, {
            type: "awsv4";
            accessKeyId?: string | undefined;
            secretAccessKey?: string | undefined;
            sessionToken?: string | undefined;
            region?: string | undefined;
            service?: string | undefined;
        }>, z.ZodObject<{
            type: z.ZodLiteral<"oauth1">;
            consumerKey: z.ZodDefault<z.ZodString>;
            consumerSecret: z.ZodDefault<z.ZodString>;
            token: z.ZodDefault<z.ZodString>;
            tokenSecret: z.ZodDefault<z.ZodString>;
        }, "strip", z.ZodTypeAny, {
            type: "oauth1";
            token: string;
            consumerKey: string;
            consumerSecret: string;
            tokenSecret: string;
        }, {
            type: "oauth1";
            token?: string | undefined;
            consumerKey?: string | undefined;
            consumerSecret?: string | undefined;
            tokenSecret?: string | undefined;
        }>, z.ZodObject<{
            type: z.ZodLiteral<"digest">;
            username: z.ZodDefault<z.ZodString>;
            password: z.ZodDefault<z.ZodString>;
            challengeHeader: z.ZodDefault<z.ZodString>;
        }, "strip", z.ZodTypeAny, {
            type: "digest";
            username: string;
            password: string;
            challengeHeader: string;
        }, {
            type: "digest";
            username?: string | undefined;
            password?: string | undefined;
            challengeHeader?: string | undefined;
        }>, z.ZodObject<{
            type: z.ZodLiteral<"ntlm">;
            username: z.ZodDefault<z.ZodString>;
            password: z.ZodDefault<z.ZodString>;
            domain: z.ZodDefault<z.ZodString>;
            workstation: z.ZodDefault<z.ZodString>;
        }, "strip", z.ZodTypeAny, {
            type: "ntlm";
            username: string;
            password: string;
            domain: string;
            workstation: string;
        }, {
            type: "ntlm";
            username?: string | undefined;
            password?: string | undefined;
            domain?: string | undefined;
            workstation?: string | undefined;
        }>, z.ZodObject<{
            type: z.ZodLiteral<"hawk">;
            authId: z.ZodDefault<z.ZodString>;
            authKey: z.ZodDefault<z.ZodString>;
            algorithm: z.ZodDefault<z.ZodEnum<["sha256", "sha1"]>>;
        }, "strip", z.ZodTypeAny, {
            type: "hawk";
            authId: string;
            authKey: string;
            algorithm: "sha256" | "sha1";
        }, {
            type: "hawk";
            authId?: string | undefined;
            authKey?: string | undefined;
            algorithm?: "sha256" | "sha1" | undefined;
        }>]>>;
        body: z.ZodDefault<z.ZodDiscriminatedUnion<"mode", [z.ZodObject<{
            mode: z.ZodLiteral<"none">;
        }, "strip", z.ZodTypeAny, {
            mode: "none";
        }, {
            mode: "none";
        }>, z.ZodObject<{
            mode: z.ZodLiteral<"raw">;
            language: z.ZodDefault<z.ZodEnum<["json", "xml", "text", "html", "javascript"]>>;
            raw: z.ZodDefault<z.ZodString>;
        }, "strip", z.ZodTypeAny, {
            mode: "raw";
            raw: string;
            language: "text" | "json" | "xml" | "html" | "javascript";
        }, {
            mode: "raw";
            raw?: string | undefined;
            language?: "text" | "json" | "xml" | "html" | "javascript" | undefined;
        }>, z.ZodObject<{
            mode: z.ZodLiteral<"urlencoded">;
            entries: z.ZodDefault<z.ZodArray<z.ZodObject<{
                id: z.ZodString;
                key: z.ZodString;
                value: z.ZodString;
                enabled: z.ZodDefault<z.ZodBoolean>;
                description: z.ZodOptional<z.ZodString>;
            }, "strip", z.ZodTypeAny, {
                value: string;
                id: string;
                key: string;
                enabled: boolean;
                description?: string | undefined;
            }, {
                value: string;
                id: string;
                key: string;
                enabled?: boolean | undefined;
                description?: string | undefined;
            }>, "many">>;
        }, "strip", z.ZodTypeAny, {
            entries: {
                value: string;
                id: string;
                key: string;
                enabled: boolean;
                description?: string | undefined;
            }[];
            mode: "urlencoded";
        }, {
            mode: "urlencoded";
            entries?: {
                value: string;
                id: string;
                key: string;
                enabled?: boolean | undefined;
                description?: string | undefined;
            }[] | undefined;
        }>, z.ZodObject<{
            mode: z.ZodLiteral<"multipart">;
            entries: z.ZodDefault<z.ZodArray<z.ZodDiscriminatedUnion<"fieldType", [z.ZodObject<{
                id: z.ZodString;
                fieldType: z.ZodLiteral<"text">;
                key: z.ZodString;
                value: z.ZodString;
                enabled: z.ZodDefault<z.ZodBoolean>;
                contentType: z.ZodOptional<z.ZodString>;
                description: z.ZodOptional<z.ZodString>;
            }, "strip", z.ZodTypeAny, {
                value: string;
                id: string;
                key: string;
                enabled: boolean;
                fieldType: "text";
                description?: string | undefined;
                contentType?: string | undefined;
            }, {
                value: string;
                id: string;
                key: string;
                fieldType: "text";
                enabled?: boolean | undefined;
                description?: string | undefined;
                contentType?: string | undefined;
            }>, z.ZodObject<{
                id: z.ZodString;
                fieldType: z.ZodLiteral<"file">;
                key: z.ZodString;
                fileName: z.ZodString;
                filePath: z.ZodOptional<z.ZodString>;
                contentBase64: z.ZodOptional<z.ZodString>;
                mimeType: z.ZodOptional<z.ZodString>;
                enabled: z.ZodDefault<z.ZodBoolean>;
                description: z.ZodOptional<z.ZodString>;
            }, "strip", z.ZodTypeAny, {
                id: string;
                key: string;
                enabled: boolean;
                fieldType: "file";
                fileName: string;
                description?: string | undefined;
                filePath?: string | undefined;
                contentBase64?: string | undefined;
                mimeType?: string | undefined;
            }, {
                id: string;
                key: string;
                fieldType: "file";
                fileName: string;
                enabled?: boolean | undefined;
                description?: string | undefined;
                filePath?: string | undefined;
                contentBase64?: string | undefined;
                mimeType?: string | undefined;
            }>]>, "many">>;
        }, "strip", z.ZodTypeAny, {
            entries: ({
                value: string;
                id: string;
                key: string;
                enabled: boolean;
                fieldType: "text";
                description?: string | undefined;
                contentType?: string | undefined;
            } | {
                id: string;
                key: string;
                enabled: boolean;
                fieldType: "file";
                fileName: string;
                description?: string | undefined;
                filePath?: string | undefined;
                contentBase64?: string | undefined;
                mimeType?: string | undefined;
            })[];
            mode: "multipart";
        }, {
            mode: "multipart";
            entries?: ({
                value: string;
                id: string;
                key: string;
                fieldType: "text";
                enabled?: boolean | undefined;
                description?: string | undefined;
                contentType?: string | undefined;
            } | {
                id: string;
                key: string;
                fieldType: "file";
                fileName: string;
                enabled?: boolean | undefined;
                description?: string | undefined;
                filePath?: string | undefined;
                contentBase64?: string | undefined;
                mimeType?: string | undefined;
            })[] | undefined;
        }>, z.ZodObject<{
            mode: z.ZodLiteral<"binary">;
            fileName: z.ZodDefault<z.ZodString>;
            filePath: z.ZodOptional<z.ZodString>;
            contentBase64: z.ZodOptional<z.ZodString>;
            mimeType: z.ZodDefault<z.ZodString>;
        }, "strip", z.ZodTypeAny, {
            fileName: string;
            mimeType: string;
            mode: "binary";
            filePath?: string | undefined;
            contentBase64?: string | undefined;
        }, {
            mode: "binary";
            fileName?: string | undefined;
            filePath?: string | undefined;
            contentBase64?: string | undefined;
            mimeType?: string | undefined;
        }>, z.ZodObject<{
            mode: z.ZodLiteral<"graphql">;
            query: z.ZodDefault<z.ZodString>;
            variables: z.ZodDefault<z.ZodString>;
        }, "strip", z.ZodTypeAny, {
            mode: "graphql";
            query: string;
            variables: string;
        }, {
            mode: "graphql";
            query?: string | undefined;
            variables?: string | undefined;
        }>]>>;
        scripts: z.ZodDefault<z.ZodObject<{
            preRequest: z.ZodDefault<z.ZodObject<{
                code: z.ZodDefault<z.ZodString>;
                approved: z.ZodDefault<z.ZodBoolean>;
                importedFrom: z.ZodOptional<z.ZodString>;
            }, "strip", z.ZodTypeAny, {
                code: string;
                approved: boolean;
                importedFrom?: string | undefined;
            }, {
                code?: string | undefined;
                approved?: boolean | undefined;
                importedFrom?: string | undefined;
            }>>;
            postResponse: z.ZodDefault<z.ZodObject<{
                code: z.ZodDefault<z.ZodString>;
                approved: z.ZodDefault<z.ZodBoolean>;
                importedFrom: z.ZodOptional<z.ZodString>;
            }, "strip", z.ZodTypeAny, {
                code: string;
                approved: boolean;
                importedFrom?: string | undefined;
            }, {
                code?: string | undefined;
                approved?: boolean | undefined;
                importedFrom?: string | undefined;
            }>>;
        }, "strip", z.ZodTypeAny, {
            preRequest: {
                code: string;
                approved: boolean;
                importedFrom?: string | undefined;
            };
            postResponse: {
                code: string;
                approved: boolean;
                importedFrom?: string | undefined;
            };
        }, {
            preRequest?: {
                code?: string | undefined;
                approved?: boolean | undefined;
                importedFrom?: string | undefined;
            } | undefined;
            postResponse?: {
                code?: string | undefined;
                approved?: boolean | undefined;
                importedFrom?: string | undefined;
            } | undefined;
        }>>;
        settings: z.ZodDefault<z.ZodObject<{
            timeoutMs: z.ZodDefault<z.ZodNumber>;
            followRedirects: z.ZodDefault<z.ZodBoolean>;
            maxRedirects: z.ZodDefault<z.ZodNumber>;
            verifyTls: z.ZodDefault<z.ZodBoolean>;
            decompress: z.ZodDefault<z.ZodBoolean>;
            maxResponseBytes: z.ZodDefault<z.ZodNumber>;
            preserveHeaderOrder: z.ZodDefault<z.ZodBoolean>;
            engine: z.ZodDefault<z.ZodEnum<["auto", "undici", "node-http"]>>;
            sendCookies: z.ZodDefault<z.ZodBoolean>;
            storeCookies: z.ZodDefault<z.ZodBoolean>;
            forwardAuthOnCrossOriginRedirect: z.ZodDefault<z.ZodBoolean>;
            retryCount: z.ZodOptional<z.ZodNumber>;
            retryDelayMs: z.ZodOptional<z.ZodNumber>;
        }, "strip", z.ZodTypeAny, {
            timeoutMs: number;
            followRedirects: boolean;
            maxRedirects: number;
            verifyTls: boolean;
            decompress: boolean;
            maxResponseBytes: number;
            preserveHeaderOrder: boolean;
            engine: "auto" | "undici" | "node-http";
            sendCookies: boolean;
            storeCookies: boolean;
            forwardAuthOnCrossOriginRedirect: boolean;
            retryCount?: number | undefined;
            retryDelayMs?: number | undefined;
        }, {
            timeoutMs?: number | undefined;
            followRedirects?: boolean | undefined;
            maxRedirects?: number | undefined;
            verifyTls?: boolean | undefined;
            decompress?: boolean | undefined;
            maxResponseBytes?: number | undefined;
            preserveHeaderOrder?: boolean | undefined;
            engine?: "auto" | "undici" | "node-http" | undefined;
            sendCookies?: boolean | undefined;
            storeCookies?: boolean | undefined;
            forwardAuthOnCrossOriginRedirect?: boolean | undefined;
            retryCount?: number | undefined;
            retryDelayMs?: number | undefined;
        }>>;
        documentation: z.ZodDefault<z.ZodString>;
        sortOrder: z.ZodDefault<z.ZodNumber>;
        version: z.ZodDefault<z.ZodNumber>;
        createdAt: z.ZodOptional<z.ZodString>;
        updatedAt: z.ZodOptional<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        id: string;
        workspaceId: string;
        collectionId: string;
        folderId: string | null;
        name: string;
        protocol: "http" | "graphql" | "websocket" | "sse" | "grpc";
        method: string;
        urlTemplate: string;
        queryParams: {
            value: string;
            id: string;
            key: string;
            enabled: boolean;
            description?: string | undefined;
        }[];
        headers: {
            value: string;
            id: string;
            key: string;
            enabled: boolean;
            description?: string | undefined;
        }[];
        auth: {
            type: "inherit";
        } | {
            type: "none";
        } | {
            type: "basic";
            username: string;
            password: string;
        } | {
            type: "bearer";
            token: string;
            prefix: string;
        } | {
            value: string;
            type: "apikey";
            key: string;
            in: "query" | "header";
        } | {
            type: "oauth2";
            grantType: "authorization_code_pkce" | "client_credentials";
            accessToken: string;
            tokenUrl: string;
            authorizationUrl: string;
            clientId: string;
            scope: string;
            headerPrefix: string;
            clientSecretRef?: string | undefined;
        } | {
            type: "awsv4";
            accessKeyId: string;
            secretAccessKey: string;
            sessionToken: string;
            region: string;
            service: string;
        } | {
            type: "oauth1";
            token: string;
            consumerKey: string;
            consumerSecret: string;
            tokenSecret: string;
        } | {
            type: "digest";
            username: string;
            password: string;
            challengeHeader: string;
        } | {
            type: "ntlm";
            username: string;
            password: string;
            domain: string;
            workstation: string;
        } | {
            type: "hawk";
            authId: string;
            authKey: string;
            algorithm: "sha256" | "sha1";
        };
        body: {
            mode: "none";
        } | {
            mode: "raw";
            raw: string;
            language: "text" | "json" | "xml" | "html" | "javascript";
        } | {
            entries: {
                value: string;
                id: string;
                key: string;
                enabled: boolean;
                description?: string | undefined;
            }[];
            mode: "urlencoded";
        } | {
            entries: ({
                value: string;
                id: string;
                key: string;
                enabled: boolean;
                fieldType: "text";
                description?: string | undefined;
                contentType?: string | undefined;
            } | {
                id: string;
                key: string;
                enabled: boolean;
                fieldType: "file";
                fileName: string;
                description?: string | undefined;
                filePath?: string | undefined;
                contentBase64?: string | undefined;
                mimeType?: string | undefined;
            })[];
            mode: "multipart";
        } | {
            fileName: string;
            mimeType: string;
            mode: "binary";
            filePath?: string | undefined;
            contentBase64?: string | undefined;
        } | {
            mode: "graphql";
            query: string;
            variables: string;
        };
        scripts: {
            preRequest: {
                code: string;
                approved: boolean;
                importedFrom?: string | undefined;
            };
            postResponse: {
                code: string;
                approved: boolean;
                importedFrom?: string | undefined;
            };
        };
        settings: {
            timeoutMs: number;
            followRedirects: boolean;
            maxRedirects: number;
            verifyTls: boolean;
            decompress: boolean;
            maxResponseBytes: number;
            preserveHeaderOrder: boolean;
            engine: "auto" | "undici" | "node-http";
            sendCookies: boolean;
            storeCookies: boolean;
            forwardAuthOnCrossOriginRedirect: boolean;
            retryCount?: number | undefined;
            retryDelayMs?: number | undefined;
        };
        documentation: string;
        sortOrder: number;
        version: number;
        createdAt?: string | undefined;
        updatedAt?: string | undefined;
    }, {
        id: string;
        workspaceId: string;
        collectionId: string;
        name: string;
        folderId?: string | null | undefined;
        protocol?: "http" | "graphql" | "websocket" | "sse" | "grpc" | undefined;
        method?: string | undefined;
        urlTemplate?: string | undefined;
        queryParams?: {
            value: string;
            id: string;
            key: string;
            enabled?: boolean | undefined;
            description?: string | undefined;
        }[] | undefined;
        headers?: {
            value: string;
            id: string;
            key: string;
            enabled?: boolean | undefined;
            description?: string | undefined;
        }[] | undefined;
        auth?: {
            type: "inherit";
        } | {
            type: "none";
        } | {
            type: "basic";
            username?: string | undefined;
            password?: string | undefined;
        } | {
            type: "bearer";
            token?: string | undefined;
            prefix?: string | undefined;
        } | {
            type: "apikey";
            value?: string | undefined;
            key?: string | undefined;
            in?: "query" | "header" | undefined;
        } | {
            type: "oauth2";
            grantType?: "authorization_code_pkce" | "client_credentials" | undefined;
            accessToken?: string | undefined;
            tokenUrl?: string | undefined;
            authorizationUrl?: string | undefined;
            clientId?: string | undefined;
            clientSecretRef?: string | undefined;
            scope?: string | undefined;
            headerPrefix?: string | undefined;
        } | {
            type: "awsv4";
            accessKeyId?: string | undefined;
            secretAccessKey?: string | undefined;
            sessionToken?: string | undefined;
            region?: string | undefined;
            service?: string | undefined;
        } | {
            type: "oauth1";
            token?: string | undefined;
            consumerKey?: string | undefined;
            consumerSecret?: string | undefined;
            tokenSecret?: string | undefined;
        } | {
            type: "digest";
            username?: string | undefined;
            password?: string | undefined;
            challengeHeader?: string | undefined;
        } | {
            type: "ntlm";
            username?: string | undefined;
            password?: string | undefined;
            domain?: string | undefined;
            workstation?: string | undefined;
        } | {
            type: "hawk";
            authId?: string | undefined;
            authKey?: string | undefined;
            algorithm?: "sha256" | "sha1" | undefined;
        } | undefined;
        body?: {
            mode: "none";
        } | {
            mode: "raw";
            raw?: string | undefined;
            language?: "text" | "json" | "xml" | "html" | "javascript" | undefined;
        } | {
            mode: "urlencoded";
            entries?: {
                value: string;
                id: string;
                key: string;
                enabled?: boolean | undefined;
                description?: string | undefined;
            }[] | undefined;
        } | {
            mode: "multipart";
            entries?: ({
                value: string;
                id: string;
                key: string;
                fieldType: "text";
                enabled?: boolean | undefined;
                description?: string | undefined;
                contentType?: string | undefined;
            } | {
                id: string;
                key: string;
                fieldType: "file";
                fileName: string;
                enabled?: boolean | undefined;
                description?: string | undefined;
                filePath?: string | undefined;
                contentBase64?: string | undefined;
                mimeType?: string | undefined;
            })[] | undefined;
        } | {
            mode: "binary";
            fileName?: string | undefined;
            filePath?: string | undefined;
            contentBase64?: string | undefined;
            mimeType?: string | undefined;
        } | {
            mode: "graphql";
            query?: string | undefined;
            variables?: string | undefined;
        } | undefined;
        scripts?: {
            preRequest?: {
                code?: string | undefined;
                approved?: boolean | undefined;
                importedFrom?: string | undefined;
            } | undefined;
            postResponse?: {
                code?: string | undefined;
                approved?: boolean | undefined;
                importedFrom?: string | undefined;
            } | undefined;
        } | undefined;
        settings?: {
            timeoutMs?: number | undefined;
            followRedirects?: boolean | undefined;
            maxRedirects?: number | undefined;
            verifyTls?: boolean | undefined;
            decompress?: boolean | undefined;
            maxResponseBytes?: number | undefined;
            preserveHeaderOrder?: boolean | undefined;
            engine?: "auto" | "undici" | "node-http" | undefined;
            sendCookies?: boolean | undefined;
            storeCookies?: boolean | undefined;
            forwardAuthOnCrossOriginRedirect?: boolean | undefined;
            retryCount?: number | undefined;
            retryDelayMs?: number | undefined;
        } | undefined;
        documentation?: string | undefined;
        sortOrder?: number | undefined;
        version?: number | undefined;
        createdAt?: string | undefined;
        updatedAt?: string | undefined;
    }>;
    environmentId: z.ZodOptional<z.ZodString>;
    environmentVariables: z.ZodDefault<z.ZodArray<z.ZodObject<{
        id: z.ZodString;
        key: z.ZodString;
        value: z.ZodDefault<z.ZodString>;
        enabled: z.ZodDefault<z.ZodBoolean>;
        isSecret: z.ZodDefault<z.ZodBoolean>;
        secretRef: z.ZodOptional<z.ZodString>;
        localOverride: z.ZodOptional<z.ZodString>;
        description: z.ZodOptional<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        value: string;
        id: string;
        key: string;
        enabled: boolean;
        isSecret: boolean;
        description?: string | undefined;
        secretRef?: string | undefined;
        localOverride?: string | undefined;
    }, {
        id: string;
        key: string;
        value?: string | undefined;
        enabled?: boolean | undefined;
        description?: string | undefined;
        isSecret?: boolean | undefined;
        secretRef?: string | undefined;
        localOverride?: string | undefined;
    }>, "many">>;
    collectionVariables: z.ZodDefault<z.ZodArray<z.ZodObject<{
        id: z.ZodString;
        key: z.ZodString;
        value: z.ZodDefault<z.ZodString>;
        enabled: z.ZodDefault<z.ZodBoolean>;
        isSecret: z.ZodDefault<z.ZodBoolean>;
        secretRef: z.ZodOptional<z.ZodString>;
        localOverride: z.ZodOptional<z.ZodString>;
        description: z.ZodOptional<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        value: string;
        id: string;
        key: string;
        enabled: boolean;
        isSecret: boolean;
        description?: string | undefined;
        secretRef?: string | undefined;
        localOverride?: string | undefined;
    }, {
        id: string;
        key: string;
        value?: string | undefined;
        enabled?: boolean | undefined;
        description?: string | undefined;
        isSecret?: boolean | undefined;
        secretRef?: string | undefined;
        localOverride?: string | undefined;
    }>, "many">>;
    globalVariables: z.ZodDefault<z.ZodArray<z.ZodObject<{
        id: z.ZodString;
        key: z.ZodString;
        value: z.ZodDefault<z.ZodString>;
        enabled: z.ZodDefault<z.ZodBoolean>;
        isSecret: z.ZodDefault<z.ZodBoolean>;
        secretRef: z.ZodOptional<z.ZodString>;
        localOverride: z.ZodOptional<z.ZodString>;
        description: z.ZodOptional<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        value: string;
        id: string;
        key: string;
        enabled: boolean;
        isSecret: boolean;
        description?: string | undefined;
        secretRef?: string | undefined;
        localOverride?: string | undefined;
    }, {
        id: string;
        key: string;
        value?: string | undefined;
        enabled?: boolean | undefined;
        description?: string | undefined;
        isSecret?: boolean | undefined;
        secretRef?: string | undefined;
        localOverride?: string | undefined;
    }>, "many">>;
    iterationData: z.ZodDefault<z.ZodRecord<z.ZodString, z.ZodString>>;
    inheritedAuth: z.ZodOptional<z.ZodDiscriminatedUnion<"type", [z.ZodObject<{
        type: z.ZodLiteral<"inherit">;
    }, "strip", z.ZodTypeAny, {
        type: "inherit";
    }, {
        type: "inherit";
    }>, z.ZodObject<{
        type: z.ZodLiteral<"none">;
    }, "strip", z.ZodTypeAny, {
        type: "none";
    }, {
        type: "none";
    }>, z.ZodObject<{
        type: z.ZodLiteral<"basic">;
        username: z.ZodDefault<z.ZodString>;
        password: z.ZodDefault<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        type: "basic";
        username: string;
        password: string;
    }, {
        type: "basic";
        username?: string | undefined;
        password?: string | undefined;
    }>, z.ZodObject<{
        type: z.ZodLiteral<"bearer">;
        token: z.ZodDefault<z.ZodString>;
        prefix: z.ZodDefault<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        type: "bearer";
        token: string;
        prefix: string;
    }, {
        type: "bearer";
        token?: string | undefined;
        prefix?: string | undefined;
    }>, z.ZodObject<{
        type: z.ZodLiteral<"apikey">;
        key: z.ZodDefault<z.ZodString>;
        value: z.ZodDefault<z.ZodString>;
        in: z.ZodDefault<z.ZodEnum<["header", "query"]>>;
    }, "strip", z.ZodTypeAny, {
        value: string;
        type: "apikey";
        key: string;
        in: "query" | "header";
    }, {
        type: "apikey";
        value?: string | undefined;
        key?: string | undefined;
        in?: "query" | "header" | undefined;
    }>, z.ZodObject<{
        type: z.ZodLiteral<"oauth2">;
        grantType: z.ZodDefault<z.ZodEnum<["authorization_code_pkce", "client_credentials"]>>;
        accessToken: z.ZodDefault<z.ZodString>;
        tokenUrl: z.ZodDefault<z.ZodString>;
        authorizationUrl: z.ZodDefault<z.ZodString>;
        clientId: z.ZodDefault<z.ZodString>;
        clientSecretRef: z.ZodOptional<z.ZodString>;
        scope: z.ZodDefault<z.ZodString>;
        headerPrefix: z.ZodDefault<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        type: "oauth2";
        grantType: "authorization_code_pkce" | "client_credentials";
        accessToken: string;
        tokenUrl: string;
        authorizationUrl: string;
        clientId: string;
        scope: string;
        headerPrefix: string;
        clientSecretRef?: string | undefined;
    }, {
        type: "oauth2";
        grantType?: "authorization_code_pkce" | "client_credentials" | undefined;
        accessToken?: string | undefined;
        tokenUrl?: string | undefined;
        authorizationUrl?: string | undefined;
        clientId?: string | undefined;
        clientSecretRef?: string | undefined;
        scope?: string | undefined;
        headerPrefix?: string | undefined;
    }>, z.ZodObject<{
        type: z.ZodLiteral<"awsv4">;
        accessKeyId: z.ZodDefault<z.ZodString>;
        secretAccessKey: z.ZodDefault<z.ZodString>;
        sessionToken: z.ZodDefault<z.ZodString>;
        region: z.ZodDefault<z.ZodString>;
        service: z.ZodDefault<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        type: "awsv4";
        accessKeyId: string;
        secretAccessKey: string;
        sessionToken: string;
        region: string;
        service: string;
    }, {
        type: "awsv4";
        accessKeyId?: string | undefined;
        secretAccessKey?: string | undefined;
        sessionToken?: string | undefined;
        region?: string | undefined;
        service?: string | undefined;
    }>, z.ZodObject<{
        type: z.ZodLiteral<"oauth1">;
        consumerKey: z.ZodDefault<z.ZodString>;
        consumerSecret: z.ZodDefault<z.ZodString>;
        token: z.ZodDefault<z.ZodString>;
        tokenSecret: z.ZodDefault<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        type: "oauth1";
        token: string;
        consumerKey: string;
        consumerSecret: string;
        tokenSecret: string;
    }, {
        type: "oauth1";
        token?: string | undefined;
        consumerKey?: string | undefined;
        consumerSecret?: string | undefined;
        tokenSecret?: string | undefined;
    }>, z.ZodObject<{
        type: z.ZodLiteral<"digest">;
        username: z.ZodDefault<z.ZodString>;
        password: z.ZodDefault<z.ZodString>;
        challengeHeader: z.ZodDefault<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        type: "digest";
        username: string;
        password: string;
        challengeHeader: string;
    }, {
        type: "digest";
        username?: string | undefined;
        password?: string | undefined;
        challengeHeader?: string | undefined;
    }>, z.ZodObject<{
        type: z.ZodLiteral<"ntlm">;
        username: z.ZodDefault<z.ZodString>;
        password: z.ZodDefault<z.ZodString>;
        domain: z.ZodDefault<z.ZodString>;
        workstation: z.ZodDefault<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        type: "ntlm";
        username: string;
        password: string;
        domain: string;
        workstation: string;
    }, {
        type: "ntlm";
        username?: string | undefined;
        password?: string | undefined;
        domain?: string | undefined;
        workstation?: string | undefined;
    }>, z.ZodObject<{
        type: z.ZodLiteral<"hawk">;
        authId: z.ZodDefault<z.ZodString>;
        authKey: z.ZodDefault<z.ZodString>;
        algorithm: z.ZodDefault<z.ZodEnum<["sha256", "sha1"]>>;
    }, "strip", z.ZodTypeAny, {
        type: "hawk";
        authId: string;
        authKey: string;
        algorithm: "sha256" | "sha1";
    }, {
        type: "hawk";
        authId?: string | undefined;
        authKey?: string | undefined;
        algorithm?: "sha256" | "sha1" | undefined;
    }>]>>;
    executionMode: z.ZodDefault<z.ZodEnum<["browser-direct", "backend-runner", "local-agent", "remote-runner", "cli"]>>;
}, "strip", z.ZodTypeAny, {
    iterationData: Record<string, string>;
    executionMode: "browser-direct" | "backend-runner" | "local-agent" | "remote-runner" | "cli";
    request: {
        id: string;
        workspaceId: string;
        collectionId: string;
        folderId: string | null;
        name: string;
        protocol: "http" | "graphql" | "websocket" | "sse" | "grpc";
        method: string;
        urlTemplate: string;
        queryParams: {
            value: string;
            id: string;
            key: string;
            enabled: boolean;
            description?: string | undefined;
        }[];
        headers: {
            value: string;
            id: string;
            key: string;
            enabled: boolean;
            description?: string | undefined;
        }[];
        auth: {
            type: "inherit";
        } | {
            type: "none";
        } | {
            type: "basic";
            username: string;
            password: string;
        } | {
            type: "bearer";
            token: string;
            prefix: string;
        } | {
            value: string;
            type: "apikey";
            key: string;
            in: "query" | "header";
        } | {
            type: "oauth2";
            grantType: "authorization_code_pkce" | "client_credentials";
            accessToken: string;
            tokenUrl: string;
            authorizationUrl: string;
            clientId: string;
            scope: string;
            headerPrefix: string;
            clientSecretRef?: string | undefined;
        } | {
            type: "awsv4";
            accessKeyId: string;
            secretAccessKey: string;
            sessionToken: string;
            region: string;
            service: string;
        } | {
            type: "oauth1";
            token: string;
            consumerKey: string;
            consumerSecret: string;
            tokenSecret: string;
        } | {
            type: "digest";
            username: string;
            password: string;
            challengeHeader: string;
        } | {
            type: "ntlm";
            username: string;
            password: string;
            domain: string;
            workstation: string;
        } | {
            type: "hawk";
            authId: string;
            authKey: string;
            algorithm: "sha256" | "sha1";
        };
        body: {
            mode: "none";
        } | {
            mode: "raw";
            raw: string;
            language: "text" | "json" | "xml" | "html" | "javascript";
        } | {
            entries: {
                value: string;
                id: string;
                key: string;
                enabled: boolean;
                description?: string | undefined;
            }[];
            mode: "urlencoded";
        } | {
            entries: ({
                value: string;
                id: string;
                key: string;
                enabled: boolean;
                fieldType: "text";
                description?: string | undefined;
                contentType?: string | undefined;
            } | {
                id: string;
                key: string;
                enabled: boolean;
                fieldType: "file";
                fileName: string;
                description?: string | undefined;
                filePath?: string | undefined;
                contentBase64?: string | undefined;
                mimeType?: string | undefined;
            })[];
            mode: "multipart";
        } | {
            fileName: string;
            mimeType: string;
            mode: "binary";
            filePath?: string | undefined;
            contentBase64?: string | undefined;
        } | {
            mode: "graphql";
            query: string;
            variables: string;
        };
        scripts: {
            preRequest: {
                code: string;
                approved: boolean;
                importedFrom?: string | undefined;
            };
            postResponse: {
                code: string;
                approved: boolean;
                importedFrom?: string | undefined;
            };
        };
        settings: {
            timeoutMs: number;
            followRedirects: boolean;
            maxRedirects: number;
            verifyTls: boolean;
            decompress: boolean;
            maxResponseBytes: number;
            preserveHeaderOrder: boolean;
            engine: "auto" | "undici" | "node-http";
            sendCookies: boolean;
            storeCookies: boolean;
            forwardAuthOnCrossOriginRedirect: boolean;
            retryCount?: number | undefined;
            retryDelayMs?: number | undefined;
        };
        documentation: string;
        sortOrder: number;
        version: number;
        createdAt?: string | undefined;
        updatedAt?: string | undefined;
    };
    environmentVariables: {
        value: string;
        id: string;
        key: string;
        enabled: boolean;
        isSecret: boolean;
        description?: string | undefined;
        secretRef?: string | undefined;
        localOverride?: string | undefined;
    }[];
    collectionVariables: {
        value: string;
        id: string;
        key: string;
        enabled: boolean;
        isSecret: boolean;
        description?: string | undefined;
        secretRef?: string | undefined;
        localOverride?: string | undefined;
    }[];
    globalVariables: {
        value: string;
        id: string;
        key: string;
        enabled: boolean;
        isSecret: boolean;
        description?: string | undefined;
        secretRef?: string | undefined;
        localOverride?: string | undefined;
    }[];
    environmentId?: string | undefined;
    inheritedAuth?: {
        type: "inherit";
    } | {
        type: "none";
    } | {
        type: "basic";
        username: string;
        password: string;
    } | {
        type: "bearer";
        token: string;
        prefix: string;
    } | {
        value: string;
        type: "apikey";
        key: string;
        in: "query" | "header";
    } | {
        type: "oauth2";
        grantType: "authorization_code_pkce" | "client_credentials";
        accessToken: string;
        tokenUrl: string;
        authorizationUrl: string;
        clientId: string;
        scope: string;
        headerPrefix: string;
        clientSecretRef?: string | undefined;
    } | {
        type: "awsv4";
        accessKeyId: string;
        secretAccessKey: string;
        sessionToken: string;
        region: string;
        service: string;
    } | {
        type: "oauth1";
        token: string;
        consumerKey: string;
        consumerSecret: string;
        tokenSecret: string;
    } | {
        type: "digest";
        username: string;
        password: string;
        challengeHeader: string;
    } | {
        type: "ntlm";
        username: string;
        password: string;
        domain: string;
        workstation: string;
    } | {
        type: "hawk";
        authId: string;
        authKey: string;
        algorithm: "sha256" | "sha1";
    } | undefined;
}, {
    request: {
        id: string;
        workspaceId: string;
        collectionId: string;
        name: string;
        folderId?: string | null | undefined;
        protocol?: "http" | "graphql" | "websocket" | "sse" | "grpc" | undefined;
        method?: string | undefined;
        urlTemplate?: string | undefined;
        queryParams?: {
            value: string;
            id: string;
            key: string;
            enabled?: boolean | undefined;
            description?: string | undefined;
        }[] | undefined;
        headers?: {
            value: string;
            id: string;
            key: string;
            enabled?: boolean | undefined;
            description?: string | undefined;
        }[] | undefined;
        auth?: {
            type: "inherit";
        } | {
            type: "none";
        } | {
            type: "basic";
            username?: string | undefined;
            password?: string | undefined;
        } | {
            type: "bearer";
            token?: string | undefined;
            prefix?: string | undefined;
        } | {
            type: "apikey";
            value?: string | undefined;
            key?: string | undefined;
            in?: "query" | "header" | undefined;
        } | {
            type: "oauth2";
            grantType?: "authorization_code_pkce" | "client_credentials" | undefined;
            accessToken?: string | undefined;
            tokenUrl?: string | undefined;
            authorizationUrl?: string | undefined;
            clientId?: string | undefined;
            clientSecretRef?: string | undefined;
            scope?: string | undefined;
            headerPrefix?: string | undefined;
        } | {
            type: "awsv4";
            accessKeyId?: string | undefined;
            secretAccessKey?: string | undefined;
            sessionToken?: string | undefined;
            region?: string | undefined;
            service?: string | undefined;
        } | {
            type: "oauth1";
            token?: string | undefined;
            consumerKey?: string | undefined;
            consumerSecret?: string | undefined;
            tokenSecret?: string | undefined;
        } | {
            type: "digest";
            username?: string | undefined;
            password?: string | undefined;
            challengeHeader?: string | undefined;
        } | {
            type: "ntlm";
            username?: string | undefined;
            password?: string | undefined;
            domain?: string | undefined;
            workstation?: string | undefined;
        } | {
            type: "hawk";
            authId?: string | undefined;
            authKey?: string | undefined;
            algorithm?: "sha256" | "sha1" | undefined;
        } | undefined;
        body?: {
            mode: "none";
        } | {
            mode: "raw";
            raw?: string | undefined;
            language?: "text" | "json" | "xml" | "html" | "javascript" | undefined;
        } | {
            mode: "urlencoded";
            entries?: {
                value: string;
                id: string;
                key: string;
                enabled?: boolean | undefined;
                description?: string | undefined;
            }[] | undefined;
        } | {
            mode: "multipart";
            entries?: ({
                value: string;
                id: string;
                key: string;
                fieldType: "text";
                enabled?: boolean | undefined;
                description?: string | undefined;
                contentType?: string | undefined;
            } | {
                id: string;
                key: string;
                fieldType: "file";
                fileName: string;
                enabled?: boolean | undefined;
                description?: string | undefined;
                filePath?: string | undefined;
                contentBase64?: string | undefined;
                mimeType?: string | undefined;
            })[] | undefined;
        } | {
            mode: "binary";
            fileName?: string | undefined;
            filePath?: string | undefined;
            contentBase64?: string | undefined;
            mimeType?: string | undefined;
        } | {
            mode: "graphql";
            query?: string | undefined;
            variables?: string | undefined;
        } | undefined;
        scripts?: {
            preRequest?: {
                code?: string | undefined;
                approved?: boolean | undefined;
                importedFrom?: string | undefined;
            } | undefined;
            postResponse?: {
                code?: string | undefined;
                approved?: boolean | undefined;
                importedFrom?: string | undefined;
            } | undefined;
        } | undefined;
        settings?: {
            timeoutMs?: number | undefined;
            followRedirects?: boolean | undefined;
            maxRedirects?: number | undefined;
            verifyTls?: boolean | undefined;
            decompress?: boolean | undefined;
            maxResponseBytes?: number | undefined;
            preserveHeaderOrder?: boolean | undefined;
            engine?: "auto" | "undici" | "node-http" | undefined;
            sendCookies?: boolean | undefined;
            storeCookies?: boolean | undefined;
            forwardAuthOnCrossOriginRedirect?: boolean | undefined;
            retryCount?: number | undefined;
            retryDelayMs?: number | undefined;
        } | undefined;
        documentation?: string | undefined;
        sortOrder?: number | undefined;
        version?: number | undefined;
        createdAt?: string | undefined;
        updatedAt?: string | undefined;
    };
    iterationData?: Record<string, string> | undefined;
    executionMode?: "browser-direct" | "backend-runner" | "local-agent" | "remote-runner" | "cli" | undefined;
    environmentId?: string | undefined;
    environmentVariables?: {
        id: string;
        key: string;
        value?: string | undefined;
        enabled?: boolean | undefined;
        description?: string | undefined;
        isSecret?: boolean | undefined;
        secretRef?: string | undefined;
        localOverride?: string | undefined;
    }[] | undefined;
    collectionVariables?: {
        id: string;
        key: string;
        value?: string | undefined;
        enabled?: boolean | undefined;
        description?: string | undefined;
        isSecret?: boolean | undefined;
        secretRef?: string | undefined;
        localOverride?: string | undefined;
    }[] | undefined;
    globalVariables?: {
        id: string;
        key: string;
        value?: string | undefined;
        enabled?: boolean | undefined;
        description?: string | undefined;
        isSecret?: boolean | undefined;
        secretRef?: string | undefined;
        localOverride?: string | undefined;
    }[] | undefined;
    inheritedAuth?: {
        type: "inherit";
    } | {
        type: "none";
    } | {
        type: "basic";
        username?: string | undefined;
        password?: string | undefined;
    } | {
        type: "bearer";
        token?: string | undefined;
        prefix?: string | undefined;
    } | {
        type: "apikey";
        value?: string | undefined;
        key?: string | undefined;
        in?: "query" | "header" | undefined;
    } | {
        type: "oauth2";
        grantType?: "authorization_code_pkce" | "client_credentials" | undefined;
        accessToken?: string | undefined;
        tokenUrl?: string | undefined;
        authorizationUrl?: string | undefined;
        clientId?: string | undefined;
        clientSecretRef?: string | undefined;
        scope?: string | undefined;
        headerPrefix?: string | undefined;
    } | {
        type: "awsv4";
        accessKeyId?: string | undefined;
        secretAccessKey?: string | undefined;
        sessionToken?: string | undefined;
        region?: string | undefined;
        service?: string | undefined;
    } | {
        type: "oauth1";
        token?: string | undefined;
        consumerKey?: string | undefined;
        consumerSecret?: string | undefined;
        tokenSecret?: string | undefined;
    } | {
        type: "digest";
        username?: string | undefined;
        password?: string | undefined;
        challengeHeader?: string | undefined;
    } | {
        type: "ntlm";
        username?: string | undefined;
        password?: string | undefined;
        domain?: string | undefined;
        workstation?: string | undefined;
    } | {
        type: "hawk";
        authId?: string | undefined;
        authKey?: string | undefined;
        algorithm?: "sha256" | "sha1" | undefined;
    } | undefined;
}>;
export type ExecuteRequestPayload = z.infer<typeof ExecuteRequestPayloadSchema>;
export interface SecretProvider {
    getSecret(secretRef: string): Promise<string | null>;
    setSecret(secretRef: string, value: string): Promise<void>;
    deleteSecret(secretRef: string): Promise<void>;
}
export interface ExecutionContext {
    runId: string;
    request: RequestDefinition;
    resolvedUrl: string;
    resolvedHeaders: Array<{
        key: string;
        value: string;
    }>;
    resolvedQueryParams: Array<{
        key: string;
        value: string;
    }>;
    resolvedAuth?: AuthConfig;
    secretValues: string[];
    executionMode: ExecutionMode;
    signal: AbortSignal;
    secretProvider?: SecretProvider;
    onEvent?: (event: ExecutionEvent) => void;
}
export interface ProtocolAdapter {
    readonly protocols: ReadonlyArray<string>;
    execute(context: ExecutionContext): Promise<RunResult>;
}
export declare const SyncEntityTypeSchema: z.ZodEnum<["workspace", "collection", "folder", "request", "environment", "example"]>;
export declare const SyncOperationSchema: z.ZodObject<{
    operationId: z.ZodString;
    idempotencyKey: z.ZodString;
    entityType: z.ZodEnum<["workspace", "collection", "folder", "request", "environment", "example"]>;
    entityId: z.ZodString;
    action: z.ZodEnum<["create", "update", "delete"]>;
    baseRevision: z.ZodNumber;
    payload: z.ZodRecord<z.ZodString, z.ZodUnknown>;
    timestamp: z.ZodString;
}, "strip", z.ZodTypeAny, {
    timestamp: string;
    operationId: string;
    idempotencyKey: string;
    entityType: "collection" | "environment" | "request" | "workspace" | "folder" | "example";
    entityId: string;
    action: "create" | "update" | "delete";
    baseRevision: number;
    payload: Record<string, unknown>;
}, {
    timestamp: string;
    operationId: string;
    idempotencyKey: string;
    entityType: "collection" | "environment" | "request" | "workspace" | "folder" | "example";
    entityId: string;
    action: "create" | "update" | "delete";
    baseRevision: number;
    payload: Record<string, unknown>;
}>;
export type SyncOperation = z.infer<typeof SyncOperationSchema>;
