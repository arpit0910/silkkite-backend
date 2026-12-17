import { z } from 'zod';
export declare const RoleSchema: z.ZodEnum<{
    OWNER: "OWNER";
    ADMIN: "ADMIN";
    EDITOR: "EDITOR";
    TESTER: "TESTER";
    VIEWER: "VIEWER";
}>;
export type Role = z.infer<typeof RoleSchema>;
export declare const ProtocolSchema: z.ZodEnum<{
    http: "http";
    graphql: "graphql";
    websocket: "websocket";
    sse: "sse";
    grpc: "grpc";
}>;
export type Protocol = z.infer<typeof ProtocolSchema>;
export declare const KeyValueEntrySchema: z.ZodObject<{
    id: z.ZodString;
    key: z.ZodString;
    value: z.ZodString;
    enabled: z.ZodDefault<z.ZodBoolean>;
    description: z.ZodOptional<z.ZodString>;
}, z.core.$strip>;
export type KeyValueEntry = z.infer<typeof KeyValueEntrySchema>;
export declare const MultipartFieldSchema: z.ZodDiscriminatedUnion<[z.ZodObject<{
    id: z.ZodString;
    fieldType: z.ZodLiteral<"text">;
    key: z.ZodString;
    value: z.ZodString;
    enabled: z.ZodDefault<z.ZodBoolean>;
    contentType: z.ZodOptional<z.ZodString>;
    description: z.ZodOptional<z.ZodString>;
}, z.core.$strip>, z.ZodObject<{
    id: z.ZodString;
    fieldType: z.ZodLiteral<"file">;
    key: z.ZodString;
    fileName: z.ZodString;
    filePath: z.ZodOptional<z.ZodString>;
    contentBase64: z.ZodOptional<z.ZodString>;
    mimeType: z.ZodOptional<z.ZodString>;
    enabled: z.ZodDefault<z.ZodBoolean>;
    description: z.ZodOptional<z.ZodString>;
}, z.core.$strip>], "fieldType">;
export type MultipartField = z.infer<typeof MultipartFieldSchema>;
export declare const RawLanguageSchema: z.ZodEnum<{
    text: "text";
    json: "json";
    xml: "xml";
    html: "html";
    javascript: "javascript";
}>;
export type RawLanguage = z.infer<typeof RawLanguageSchema>;
export declare const BodyConfigSchema: z.ZodDiscriminatedUnion<[z.ZodObject<{
    mode: z.ZodLiteral<"none">;
}, z.core.$strip>, z.ZodObject<{
    mode: z.ZodLiteral<"raw">;
    language: z.ZodDefault<z.ZodEnum<{
        text: "text";
        json: "json";
        xml: "xml";
        html: "html";
        javascript: "javascript";
    }>>;
    raw: z.ZodDefault<z.ZodString>;
}, z.core.$strip>, z.ZodObject<{
    mode: z.ZodLiteral<"urlencoded">;
    entries: z.ZodDefault<z.ZodArray<z.ZodObject<{
        id: z.ZodString;
        key: z.ZodString;
        value: z.ZodString;
        enabled: z.ZodDefault<z.ZodBoolean>;
        description: z.ZodOptional<z.ZodString>;
    }, z.core.$strip>>>;
}, z.core.$strip>, z.ZodObject<{
    mode: z.ZodLiteral<"multipart">;
    entries: z.ZodDefault<z.ZodArray<z.ZodDiscriminatedUnion<[z.ZodObject<{
        id: z.ZodString;
        fieldType: z.ZodLiteral<"text">;
        key: z.ZodString;
        value: z.ZodString;
        enabled: z.ZodDefault<z.ZodBoolean>;
        contentType: z.ZodOptional<z.ZodString>;
        description: z.ZodOptional<z.ZodString>;
    }, z.core.$strip>, z.ZodObject<{
        id: z.ZodString;
        fieldType: z.ZodLiteral<"file">;
        key: z.ZodString;
        fileName: z.ZodString;
        filePath: z.ZodOptional<z.ZodString>;
        contentBase64: z.ZodOptional<z.ZodString>;
        mimeType: z.ZodOptional<z.ZodString>;
        enabled: z.ZodDefault<z.ZodBoolean>;
        description: z.ZodOptional<z.ZodString>;
    }, z.core.$strip>], "fieldType">>>;
}, z.core.$strip>, z.ZodObject<{
    mode: z.ZodLiteral<"binary">;
    fileName: z.ZodDefault<z.ZodString>;
    filePath: z.ZodOptional<z.ZodString>;
    contentBase64: z.ZodOptional<z.ZodString>;
    mimeType: z.ZodDefault<z.ZodString>;
}, z.core.$strip>, z.ZodObject<{
    mode: z.ZodLiteral<"graphql">;
    query: z.ZodDefault<z.ZodString>;
    variables: z.ZodDefault<z.ZodString>;
}, z.core.$strip>], "mode">;
export type BodyConfig = z.infer<typeof BodyConfigSchema>;
export declare const AuthConfigSchema: z.ZodDiscriminatedUnion<[z.ZodObject<{
    type: z.ZodLiteral<"inherit">;
}, z.core.$strip>, z.ZodObject<{
    type: z.ZodLiteral<"none">;
}, z.core.$strip>, z.ZodObject<{
    type: z.ZodLiteral<"basic">;
    username: z.ZodDefault<z.ZodString>;
    password: z.ZodDefault<z.ZodString>;
}, z.core.$strip>, z.ZodObject<{
    type: z.ZodLiteral<"bearer">;
    token: z.ZodDefault<z.ZodString>;
    prefix: z.ZodDefault<z.ZodString>;
}, z.core.$strip>, z.ZodObject<{
    type: z.ZodLiteral<"apikey">;
    key: z.ZodDefault<z.ZodString>;
    value: z.ZodDefault<z.ZodString>;
    in: z.ZodDefault<z.ZodEnum<{
        query: "query";
        header: "header";
    }>>;
}, z.core.$strip>, z.ZodObject<{
    type: z.ZodLiteral<"oauth2">;
    grantType: z.ZodDefault<z.ZodEnum<{
        authorization_code_pkce: "authorization_code_pkce";
        client_credentials: "client_credentials";
    }>>;
    accessToken: z.ZodDefault<z.ZodString>;
    tokenUrl: z.ZodDefault<z.ZodString>;
    authorizationUrl: z.ZodDefault<z.ZodString>;
    clientId: z.ZodDefault<z.ZodString>;
    clientSecretRef: z.ZodOptional<z.ZodString>;
    scope: z.ZodDefault<z.ZodString>;
    headerPrefix: z.ZodDefault<z.ZodString>;
}, z.core.$strip>, z.ZodObject<{
    type: z.ZodLiteral<"awsv4">;
    accessKeyId: z.ZodDefault<z.ZodString>;
    secretAccessKey: z.ZodDefault<z.ZodString>;
    sessionToken: z.ZodDefault<z.ZodString>;
    region: z.ZodDefault<z.ZodString>;
    service: z.ZodDefault<z.ZodString>;
}, z.core.$strip>, z.ZodObject<{
    type: z.ZodLiteral<"oauth1">;
    consumerKey: z.ZodDefault<z.ZodString>;
    consumerSecret: z.ZodDefault<z.ZodString>;
    token: z.ZodDefault<z.ZodString>;
    tokenSecret: z.ZodDefault<z.ZodString>;
}, z.core.$strip>, z.ZodObject<{
    type: z.ZodLiteral<"digest">;
    username: z.ZodDefault<z.ZodString>;
    password: z.ZodDefault<z.ZodString>;
    challengeHeader: z.ZodDefault<z.ZodString>;
}, z.core.$strip>, z.ZodObject<{
    type: z.ZodLiteral<"ntlm">;
    username: z.ZodDefault<z.ZodString>;
    password: z.ZodDefault<z.ZodString>;
    domain: z.ZodDefault<z.ZodString>;
    workstation: z.ZodDefault<z.ZodString>;
}, z.core.$strip>, z.ZodObject<{
    type: z.ZodLiteral<"hawk">;
    authId: z.ZodDefault<z.ZodString>;
    authKey: z.ZodDefault<z.ZodString>;
    algorithm: z.ZodDefault<z.ZodEnum<{
        sha256: "sha256";
        sha1: "sha1";
    }>>;
}, z.core.$strip>], "type">;
export type AuthConfig = z.infer<typeof AuthConfigSchema>;
export declare const ScriptBlockSchema: z.ZodObject<{
    code: z.ZodDefault<z.ZodString>;
    approved: z.ZodDefault<z.ZodBoolean>;
    importedFrom: z.ZodOptional<z.ZodString>;
}, z.core.$strip>;
export declare const RequestScriptsSchema: z.ZodObject<{
    preRequest: z.ZodDefault<z.ZodObject<{
        code: z.ZodDefault<z.ZodString>;
        approved: z.ZodDefault<z.ZodBoolean>;
        importedFrom: z.ZodOptional<z.ZodString>;
    }, z.core.$strip>>;
    postResponse: z.ZodDefault<z.ZodObject<{
        code: z.ZodDefault<z.ZodString>;
        approved: z.ZodDefault<z.ZodBoolean>;
        importedFrom: z.ZodOptional<z.ZodString>;
    }, z.core.$strip>>;
}, z.core.$strip>;
export declare const RequestSettingsSchema: z.ZodObject<{
    timeoutMs: z.ZodDefault<z.ZodNumber>;
    followRedirects: z.ZodDefault<z.ZodBoolean>;
    maxRedirects: z.ZodDefault<z.ZodNumber>;
    verifyTls: z.ZodDefault<z.ZodBoolean>;
    decompress: z.ZodDefault<z.ZodBoolean>;
    maxResponseBytes: z.ZodDefault<z.ZodNumber>;
    preserveHeaderOrder: z.ZodDefault<z.ZodBoolean>;
    engine: z.ZodDefault<z.ZodEnum<{
        auto: "auto";
        undici: "undici";
        "node-http": "node-http";
    }>>;
    sendCookies: z.ZodDefault<z.ZodBoolean>;
    storeCookies: z.ZodDefault<z.ZodBoolean>;
    forwardAuthOnCrossOriginRedirect: z.ZodDefault<z.ZodBoolean>;
    retryCount: z.ZodOptional<z.ZodNumber>;
    retryDelayMs: z.ZodOptional<z.ZodNumber>;
}, z.core.$strip>;
export declare const RequestDefinitionSchema: z.ZodObject<{
    id: z.ZodString;
    workspaceId: z.ZodString;
    collectionId: z.ZodDefault<z.ZodNullable<z.ZodString>>;
    folderId: z.ZodDefault<z.ZodNullable<z.ZodString>>;
    name: z.ZodString;
    protocol: z.ZodDefault<z.ZodEnum<{
        http: "http";
        graphql: "graphql";
        websocket: "websocket";
        sse: "sse";
        grpc: "grpc";
    }>>;
    method: z.ZodDefault<z.ZodString>;
    urlTemplate: z.ZodDefault<z.ZodString>;
    queryParams: z.ZodDefault<z.ZodArray<z.ZodObject<{
        id: z.ZodString;
        key: z.ZodString;
        value: z.ZodString;
        enabled: z.ZodDefault<z.ZodBoolean>;
        description: z.ZodOptional<z.ZodString>;
    }, z.core.$strip>>>;
    headers: z.ZodDefault<z.ZodArray<z.ZodObject<{
        id: z.ZodString;
        key: z.ZodString;
        value: z.ZodString;
        enabled: z.ZodDefault<z.ZodBoolean>;
        description: z.ZodOptional<z.ZodString>;
    }, z.core.$strip>>>;
    auth: z.ZodDefault<z.ZodDiscriminatedUnion<[z.ZodObject<{
        type: z.ZodLiteral<"inherit">;
    }, z.core.$strip>, z.ZodObject<{
        type: z.ZodLiteral<"none">;
    }, z.core.$strip>, z.ZodObject<{
        type: z.ZodLiteral<"basic">;
        username: z.ZodDefault<z.ZodString>;
        password: z.ZodDefault<z.ZodString>;
    }, z.core.$strip>, z.ZodObject<{
        type: z.ZodLiteral<"bearer">;
        token: z.ZodDefault<z.ZodString>;
        prefix: z.ZodDefault<z.ZodString>;
    }, z.core.$strip>, z.ZodObject<{
        type: z.ZodLiteral<"apikey">;
        key: z.ZodDefault<z.ZodString>;
        value: z.ZodDefault<z.ZodString>;
        in: z.ZodDefault<z.ZodEnum<{
            query: "query";
            header: "header";
        }>>;
    }, z.core.$strip>, z.ZodObject<{
        type: z.ZodLiteral<"oauth2">;
        grantType: z.ZodDefault<z.ZodEnum<{
            authorization_code_pkce: "authorization_code_pkce";
            client_credentials: "client_credentials";
        }>>;
        accessToken: z.ZodDefault<z.ZodString>;
        tokenUrl: z.ZodDefault<z.ZodString>;
        authorizationUrl: z.ZodDefault<z.ZodString>;
        clientId: z.ZodDefault<z.ZodString>;
        clientSecretRef: z.ZodOptional<z.ZodString>;
        scope: z.ZodDefault<z.ZodString>;
        headerPrefix: z.ZodDefault<z.ZodString>;
    }, z.core.$strip>, z.ZodObject<{
        type: z.ZodLiteral<"awsv4">;
        accessKeyId: z.ZodDefault<z.ZodString>;
        secretAccessKey: z.ZodDefault<z.ZodString>;
        sessionToken: z.ZodDefault<z.ZodString>;
        region: z.ZodDefault<z.ZodString>;
        service: z.ZodDefault<z.ZodString>;
    }, z.core.$strip>, z.ZodObject<{
        type: z.ZodLiteral<"oauth1">;
        consumerKey: z.ZodDefault<z.ZodString>;
        consumerSecret: z.ZodDefault<z.ZodString>;
        token: z.ZodDefault<z.ZodString>;
        tokenSecret: z.ZodDefault<z.ZodString>;
    }, z.core.$strip>, z.ZodObject<{
        type: z.ZodLiteral<"digest">;
        username: z.ZodDefault<z.ZodString>;
        password: z.ZodDefault<z.ZodString>;
        challengeHeader: z.ZodDefault<z.ZodString>;
    }, z.core.$strip>, z.ZodObject<{
        type: z.ZodLiteral<"ntlm">;
        username: z.ZodDefault<z.ZodString>;
        password: z.ZodDefault<z.ZodString>;
        domain: z.ZodDefault<z.ZodString>;
        workstation: z.ZodDefault<z.ZodString>;
    }, z.core.$strip>, z.ZodObject<{
        type: z.ZodLiteral<"hawk">;
        authId: z.ZodDefault<z.ZodString>;
        authKey: z.ZodDefault<z.ZodString>;
        algorithm: z.ZodDefault<z.ZodEnum<{
            sha256: "sha256";
            sha1: "sha1";
        }>>;
    }, z.core.$strip>], "type">>;
    body: z.ZodDefault<z.ZodDiscriminatedUnion<[z.ZodObject<{
        mode: z.ZodLiteral<"none">;
    }, z.core.$strip>, z.ZodObject<{
        mode: z.ZodLiteral<"raw">;
        language: z.ZodDefault<z.ZodEnum<{
            text: "text";
            json: "json";
            xml: "xml";
            html: "html";
            javascript: "javascript";
        }>>;
        raw: z.ZodDefault<z.ZodString>;
    }, z.core.$strip>, z.ZodObject<{
        mode: z.ZodLiteral<"urlencoded">;
        entries: z.ZodDefault<z.ZodArray<z.ZodObject<{
            id: z.ZodString;
            key: z.ZodString;
            value: z.ZodString;
            enabled: z.ZodDefault<z.ZodBoolean>;
            description: z.ZodOptional<z.ZodString>;
        }, z.core.$strip>>>;
    }, z.core.$strip>, z.ZodObject<{
        mode: z.ZodLiteral<"multipart">;
        entries: z.ZodDefault<z.ZodArray<z.ZodDiscriminatedUnion<[z.ZodObject<{
            id: z.ZodString;
            fieldType: z.ZodLiteral<"text">;
            key: z.ZodString;
            value: z.ZodString;
            enabled: z.ZodDefault<z.ZodBoolean>;
            contentType: z.ZodOptional<z.ZodString>;
            description: z.ZodOptional<z.ZodString>;
        }, z.core.$strip>, z.ZodObject<{
            id: z.ZodString;
            fieldType: z.ZodLiteral<"file">;
            key: z.ZodString;
            fileName: z.ZodString;
            filePath: z.ZodOptional<z.ZodString>;
            contentBase64: z.ZodOptional<z.ZodString>;
            mimeType: z.ZodOptional<z.ZodString>;
            enabled: z.ZodDefault<z.ZodBoolean>;
            description: z.ZodOptional<z.ZodString>;
        }, z.core.$strip>], "fieldType">>>;
    }, z.core.$strip>, z.ZodObject<{
        mode: z.ZodLiteral<"binary">;
        fileName: z.ZodDefault<z.ZodString>;
        filePath: z.ZodOptional<z.ZodString>;
        contentBase64: z.ZodOptional<z.ZodString>;
        mimeType: z.ZodDefault<z.ZodString>;
    }, z.core.$strip>, z.ZodObject<{
        mode: z.ZodLiteral<"graphql">;
        query: z.ZodDefault<z.ZodString>;
        variables: z.ZodDefault<z.ZodString>;
    }, z.core.$strip>], "mode">>;
    scripts: z.ZodDefault<z.ZodObject<{
        preRequest: z.ZodDefault<z.ZodObject<{
            code: z.ZodDefault<z.ZodString>;
            approved: z.ZodDefault<z.ZodBoolean>;
            importedFrom: z.ZodOptional<z.ZodString>;
        }, z.core.$strip>>;
        postResponse: z.ZodDefault<z.ZodObject<{
            code: z.ZodDefault<z.ZodString>;
            approved: z.ZodDefault<z.ZodBoolean>;
            importedFrom: z.ZodOptional<z.ZodString>;
        }, z.core.$strip>>;
    }, z.core.$strip>>;
    settings: z.ZodPrefault<z.ZodObject<{
        timeoutMs: z.ZodDefault<z.ZodNumber>;
        followRedirects: z.ZodDefault<z.ZodBoolean>;
        maxRedirects: z.ZodDefault<z.ZodNumber>;
        verifyTls: z.ZodDefault<z.ZodBoolean>;
        decompress: z.ZodDefault<z.ZodBoolean>;
        maxResponseBytes: z.ZodDefault<z.ZodNumber>;
        preserveHeaderOrder: z.ZodDefault<z.ZodBoolean>;
        engine: z.ZodDefault<z.ZodEnum<{
            auto: "auto";
            undici: "undici";
            "node-http": "node-http";
        }>>;
        sendCookies: z.ZodDefault<z.ZodBoolean>;
        storeCookies: z.ZodDefault<z.ZodBoolean>;
        forwardAuthOnCrossOriginRedirect: z.ZodDefault<z.ZodBoolean>;
        retryCount: z.ZodOptional<z.ZodNumber>;
        retryDelayMs: z.ZodOptional<z.ZodNumber>;
    }, z.core.$strip>>;
    documentation: z.ZodDefault<z.ZodString>;
    sortOrder: z.ZodDefault<z.ZodNumber>;
    version: z.ZodDefault<z.ZodNumber>;
    createdAt: z.ZodOptional<z.ZodString>;
    updatedAt: z.ZodOptional<z.ZodString>;
}, z.core.$strip>;
export type RequestDefinition = z.infer<typeof RequestDefinitionSchema>;
export declare const FolderSchema: z.ZodObject<{
    id: z.ZodString;
    workspaceId: z.ZodString;
    collectionId: z.ZodString;
    parentFolderId: z.ZodDefault<z.ZodNullable<z.ZodString>>;
    name: z.ZodString;
    description: z.ZodDefault<z.ZodString>;
    auth: z.ZodDefault<z.ZodDiscriminatedUnion<[z.ZodObject<{
        type: z.ZodLiteral<"inherit">;
    }, z.core.$strip>, z.ZodObject<{
        type: z.ZodLiteral<"none">;
    }, z.core.$strip>, z.ZodObject<{
        type: z.ZodLiteral<"basic">;
        username: z.ZodDefault<z.ZodString>;
        password: z.ZodDefault<z.ZodString>;
    }, z.core.$strip>, z.ZodObject<{
        type: z.ZodLiteral<"bearer">;
        token: z.ZodDefault<z.ZodString>;
        prefix: z.ZodDefault<z.ZodString>;
    }, z.core.$strip>, z.ZodObject<{
        type: z.ZodLiteral<"apikey">;
        key: z.ZodDefault<z.ZodString>;
        value: z.ZodDefault<z.ZodString>;
        in: z.ZodDefault<z.ZodEnum<{
            query: "query";
            header: "header";
        }>>;
    }, z.core.$strip>, z.ZodObject<{
        type: z.ZodLiteral<"oauth2">;
        grantType: z.ZodDefault<z.ZodEnum<{
            authorization_code_pkce: "authorization_code_pkce";
            client_credentials: "client_credentials";
        }>>;
        accessToken: z.ZodDefault<z.ZodString>;
        tokenUrl: z.ZodDefault<z.ZodString>;
        authorizationUrl: z.ZodDefault<z.ZodString>;
        clientId: z.ZodDefault<z.ZodString>;
        clientSecretRef: z.ZodOptional<z.ZodString>;
        scope: z.ZodDefault<z.ZodString>;
        headerPrefix: z.ZodDefault<z.ZodString>;
    }, z.core.$strip>, z.ZodObject<{
        type: z.ZodLiteral<"awsv4">;
        accessKeyId: z.ZodDefault<z.ZodString>;
        secretAccessKey: z.ZodDefault<z.ZodString>;
        sessionToken: z.ZodDefault<z.ZodString>;
        region: z.ZodDefault<z.ZodString>;
        service: z.ZodDefault<z.ZodString>;
    }, z.core.$strip>, z.ZodObject<{
        type: z.ZodLiteral<"oauth1">;
        consumerKey: z.ZodDefault<z.ZodString>;
        consumerSecret: z.ZodDefault<z.ZodString>;
        token: z.ZodDefault<z.ZodString>;
        tokenSecret: z.ZodDefault<z.ZodString>;
    }, z.core.$strip>, z.ZodObject<{
        type: z.ZodLiteral<"digest">;
        username: z.ZodDefault<z.ZodString>;
        password: z.ZodDefault<z.ZodString>;
        challengeHeader: z.ZodDefault<z.ZodString>;
    }, z.core.$strip>, z.ZodObject<{
        type: z.ZodLiteral<"ntlm">;
        username: z.ZodDefault<z.ZodString>;
        password: z.ZodDefault<z.ZodString>;
        domain: z.ZodDefault<z.ZodString>;
        workstation: z.ZodDefault<z.ZodString>;
    }, z.core.$strip>, z.ZodObject<{
        type: z.ZodLiteral<"hawk">;
        authId: z.ZodDefault<z.ZodString>;
        authKey: z.ZodDefault<z.ZodString>;
        algorithm: z.ZodDefault<z.ZodEnum<{
            sha256: "sha256";
            sha1: "sha1";
        }>>;
    }, z.core.$strip>], "type">>;
    scripts: z.ZodDefault<z.ZodObject<{
        preRequest: z.ZodDefault<z.ZodObject<{
            code: z.ZodDefault<z.ZodString>;
            approved: z.ZodDefault<z.ZodBoolean>;
            importedFrom: z.ZodOptional<z.ZodString>;
        }, z.core.$strip>>;
        postResponse: z.ZodDefault<z.ZodObject<{
            code: z.ZodDefault<z.ZodString>;
            approved: z.ZodDefault<z.ZodBoolean>;
            importedFrom: z.ZodOptional<z.ZodString>;
        }, z.core.$strip>>;
    }, z.core.$strip>>;
    sortOrder: z.ZodDefault<z.ZodNumber>;
    version: z.ZodDefault<z.ZodNumber>;
    createdAt: z.ZodOptional<z.ZodString>;
    updatedAt: z.ZodOptional<z.ZodString>;
}, z.core.$strip>;
export type Folder = z.infer<typeof FolderSchema>;
export declare const CollectionSchema: z.ZodObject<{
    id: z.ZodString;
    workspaceId: z.ZodString;
    name: z.ZodString;
    description: z.ZodDefault<z.ZodString>;
    auth: z.ZodDefault<z.ZodDiscriminatedUnion<[z.ZodObject<{
        type: z.ZodLiteral<"inherit">;
    }, z.core.$strip>, z.ZodObject<{
        type: z.ZodLiteral<"none">;
    }, z.core.$strip>, z.ZodObject<{
        type: z.ZodLiteral<"basic">;
        username: z.ZodDefault<z.ZodString>;
        password: z.ZodDefault<z.ZodString>;
    }, z.core.$strip>, z.ZodObject<{
        type: z.ZodLiteral<"bearer">;
        token: z.ZodDefault<z.ZodString>;
        prefix: z.ZodDefault<z.ZodString>;
    }, z.core.$strip>, z.ZodObject<{
        type: z.ZodLiteral<"apikey">;
        key: z.ZodDefault<z.ZodString>;
        value: z.ZodDefault<z.ZodString>;
        in: z.ZodDefault<z.ZodEnum<{
            query: "query";
            header: "header";
        }>>;
    }, z.core.$strip>, z.ZodObject<{
        type: z.ZodLiteral<"oauth2">;
        grantType: z.ZodDefault<z.ZodEnum<{
            authorization_code_pkce: "authorization_code_pkce";
            client_credentials: "client_credentials";
        }>>;
        accessToken: z.ZodDefault<z.ZodString>;
        tokenUrl: z.ZodDefault<z.ZodString>;
        authorizationUrl: z.ZodDefault<z.ZodString>;
        clientId: z.ZodDefault<z.ZodString>;
        clientSecretRef: z.ZodOptional<z.ZodString>;
        scope: z.ZodDefault<z.ZodString>;
        headerPrefix: z.ZodDefault<z.ZodString>;
    }, z.core.$strip>, z.ZodObject<{
        type: z.ZodLiteral<"awsv4">;
        accessKeyId: z.ZodDefault<z.ZodString>;
        secretAccessKey: z.ZodDefault<z.ZodString>;
        sessionToken: z.ZodDefault<z.ZodString>;
        region: z.ZodDefault<z.ZodString>;
        service: z.ZodDefault<z.ZodString>;
    }, z.core.$strip>, z.ZodObject<{
        type: z.ZodLiteral<"oauth1">;
        consumerKey: z.ZodDefault<z.ZodString>;
        consumerSecret: z.ZodDefault<z.ZodString>;
        token: z.ZodDefault<z.ZodString>;
        tokenSecret: z.ZodDefault<z.ZodString>;
    }, z.core.$strip>, z.ZodObject<{
        type: z.ZodLiteral<"digest">;
        username: z.ZodDefault<z.ZodString>;
        password: z.ZodDefault<z.ZodString>;
        challengeHeader: z.ZodDefault<z.ZodString>;
    }, z.core.$strip>, z.ZodObject<{
        type: z.ZodLiteral<"ntlm">;
        username: z.ZodDefault<z.ZodString>;
        password: z.ZodDefault<z.ZodString>;
        domain: z.ZodDefault<z.ZodString>;
        workstation: z.ZodDefault<z.ZodString>;
    }, z.core.$strip>, z.ZodObject<{
        type: z.ZodLiteral<"hawk">;
        authId: z.ZodDefault<z.ZodString>;
        authKey: z.ZodDefault<z.ZodString>;
        algorithm: z.ZodDefault<z.ZodEnum<{
            sha256: "sha256";
            sha1: "sha1";
        }>>;
    }, z.core.$strip>], "type">>;
    scripts: z.ZodDefault<z.ZodObject<{
        preRequest: z.ZodDefault<z.ZodObject<{
            code: z.ZodDefault<z.ZodString>;
            approved: z.ZodDefault<z.ZodBoolean>;
            importedFrom: z.ZodOptional<z.ZodString>;
        }, z.core.$strip>>;
        postResponse: z.ZodDefault<z.ZodObject<{
            code: z.ZodDefault<z.ZodString>;
            approved: z.ZodDefault<z.ZodBoolean>;
            importedFrom: z.ZodOptional<z.ZodString>;
        }, z.core.$strip>>;
    }, z.core.$strip>>;
    variables: z.ZodDefault<z.ZodArray<z.ZodObject<{
        id: z.ZodString;
        key: z.ZodString;
        value: z.ZodString;
        enabled: z.ZodDefault<z.ZodBoolean>;
        isSecret: z.ZodDefault<z.ZodBoolean>;
        secretRef: z.ZodOptional<z.ZodString>;
    }, z.core.$strip>>>;
    sortOrder: z.ZodDefault<z.ZodNumber>;
    version: z.ZodDefault<z.ZodNumber>;
    createdAt: z.ZodOptional<z.ZodString>;
    updatedAt: z.ZodOptional<z.ZodString>;
}, z.core.$strip>;
export type Collection = z.infer<typeof CollectionSchema>;
export declare const VariableScopeSchema: z.ZodEnum<{
    global: "global";
    collection: "collection";
    environment: "environment";
    iterationData: "iterationData";
    localRuntime: "localRuntime";
}>;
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
}, z.core.$strip>;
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
    }, z.core.$strip>>>;
    isActive: z.ZodDefault<z.ZodBoolean>;
    version: z.ZodDefault<z.ZodNumber>;
    createdAt: z.ZodOptional<z.ZodString>;
    updatedAt: z.ZodOptional<z.ZodString>;
}, z.core.$strip>;
export type Environment = z.infer<typeof EnvironmentSchema>;
export declare const WorkspaceSchema: z.ZodObject<{
    id: z.ZodString;
    organisationId: z.ZodString;
    projectId: z.ZodString;
    name: z.ZodString;
    visibility: z.ZodDefault<z.ZodEnum<{
        private: "private";
        team: "team";
        organisation: "organisation";
    }>>;
    defaultAuth: z.ZodDefault<z.ZodDiscriminatedUnion<[z.ZodObject<{
        type: z.ZodLiteral<"inherit">;
    }, z.core.$strip>, z.ZodObject<{
        type: z.ZodLiteral<"none">;
    }, z.core.$strip>, z.ZodObject<{
        type: z.ZodLiteral<"basic">;
        username: z.ZodDefault<z.ZodString>;
        password: z.ZodDefault<z.ZodString>;
    }, z.core.$strip>, z.ZodObject<{
        type: z.ZodLiteral<"bearer">;
        token: z.ZodDefault<z.ZodString>;
        prefix: z.ZodDefault<z.ZodString>;
    }, z.core.$strip>, z.ZodObject<{
        type: z.ZodLiteral<"apikey">;
        key: z.ZodDefault<z.ZodString>;
        value: z.ZodDefault<z.ZodString>;
        in: z.ZodDefault<z.ZodEnum<{
            query: "query";
            header: "header";
        }>>;
    }, z.core.$strip>, z.ZodObject<{
        type: z.ZodLiteral<"oauth2">;
        grantType: z.ZodDefault<z.ZodEnum<{
            authorization_code_pkce: "authorization_code_pkce";
            client_credentials: "client_credentials";
        }>>;
        accessToken: z.ZodDefault<z.ZodString>;
        tokenUrl: z.ZodDefault<z.ZodString>;
        authorizationUrl: z.ZodDefault<z.ZodString>;
        clientId: z.ZodDefault<z.ZodString>;
        clientSecretRef: z.ZodOptional<z.ZodString>;
        scope: z.ZodDefault<z.ZodString>;
        headerPrefix: z.ZodDefault<z.ZodString>;
    }, z.core.$strip>, z.ZodObject<{
        type: z.ZodLiteral<"awsv4">;
        accessKeyId: z.ZodDefault<z.ZodString>;
        secretAccessKey: z.ZodDefault<z.ZodString>;
        sessionToken: z.ZodDefault<z.ZodString>;
        region: z.ZodDefault<z.ZodString>;
        service: z.ZodDefault<z.ZodString>;
    }, z.core.$strip>, z.ZodObject<{
        type: z.ZodLiteral<"oauth1">;
        consumerKey: z.ZodDefault<z.ZodString>;
        consumerSecret: z.ZodDefault<z.ZodString>;
        token: z.ZodDefault<z.ZodString>;
        tokenSecret: z.ZodDefault<z.ZodString>;
    }, z.core.$strip>, z.ZodObject<{
        type: z.ZodLiteral<"digest">;
        username: z.ZodDefault<z.ZodString>;
        password: z.ZodDefault<z.ZodString>;
        challengeHeader: z.ZodDefault<z.ZodString>;
    }, z.core.$strip>, z.ZodObject<{
        type: z.ZodLiteral<"ntlm">;
        username: z.ZodDefault<z.ZodString>;
        password: z.ZodDefault<z.ZodString>;
        domain: z.ZodDefault<z.ZodString>;
        workstation: z.ZodDefault<z.ZodString>;
    }, z.core.$strip>, z.ZodObject<{
        type: z.ZodLiteral<"hawk">;
        authId: z.ZodDefault<z.ZodString>;
        authKey: z.ZodDefault<z.ZodString>;
        algorithm: z.ZodDefault<z.ZodEnum<{
            sha256: "sha256";
            sha1: "sha1";
        }>>;
    }, z.core.$strip>], "type">>;
    version: z.ZodDefault<z.ZodNumber>;
    createdAt: z.ZodOptional<z.ZodString>;
    updatedAt: z.ZodOptional<z.ZodString>;
}, z.core.$strip>;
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
    }, z.core.$strip>>>;
    body: z.ZodDefault<z.ZodString>;
    version: z.ZodDefault<z.ZodNumber>;
    createdAt: z.ZodOptional<z.ZodString>;
}, z.core.$strip>;
export type SavedExample = z.infer<typeof SavedExampleSchema>;
export declare const ExecutionModeSchema: z.ZodEnum<{
    "browser-direct": "browser-direct";
    "backend-runner": "backend-runner";
    "local-agent": "local-agent";
    "remote-runner": "remote-runner";
    cli: "cli";
}>;
export type ExecutionMode = z.infer<typeof ExecutionModeSchema>;
export declare const ExecutionErrorCategorySchema: z.ZodEnum<{
    validation: "validation";
    variable: "variable";
    dns: "dns";
    tls: "tls";
    timeout: "timeout";
    cancelled: "cancelled";
    transport: "transport";
    redirect: "redirect";
    size_limit: "size_limit";
    policy_blocked: "policy_blocked";
    script: "script";
    assertion: "assertion";
}>;
export type ExecutionErrorCategory = z.infer<typeof ExecutionErrorCategorySchema>;
export declare const ExecutionErrorSchema: z.ZodObject<{
    category: z.ZodEnum<{
        validation: "validation";
        variable: "variable";
        dns: "dns";
        tls: "tls";
        timeout: "timeout";
        cancelled: "cancelled";
        transport: "transport";
        redirect: "redirect";
        size_limit: "size_limit";
        policy_blocked: "policy_blocked";
        script: "script";
        assertion: "assertion";
    }>;
    code: z.ZodString;
    message: z.ZodString;
    details: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
}, z.core.$strip>;
export type ExecutionError = z.infer<typeof ExecutionErrorSchema>;
export declare const ResponseHeaderSchema: z.ZodObject<{
    name: z.ZodString;
    value: z.ZodString;
}, z.core.$strip>;
export type ResponseHeader = z.infer<typeof ResponseHeaderSchema>;
export declare const ResponseCookieSchema: z.ZodObject<{
    name: z.ZodString;
    value: z.ZodString;
    domain: z.ZodOptional<z.ZodString>;
    path: z.ZodOptional<z.ZodString>;
    httpOnly: z.ZodOptional<z.ZodBoolean>;
    secure: z.ZodOptional<z.ZodBoolean>;
    expires: z.ZodOptional<z.ZodString>;
}, z.core.$strip>;
export type ResponseCookie = z.infer<typeof ResponseCookieSchema>;
export declare const TimingBreakdownSchema: z.ZodObject<{
    totalMs: z.ZodNumber;
    dnsMs: z.ZodDefault<z.ZodNullable<z.ZodNumber>>;
    connectMs: z.ZodDefault<z.ZodNullable<z.ZodNumber>>;
    tlsMs: z.ZodDefault<z.ZodNullable<z.ZodNumber>>;
    ttfbMs: z.ZodDefault<z.ZodNullable<z.ZodNumber>>;
    downloadMs: z.ZodDefault<z.ZodNullable<z.ZodNumber>>;
}, z.core.$strip>;
export declare const AssertionResultSchema: z.ZodObject<{
    id: z.ZodString;
    name: z.ZodString;
    passed: z.ZodBoolean;
    error: z.ZodOptional<z.ZodString>;
    durationMs: z.ZodDefault<z.ZodNumber>;
}, z.core.$strip>;
export declare const RunResultSchema: z.ZodObject<{
    runId: z.ZodString;
    requestId: z.ZodOptional<z.ZodString>;
    executionMode: z.ZodEnum<{
        "browser-direct": "browser-direct";
        "backend-runner": "backend-runner";
        "local-agent": "local-agent";
        "remote-runner": "remote-runner";
        cli: "cli";
    }>;
    status: z.ZodEnum<{
        cancelled: "cancelled";
        completed: "completed";
        failed: "failed";
    }>;
    statusCode: z.ZodDefault<z.ZodNullable<z.ZodNumber>>;
    statusText: z.ZodDefault<z.ZodString>;
    headers: z.ZodDefault<z.ZodArray<z.ZodObject<{
        name: z.ZodString;
        value: z.ZodString;
    }, z.core.$strip>>>;
    cookies: z.ZodDefault<z.ZodArray<z.ZodObject<{
        name: z.ZodString;
        value: z.ZodString;
        domain: z.ZodOptional<z.ZodString>;
        path: z.ZodOptional<z.ZodString>;
        httpOnly: z.ZodOptional<z.ZodBoolean>;
        secure: z.ZodOptional<z.ZodBoolean>;
        expires: z.ZodOptional<z.ZodString>;
    }, z.core.$strip>>>;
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
    }, z.core.$strip>;
    assertions: z.ZodDefault<z.ZodArray<z.ZodObject<{
        id: z.ZodString;
        name: z.ZodString;
        passed: z.ZodBoolean;
        error: z.ZodOptional<z.ZodString>;
        durationMs: z.ZodDefault<z.ZodNumber>;
    }, z.core.$strip>>>;
    consoleOutput: z.ZodDefault<z.ZodArray<z.ZodString>>;
    visualizer: z.ZodOptional<z.ZodObject<{
        template: z.ZodString;
        data: z.ZodOptional<z.ZodUnknown>;
    }, z.core.$strip>>;
    error: z.ZodDefault<z.ZodNullable<z.ZodObject<{
        category: z.ZodEnum<{
            validation: "validation";
            variable: "variable";
            dns: "dns";
            tls: "tls";
            timeout: "timeout";
            cancelled: "cancelled";
            transport: "transport";
            redirect: "redirect";
            size_limit: "size_limit";
            policy_blocked: "policy_blocked";
            script: "script";
            assertion: "assertion";
        }>;
        code: z.ZodString;
        message: z.ZodString;
        details: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    }, z.core.$strip>>>;
    redactedRequest: z.ZodOptional<z.ZodObject<{
        method: z.ZodString;
        url: z.ZodString;
        headers: z.ZodArray<z.ZodObject<{
            id: z.ZodString;
            key: z.ZodString;
            value: z.ZodString;
            enabled: z.ZodDefault<z.ZodBoolean>;
            description: z.ZodOptional<z.ZodString>;
        }, z.core.$strip>>;
    }, z.core.$strip>>;
    startedAt: z.ZodString;
    finishedAt: z.ZodString;
}, z.core.$strip>;
export type RunResult = z.infer<typeof RunResultSchema>;
export declare const ExecutionEventSchema: z.ZodDiscriminatedUnion<[z.ZodObject<{
    type: z.ZodLiteral<"started">;
    runId: z.ZodString;
    timestamp: z.ZodString;
}, z.core.$strip>, z.ZodObject<{
    type: z.ZodLiteral<"variables_resolved">;
    runId: z.ZodString;
    timestamp: z.ZodString;
}, z.core.$strip>, z.ZodObject<{
    type: z.ZodLiteral<"pre_script_completed">;
    runId: z.ZodString;
    timestamp: z.ZodString;
}, z.core.$strip>, z.ZodObject<{
    type: z.ZodLiteral<"headers_received">;
    runId: z.ZodString;
    statusCode: z.ZodNumber;
    timestamp: z.ZodString;
}, z.core.$strip>, z.ZodObject<{
    type: z.ZodLiteral<"chunk_received">;
    runId: z.ZodString;
    bytes: z.ZodNumber;
    timestamp: z.ZodString;
}, z.core.$strip>, z.ZodObject<{
    type: z.ZodLiteral<"completed">;
    runId: z.ZodString;
    result: z.ZodObject<{
        runId: z.ZodString;
        requestId: z.ZodOptional<z.ZodString>;
        executionMode: z.ZodEnum<{
            "browser-direct": "browser-direct";
            "backend-runner": "backend-runner";
            "local-agent": "local-agent";
            "remote-runner": "remote-runner";
            cli: "cli";
        }>;
        status: z.ZodEnum<{
            cancelled: "cancelled";
            completed: "completed";
            failed: "failed";
        }>;
        statusCode: z.ZodDefault<z.ZodNullable<z.ZodNumber>>;
        statusText: z.ZodDefault<z.ZodString>;
        headers: z.ZodDefault<z.ZodArray<z.ZodObject<{
            name: z.ZodString;
            value: z.ZodString;
        }, z.core.$strip>>>;
        cookies: z.ZodDefault<z.ZodArray<z.ZodObject<{
            name: z.ZodString;
            value: z.ZodString;
            domain: z.ZodOptional<z.ZodString>;
            path: z.ZodOptional<z.ZodString>;
            httpOnly: z.ZodOptional<z.ZodBoolean>;
            secure: z.ZodOptional<z.ZodBoolean>;
            expires: z.ZodOptional<z.ZodString>;
        }, z.core.$strip>>>;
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
        }, z.core.$strip>;
        assertions: z.ZodDefault<z.ZodArray<z.ZodObject<{
            id: z.ZodString;
            name: z.ZodString;
            passed: z.ZodBoolean;
            error: z.ZodOptional<z.ZodString>;
            durationMs: z.ZodDefault<z.ZodNumber>;
        }, z.core.$strip>>>;
        consoleOutput: z.ZodDefault<z.ZodArray<z.ZodString>>;
        visualizer: z.ZodOptional<z.ZodObject<{
            template: z.ZodString;
            data: z.ZodOptional<z.ZodUnknown>;
        }, z.core.$strip>>;
        error: z.ZodDefault<z.ZodNullable<z.ZodObject<{
            category: z.ZodEnum<{
                validation: "validation";
                variable: "variable";
                dns: "dns";
                tls: "tls";
                timeout: "timeout";
                cancelled: "cancelled";
                transport: "transport";
                redirect: "redirect";
                size_limit: "size_limit";
                policy_blocked: "policy_blocked";
                script: "script";
                assertion: "assertion";
            }>;
            code: z.ZodString;
            message: z.ZodString;
            details: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
        }, z.core.$strip>>>;
        redactedRequest: z.ZodOptional<z.ZodObject<{
            method: z.ZodString;
            url: z.ZodString;
            headers: z.ZodArray<z.ZodObject<{
                id: z.ZodString;
                key: z.ZodString;
                value: z.ZodString;
                enabled: z.ZodDefault<z.ZodBoolean>;
                description: z.ZodOptional<z.ZodString>;
            }, z.core.$strip>>;
        }, z.core.$strip>>;
        startedAt: z.ZodString;
        finishedAt: z.ZodString;
    }, z.core.$strip>;
}, z.core.$strip>, z.ZodObject<{
    type: z.ZodLiteral<"failed">;
    runId: z.ZodString;
    error: z.ZodObject<{
        category: z.ZodEnum<{
            validation: "validation";
            variable: "variable";
            dns: "dns";
            tls: "tls";
            timeout: "timeout";
            cancelled: "cancelled";
            transport: "transport";
            redirect: "redirect";
            size_limit: "size_limit";
            policy_blocked: "policy_blocked";
            script: "script";
            assertion: "assertion";
        }>;
        code: z.ZodString;
        message: z.ZodString;
        details: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    }, z.core.$strip>;
}, z.core.$strip>, z.ZodObject<{
    type: z.ZodLiteral<"cancelled">;
    runId: z.ZodString;
    timestamp: z.ZodString;
}, z.core.$strip>], "type">;
export type ExecutionEvent = z.infer<typeof ExecutionEventSchema>;
export declare const ExecuteRequestPayloadSchema: z.ZodObject<{
    request: z.ZodObject<{
        id: z.ZodString;
        workspaceId: z.ZodString;
        collectionId: z.ZodDefault<z.ZodNullable<z.ZodString>>;
        folderId: z.ZodDefault<z.ZodNullable<z.ZodString>>;
        name: z.ZodString;
        protocol: z.ZodDefault<z.ZodEnum<{
            http: "http";
            graphql: "graphql";
            websocket: "websocket";
            sse: "sse";
            grpc: "grpc";
        }>>;
        method: z.ZodDefault<z.ZodString>;
        urlTemplate: z.ZodDefault<z.ZodString>;
        queryParams: z.ZodDefault<z.ZodArray<z.ZodObject<{
            id: z.ZodString;
            key: z.ZodString;
            value: z.ZodString;
            enabled: z.ZodDefault<z.ZodBoolean>;
            description: z.ZodOptional<z.ZodString>;
        }, z.core.$strip>>>;
        headers: z.ZodDefault<z.ZodArray<z.ZodObject<{
            id: z.ZodString;
            key: z.ZodString;
            value: z.ZodString;
            enabled: z.ZodDefault<z.ZodBoolean>;
            description: z.ZodOptional<z.ZodString>;
        }, z.core.$strip>>>;
        auth: z.ZodDefault<z.ZodDiscriminatedUnion<[z.ZodObject<{
            type: z.ZodLiteral<"inherit">;
        }, z.core.$strip>, z.ZodObject<{
            type: z.ZodLiteral<"none">;
        }, z.core.$strip>, z.ZodObject<{
            type: z.ZodLiteral<"basic">;
            username: z.ZodDefault<z.ZodString>;
            password: z.ZodDefault<z.ZodString>;
        }, z.core.$strip>, z.ZodObject<{
            type: z.ZodLiteral<"bearer">;
            token: z.ZodDefault<z.ZodString>;
            prefix: z.ZodDefault<z.ZodString>;
        }, z.core.$strip>, z.ZodObject<{
            type: z.ZodLiteral<"apikey">;
            key: z.ZodDefault<z.ZodString>;
            value: z.ZodDefault<z.ZodString>;
            in: z.ZodDefault<z.ZodEnum<{
                query: "query";
                header: "header";
            }>>;
        }, z.core.$strip>, z.ZodObject<{
            type: z.ZodLiteral<"oauth2">;
            grantType: z.ZodDefault<z.ZodEnum<{
                authorization_code_pkce: "authorization_code_pkce";
                client_credentials: "client_credentials";
            }>>;
            accessToken: z.ZodDefault<z.ZodString>;
            tokenUrl: z.ZodDefault<z.ZodString>;
            authorizationUrl: z.ZodDefault<z.ZodString>;
            clientId: z.ZodDefault<z.ZodString>;
            clientSecretRef: z.ZodOptional<z.ZodString>;
            scope: z.ZodDefault<z.ZodString>;
            headerPrefix: z.ZodDefault<z.ZodString>;
        }, z.core.$strip>, z.ZodObject<{
            type: z.ZodLiteral<"awsv4">;
            accessKeyId: z.ZodDefault<z.ZodString>;
            secretAccessKey: z.ZodDefault<z.ZodString>;
            sessionToken: z.ZodDefault<z.ZodString>;
            region: z.ZodDefault<z.ZodString>;
            service: z.ZodDefault<z.ZodString>;
        }, z.core.$strip>, z.ZodObject<{
            type: z.ZodLiteral<"oauth1">;
            consumerKey: z.ZodDefault<z.ZodString>;
            consumerSecret: z.ZodDefault<z.ZodString>;
            token: z.ZodDefault<z.ZodString>;
            tokenSecret: z.ZodDefault<z.ZodString>;
        }, z.core.$strip>, z.ZodObject<{
            type: z.ZodLiteral<"digest">;
            username: z.ZodDefault<z.ZodString>;
            password: z.ZodDefault<z.ZodString>;
            challengeHeader: z.ZodDefault<z.ZodString>;
        }, z.core.$strip>, z.ZodObject<{
            type: z.ZodLiteral<"ntlm">;
            username: z.ZodDefault<z.ZodString>;
            password: z.ZodDefault<z.ZodString>;
            domain: z.ZodDefault<z.ZodString>;
            workstation: z.ZodDefault<z.ZodString>;
        }, z.core.$strip>, z.ZodObject<{
            type: z.ZodLiteral<"hawk">;
            authId: z.ZodDefault<z.ZodString>;
            authKey: z.ZodDefault<z.ZodString>;
            algorithm: z.ZodDefault<z.ZodEnum<{
                sha256: "sha256";
                sha1: "sha1";
            }>>;
        }, z.core.$strip>], "type">>;
        body: z.ZodDefault<z.ZodDiscriminatedUnion<[z.ZodObject<{
            mode: z.ZodLiteral<"none">;
        }, z.core.$strip>, z.ZodObject<{
            mode: z.ZodLiteral<"raw">;
            language: z.ZodDefault<z.ZodEnum<{
                text: "text";
                json: "json";
                xml: "xml";
                html: "html";
                javascript: "javascript";
            }>>;
            raw: z.ZodDefault<z.ZodString>;
        }, z.core.$strip>, z.ZodObject<{
            mode: z.ZodLiteral<"urlencoded">;
            entries: z.ZodDefault<z.ZodArray<z.ZodObject<{
                id: z.ZodString;
                key: z.ZodString;
                value: z.ZodString;
                enabled: z.ZodDefault<z.ZodBoolean>;
                description: z.ZodOptional<z.ZodString>;
            }, z.core.$strip>>>;
        }, z.core.$strip>, z.ZodObject<{
            mode: z.ZodLiteral<"multipart">;
            entries: z.ZodDefault<z.ZodArray<z.ZodDiscriminatedUnion<[z.ZodObject<{
                id: z.ZodString;
                fieldType: z.ZodLiteral<"text">;
                key: z.ZodString;
                value: z.ZodString;
                enabled: z.ZodDefault<z.ZodBoolean>;
                contentType: z.ZodOptional<z.ZodString>;
                description: z.ZodOptional<z.ZodString>;
            }, z.core.$strip>, z.ZodObject<{
                id: z.ZodString;
                fieldType: z.ZodLiteral<"file">;
                key: z.ZodString;
                fileName: z.ZodString;
                filePath: z.ZodOptional<z.ZodString>;
                contentBase64: z.ZodOptional<z.ZodString>;
                mimeType: z.ZodOptional<z.ZodString>;
                enabled: z.ZodDefault<z.ZodBoolean>;
                description: z.ZodOptional<z.ZodString>;
            }, z.core.$strip>], "fieldType">>>;
        }, z.core.$strip>, z.ZodObject<{
            mode: z.ZodLiteral<"binary">;
            fileName: z.ZodDefault<z.ZodString>;
            filePath: z.ZodOptional<z.ZodString>;
            contentBase64: z.ZodOptional<z.ZodString>;
            mimeType: z.ZodDefault<z.ZodString>;
        }, z.core.$strip>, z.ZodObject<{
            mode: z.ZodLiteral<"graphql">;
            query: z.ZodDefault<z.ZodString>;
            variables: z.ZodDefault<z.ZodString>;
        }, z.core.$strip>], "mode">>;
        scripts: z.ZodDefault<z.ZodObject<{
            preRequest: z.ZodDefault<z.ZodObject<{
                code: z.ZodDefault<z.ZodString>;
                approved: z.ZodDefault<z.ZodBoolean>;
                importedFrom: z.ZodOptional<z.ZodString>;
            }, z.core.$strip>>;
            postResponse: z.ZodDefault<z.ZodObject<{
                code: z.ZodDefault<z.ZodString>;
                approved: z.ZodDefault<z.ZodBoolean>;
                importedFrom: z.ZodOptional<z.ZodString>;
            }, z.core.$strip>>;
        }, z.core.$strip>>;
        settings: z.ZodPrefault<z.ZodObject<{
            timeoutMs: z.ZodDefault<z.ZodNumber>;
            followRedirects: z.ZodDefault<z.ZodBoolean>;
            maxRedirects: z.ZodDefault<z.ZodNumber>;
            verifyTls: z.ZodDefault<z.ZodBoolean>;
            decompress: z.ZodDefault<z.ZodBoolean>;
            maxResponseBytes: z.ZodDefault<z.ZodNumber>;
            preserveHeaderOrder: z.ZodDefault<z.ZodBoolean>;
            engine: z.ZodDefault<z.ZodEnum<{
                auto: "auto";
                undici: "undici";
                "node-http": "node-http";
            }>>;
            sendCookies: z.ZodDefault<z.ZodBoolean>;
            storeCookies: z.ZodDefault<z.ZodBoolean>;
            forwardAuthOnCrossOriginRedirect: z.ZodDefault<z.ZodBoolean>;
            retryCount: z.ZodOptional<z.ZodNumber>;
            retryDelayMs: z.ZodOptional<z.ZodNumber>;
        }, z.core.$strip>>;
        documentation: z.ZodDefault<z.ZodString>;
        sortOrder: z.ZodDefault<z.ZodNumber>;
        version: z.ZodDefault<z.ZodNumber>;
        createdAt: z.ZodOptional<z.ZodString>;
        updatedAt: z.ZodOptional<z.ZodString>;
    }, z.core.$strip>;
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
    }, z.core.$strip>>>;
    collectionVariables: z.ZodDefault<z.ZodArray<z.ZodObject<{
        id: z.ZodString;
        key: z.ZodString;
        value: z.ZodDefault<z.ZodString>;
        enabled: z.ZodDefault<z.ZodBoolean>;
        isSecret: z.ZodDefault<z.ZodBoolean>;
        secretRef: z.ZodOptional<z.ZodString>;
        localOverride: z.ZodOptional<z.ZodString>;
        description: z.ZodOptional<z.ZodString>;
    }, z.core.$strip>>>;
    globalVariables: z.ZodDefault<z.ZodArray<z.ZodObject<{
        id: z.ZodString;
        key: z.ZodString;
        value: z.ZodDefault<z.ZodString>;
        enabled: z.ZodDefault<z.ZodBoolean>;
        isSecret: z.ZodDefault<z.ZodBoolean>;
        secretRef: z.ZodOptional<z.ZodString>;
        localOverride: z.ZodOptional<z.ZodString>;
        description: z.ZodOptional<z.ZodString>;
    }, z.core.$strip>>>;
    iterationData: z.ZodDefault<z.ZodRecord<z.ZodString, z.ZodString>>;
    inheritedAuth: z.ZodOptional<z.ZodDiscriminatedUnion<[z.ZodObject<{
        type: z.ZodLiteral<"inherit">;
    }, z.core.$strip>, z.ZodObject<{
        type: z.ZodLiteral<"none">;
    }, z.core.$strip>, z.ZodObject<{
        type: z.ZodLiteral<"basic">;
        username: z.ZodDefault<z.ZodString>;
        password: z.ZodDefault<z.ZodString>;
    }, z.core.$strip>, z.ZodObject<{
        type: z.ZodLiteral<"bearer">;
        token: z.ZodDefault<z.ZodString>;
        prefix: z.ZodDefault<z.ZodString>;
    }, z.core.$strip>, z.ZodObject<{
        type: z.ZodLiteral<"apikey">;
        key: z.ZodDefault<z.ZodString>;
        value: z.ZodDefault<z.ZodString>;
        in: z.ZodDefault<z.ZodEnum<{
            query: "query";
            header: "header";
        }>>;
    }, z.core.$strip>, z.ZodObject<{
        type: z.ZodLiteral<"oauth2">;
        grantType: z.ZodDefault<z.ZodEnum<{
            authorization_code_pkce: "authorization_code_pkce";
            client_credentials: "client_credentials";
        }>>;
        accessToken: z.ZodDefault<z.ZodString>;
        tokenUrl: z.ZodDefault<z.ZodString>;
        authorizationUrl: z.ZodDefault<z.ZodString>;
        clientId: z.ZodDefault<z.ZodString>;
        clientSecretRef: z.ZodOptional<z.ZodString>;
        scope: z.ZodDefault<z.ZodString>;
        headerPrefix: z.ZodDefault<z.ZodString>;
    }, z.core.$strip>, z.ZodObject<{
        type: z.ZodLiteral<"awsv4">;
        accessKeyId: z.ZodDefault<z.ZodString>;
        secretAccessKey: z.ZodDefault<z.ZodString>;
        sessionToken: z.ZodDefault<z.ZodString>;
        region: z.ZodDefault<z.ZodString>;
        service: z.ZodDefault<z.ZodString>;
    }, z.core.$strip>, z.ZodObject<{
        type: z.ZodLiteral<"oauth1">;
        consumerKey: z.ZodDefault<z.ZodString>;
        consumerSecret: z.ZodDefault<z.ZodString>;
        token: z.ZodDefault<z.ZodString>;
        tokenSecret: z.ZodDefault<z.ZodString>;
    }, z.core.$strip>, z.ZodObject<{
        type: z.ZodLiteral<"digest">;
        username: z.ZodDefault<z.ZodString>;
        password: z.ZodDefault<z.ZodString>;
        challengeHeader: z.ZodDefault<z.ZodString>;
    }, z.core.$strip>, z.ZodObject<{
        type: z.ZodLiteral<"ntlm">;
        username: z.ZodDefault<z.ZodString>;
        password: z.ZodDefault<z.ZodString>;
        domain: z.ZodDefault<z.ZodString>;
        workstation: z.ZodDefault<z.ZodString>;
    }, z.core.$strip>, z.ZodObject<{
        type: z.ZodLiteral<"hawk">;
        authId: z.ZodDefault<z.ZodString>;
        authKey: z.ZodDefault<z.ZodString>;
        algorithm: z.ZodDefault<z.ZodEnum<{
            sha256: "sha256";
            sha1: "sha1";
        }>>;
    }, z.core.$strip>], "type">>;
    executionMode: z.ZodDefault<z.ZodEnum<{
        "browser-direct": "browser-direct";
        "backend-runner": "backend-runner";
        "local-agent": "local-agent";
        "remote-runner": "remote-runner";
        cli: "cli";
    }>>;
}, z.core.$strip>;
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
export declare const SyncEntityTypeSchema: z.ZodEnum<{
    collection: "collection";
    environment: "environment";
    request: "request";
    workspace: "workspace";
    folder: "folder";
    example: "example";
}>;
export declare const SyncOperationSchema: z.ZodObject<{
    operationId: z.ZodString;
    idempotencyKey: z.ZodString;
    entityType: z.ZodEnum<{
        collection: "collection";
        environment: "environment";
        request: "request";
        workspace: "workspace";
        folder: "folder";
        example: "example";
    }>;
    entityId: z.ZodString;
    action: z.ZodEnum<{
        create: "create";
        update: "update";
        delete: "delete";
    }>;
    baseRevision: z.ZodNumber;
    payload: z.ZodRecord<z.ZodString, z.ZodUnknown>;
    timestamp: z.ZodString;
}, z.core.$strip>;
export type SyncOperation = z.infer<typeof SyncOperationSchema>;
