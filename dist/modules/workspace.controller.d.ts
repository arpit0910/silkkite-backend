import type { CollectionReview } from '../contracts/collection-review.js';
import { type AuthedRequest } from '../auth/auth.guard.js';
import { ControlPlaneStore } from '../storage/control-plane-store.js';
export declare class WorkspaceController {
    private readonly store;
    constructor(store: ControlPlaneStore);
    listWorkspaces(req: AuthedRequest): {
        items: {
            id: string;
            organisationId: string;
            projectId: string;
            name: string;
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
                type: "apikey";
                key: string;
                value: string;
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
                consumerKey: string;
                consumerSecret: string;
                token: string;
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
            version: number;
            createdAt?: string | undefined;
            updatedAt?: string | undefined;
        }[];
    };
    createWorkspace(req: AuthedRequest, rawBody: unknown): {
        id: string;
        organisationId: string;
        projectId: string;
        name: string;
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
            type: "apikey";
            key: string;
            value: string;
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
            consumerKey: string;
            consumerSecret: string;
            token: string;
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
        version: number;
        createdAt?: string | undefined;
        updatedAt?: string | undefined;
    };
    updateWorkspace(req: AuthedRequest, id: string, rawBody: unknown): {
        id: string;
        organisationId: string;
        projectId: string;
        name: string;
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
            type: "apikey";
            key: string;
            value: string;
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
            consumerKey: string;
            consumerSecret: string;
            token: string;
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
        version: number;
        createdAt?: string | undefined;
        updatedAt?: string | undefined;
    };
    exportWorkspaceBackup(req: AuthedRequest, id: string): {
        format: string;
        exportedAt: string;
        workspace: {
            id: string;
            organisationId: string;
            projectId: string;
            name: string;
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
                type: "apikey";
                key: string;
                value: string;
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
                consumerKey: string;
                consumerSecret: string;
                token: string;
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
            version: number;
            createdAt?: string | undefined;
            updatedAt?: string | undefined;
        };
        collections: {
            id: string;
            workspaceId: string;
            name: string;
            description: string;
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
                type: "apikey";
                key: string;
                value: string;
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
                consumerKey: string;
                consumerSecret: string;
                token: string;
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
            variables: {
                id: string;
                key: string;
                value: string;
                enabled: boolean;
                isSecret: boolean;
                secretRef?: string | undefined;
            }[];
            sortOrder: number;
            version: number;
            createdAt?: string | undefined;
            updatedAt?: string | undefined;
        }[];
        folders: {
            id: string;
            workspaceId: string;
            collectionId: string;
            parentFolderId: string | null;
            name: string;
            description: string;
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
                type: "apikey";
                key: string;
                value: string;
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
                consumerKey: string;
                consumerSecret: string;
                token: string;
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
        }[];
        requests: {
            id: string;
            workspaceId: string;
            collectionId: string | null;
            folderId: string | null;
            name: string;
            protocol: "http" | "graphql" | "websocket" | "sse" | "grpc";
            method: string;
            urlTemplate: string;
            queryParams: {
                id: string;
                key: string;
                value: string;
                enabled: boolean;
                description?: string | undefined;
            }[];
            headers: {
                id: string;
                key: string;
                value: string;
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
                type: "apikey";
                key: string;
                value: string;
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
                consumerKey: string;
                consumerSecret: string;
                token: string;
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
                language: "text" | "json" | "xml" | "html" | "javascript";
                raw: string;
            } | {
                mode: "urlencoded";
                entries: {
                    id: string;
                    key: string;
                    value: string;
                    enabled: boolean;
                    description?: string | undefined;
                }[];
            } | {
                mode: "multipart";
                entries: ({
                    id: string;
                    fieldType: "text";
                    key: string;
                    value: string;
                    enabled: boolean;
                    contentType?: string | undefined;
                    description?: string | undefined;
                } | {
                    id: string;
                    fieldType: "file";
                    key: string;
                    fileName: string;
                    enabled: boolean;
                    filePath?: string | undefined;
                    contentBase64?: string | undefined;
                    mimeType?: string | undefined;
                    description?: string | undefined;
                })[];
            } | {
                mode: "binary";
                fileName: string;
                mimeType: string;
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
        }[];
        environments: {
            id: string;
            workspaceId: string;
            name: string;
            variables: {
                id: string;
                key: string;
                value: string;
                enabled: boolean;
                isSecret: boolean;
                secretRef?: string | undefined;
                localOverride?: string | undefined;
                description?: string | undefined;
            }[];
            isActive: boolean;
            version: number;
            createdAt?: string | undefined;
            updatedAt?: string | undefined;
        }[];
        examples: {
            id: string;
            workspaceId: string;
            requestId: string;
            name: string;
            statusCode: number;
            statusText: string;
            headers: {
                id: string;
                key: string;
                value: string;
                enabled: boolean;
                description?: string | undefined;
            }[];
            body: string;
            version: number;
            createdAt?: string | undefined;
        }[];
    };
    listCollections(req: AuthedRequest, workspaceId?: string): {
        items: ({
            id: string;
            workspaceId: string;
            name: string;
            description: string;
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
                type: "apikey";
                key: string;
                value: string;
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
                consumerKey: string;
                consumerSecret: string;
                token: string;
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
            variables: {
                id: string;
                key: string;
                value: string;
                enabled: boolean;
                isSecret: boolean;
                secretRef?: string | undefined;
            }[];
            sortOrder: number;
            version: number;
            createdAt?: string | undefined;
            updatedAt?: string | undefined;
        } & {
            isJoined?: boolean;
        })[];
        folders: {
            id: string;
            workspaceId: string;
            collectionId: string;
            parentFolderId: string | null;
            name: string;
            description: string;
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
                type: "apikey";
                key: string;
                value: string;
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
                consumerKey: string;
                consumerSecret: string;
                token: string;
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
        }[];
        requests: {
            id: string;
            workspaceId: string;
            collectionId: string | null;
            folderId: string | null;
            name: string;
            protocol: "http" | "graphql" | "websocket" | "sse" | "grpc";
            method: string;
            urlTemplate: string;
            queryParams: {
                id: string;
                key: string;
                value: string;
                enabled: boolean;
                description?: string | undefined;
            }[];
            headers: {
                id: string;
                key: string;
                value: string;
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
                type: "apikey";
                key: string;
                value: string;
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
                consumerKey: string;
                consumerSecret: string;
                token: string;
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
                language: "text" | "json" | "xml" | "html" | "javascript";
                raw: string;
            } | {
                mode: "urlencoded";
                entries: {
                    id: string;
                    key: string;
                    value: string;
                    enabled: boolean;
                    description?: string | undefined;
                }[];
            } | {
                mode: "multipart";
                entries: ({
                    id: string;
                    fieldType: "text";
                    key: string;
                    value: string;
                    enabled: boolean;
                    contentType?: string | undefined;
                    description?: string | undefined;
                } | {
                    id: string;
                    fieldType: "file";
                    key: string;
                    fileName: string;
                    enabled: boolean;
                    filePath?: string | undefined;
                    contentBase64?: string | undefined;
                    mimeType?: string | undefined;
                    description?: string | undefined;
                })[];
            } | {
                mode: "binary";
                fileName: string;
                mimeType: string;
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
        }[];
        examples: {
            id: string;
            workspaceId: string;
            requestId: string;
            name: string;
            statusCode: number;
            statusText: string;
            headers: {
                id: string;
                key: string;
                value: string;
                enabled: boolean;
                description?: string | undefined;
            }[];
            body: string;
            version: number;
            createdAt?: string | undefined;
        }[];
    };
    getCollectionCode(req: AuthedRequest, id: string): {
        collectionId: string;
        code: string;
    };
    listJoinedMembers(req: AuthedRequest, id: string): {
        items: {
            userId: string;
            email: string;
            displayName: string;
            joinedAt: string;
        }[];
    };
    removeJoinedMember(req: AuthedRequest, id: string, userId: string): {
        removed: boolean;
        userId: string;
    };
    joinCollectionByCode(req: AuthedRequest, rawBody: unknown): {
        joined: boolean;
        collection: {
            id: string;
            workspaceId: string;
            name: string;
            description: string;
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
                type: "apikey";
                key: string;
                value: string;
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
                consumerKey: string;
                consumerSecret: string;
                token: string;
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
            variables: {
                id: string;
                key: string;
                value: string;
                enabled: boolean;
                isSecret: boolean;
                secretRef?: string | undefined;
            }[];
            sortOrder: number;
            version: number;
            createdAt?: string | undefined;
            updatedAt?: string | undefined;
        };
        code: string;
    };
    leaveJoinedCollection(req: AuthedRequest, id: string): {
        removed: boolean;
        id: string;
    };
    mergeCollections(req: AuthedRequest, rawBody: unknown): {
        collection: {
            id: string;
            workspaceId: string;
            name: string;
            description: string;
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
                type: "apikey";
                key: string;
                value: string;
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
                consumerKey: string;
                consumerSecret: string;
                token: string;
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
            variables: {
                id: string;
                key: string;
                value: string;
                enabled: boolean;
                isSecret: boolean;
                secretRef?: string | undefined;
            }[];
            sortOrder: number;
            version: number;
            createdAt?: string | undefined;
            updatedAt?: string | undefined;
        };
        mergedCount: number;
        requestCount: number;
    };
    forkCollection(req: AuthedRequest, id: string, rawBody: unknown): {
        id: string;
        workspaceId: string;
        name: string;
        description: string;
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
            type: "apikey";
            key: string;
            value: string;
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
            consumerKey: string;
            consumerSecret: string;
            token: string;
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
        variables: {
            id: string;
            key: string;
            value: string;
            enabled: boolean;
            isSecret: boolean;
            secretRef?: string | undefined;
        }[];
        sortOrder: number;
        version: number;
        createdAt?: string | undefined;
        updatedAt?: string | undefined;
    };
    createCollection(req: AuthedRequest, rawBody: unknown): {
        id: string;
        workspaceId: string;
        name: string;
        description: string;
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
            type: "apikey";
            key: string;
            value: string;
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
            consumerKey: string;
            consumerSecret: string;
            token: string;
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
        variables: {
            id: string;
            key: string;
            value: string;
            enabled: boolean;
            isSecret: boolean;
            secretRef?: string | undefined;
        }[];
        sortOrder: number;
        version: number;
        createdAt?: string | undefined;
        updatedAt?: string | undefined;
    };
    updateCollection(req: AuthedRequest, id: string, rawBody: unknown): {
        id: string;
        workspaceId: string;
        name: string;
        description: string;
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
            type: "apikey";
            key: string;
            value: string;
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
            consumerKey: string;
            consumerSecret: string;
            token: string;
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
        variables: {
            id: string;
            key: string;
            value: string;
            enabled: boolean;
            isSecret: boolean;
            secretRef?: string | undefined;
        }[];
        sortOrder: number;
        version: number;
        createdAt?: string | undefined;
        updatedAt?: string | undefined;
    };
    updateCollectionViaPost(req: AuthedRequest, id: string, rawBody: unknown): {
        id: string;
        workspaceId: string;
        name: string;
        description: string;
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
            type: "apikey";
            key: string;
            value: string;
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
            consumerKey: string;
            consumerSecret: string;
            token: string;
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
        variables: {
            id: string;
            key: string;
            value: string;
            enabled: boolean;
            isSecret: boolean;
            secretRef?: string | undefined;
        }[];
        sortOrder: number;
        version: number;
        createdAt?: string | undefined;
        updatedAt?: string | undefined;
    };
    deleteCollection(req: AuthedRequest, id: string): {
        deleted: boolean;
        id: string;
    };
    createFolder(req: AuthedRequest, rawBody: unknown): {
        id: string;
        workspaceId: string;
        collectionId: string;
        parentFolderId: string | null;
        name: string;
        description: string;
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
            type: "apikey";
            key: string;
            value: string;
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
            consumerKey: string;
            consumerSecret: string;
            token: string;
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
    };
    updateFolder(req: AuthedRequest, id: string, rawBody: unknown): {
        id: string;
        workspaceId: string;
        collectionId: string;
        parentFolderId: string | null;
        name: string;
        description: string;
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
            type: "apikey";
            key: string;
            value: string;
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
            consumerKey: string;
            consumerSecret: string;
            token: string;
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
    };
    deleteFolder(req: AuthedRequest, id: string): {
        deleted: boolean;
        id: string;
    };
    createRequest(req: AuthedRequest, rawBody: unknown): {
        id: string;
        workspaceId: string;
        collectionId: string | null;
        folderId: string | null;
        name: string;
        protocol: "http" | "graphql" | "websocket" | "sse" | "grpc";
        method: string;
        urlTemplate: string;
        queryParams: {
            id: string;
            key: string;
            value: string;
            enabled: boolean;
            description?: string | undefined;
        }[];
        headers: {
            id: string;
            key: string;
            value: string;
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
            type: "apikey";
            key: string;
            value: string;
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
            consumerKey: string;
            consumerSecret: string;
            token: string;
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
            language: "text" | "json" | "xml" | "html" | "javascript";
            raw: string;
        } | {
            mode: "urlencoded";
            entries: {
                id: string;
                key: string;
                value: string;
                enabled: boolean;
                description?: string | undefined;
            }[];
        } | {
            mode: "multipart";
            entries: ({
                id: string;
                fieldType: "text";
                key: string;
                value: string;
                enabled: boolean;
                contentType?: string | undefined;
                description?: string | undefined;
            } | {
                id: string;
                fieldType: "file";
                key: string;
                fileName: string;
                enabled: boolean;
                filePath?: string | undefined;
                contentBase64?: string | undefined;
                mimeType?: string | undefined;
                description?: string | undefined;
            })[];
        } | {
            mode: "binary";
            fileName: string;
            mimeType: string;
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
    updateRequest(req: AuthedRequest, id: string, rawBody: unknown): {
        id: string;
        workspaceId: string;
        collectionId: string | null;
        folderId: string | null;
        name: string;
        protocol: "http" | "graphql" | "websocket" | "sse" | "grpc";
        method: string;
        urlTemplate: string;
        queryParams: {
            id: string;
            key: string;
            value: string;
            enabled: boolean;
            description?: string | undefined;
        }[];
        headers: {
            id: string;
            key: string;
            value: string;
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
            type: "apikey";
            key: string;
            value: string;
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
            consumerKey: string;
            consumerSecret: string;
            token: string;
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
            language: "text" | "json" | "xml" | "html" | "javascript";
            raw: string;
        } | {
            mode: "urlencoded";
            entries: {
                id: string;
                key: string;
                value: string;
                enabled: boolean;
                description?: string | undefined;
            }[];
        } | {
            mode: "multipart";
            entries: ({
                id: string;
                fieldType: "text";
                key: string;
                value: string;
                enabled: boolean;
                contentType?: string | undefined;
                description?: string | undefined;
            } | {
                id: string;
                fieldType: "file";
                key: string;
                fileName: string;
                enabled: boolean;
                filePath?: string | undefined;
                contentBase64?: string | undefined;
                mimeType?: string | undefined;
                description?: string | undefined;
            })[];
        } | {
            mode: "binary";
            fileName: string;
            mimeType: string;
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
    updateRequestViaPost(req: AuthedRequest, id: string, rawBody: unknown): {
        id: string;
        workspaceId: string;
        collectionId: string | null;
        folderId: string | null;
        name: string;
        protocol: "http" | "graphql" | "websocket" | "sse" | "grpc";
        method: string;
        urlTemplate: string;
        queryParams: {
            id: string;
            key: string;
            value: string;
            enabled: boolean;
            description?: string | undefined;
        }[];
        headers: {
            id: string;
            key: string;
            value: string;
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
            type: "apikey";
            key: string;
            value: string;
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
            consumerKey: string;
            consumerSecret: string;
            token: string;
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
            language: "text" | "json" | "xml" | "html" | "javascript";
            raw: string;
        } | {
            mode: "urlencoded";
            entries: {
                id: string;
                key: string;
                value: string;
                enabled: boolean;
                description?: string | undefined;
            }[];
        } | {
            mode: "multipart";
            entries: ({
                id: string;
                fieldType: "text";
                key: string;
                value: string;
                enabled: boolean;
                contentType?: string | undefined;
                description?: string | undefined;
            } | {
                id: string;
                fieldType: "file";
                key: string;
                fileName: string;
                enabled: boolean;
                filePath?: string | undefined;
                contentBase64?: string | undefined;
                mimeType?: string | undefined;
                description?: string | undefined;
            })[];
        } | {
            mode: "binary";
            fileName: string;
            mimeType: string;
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
    deleteRequest(req: AuthedRequest, id: string): {
        deleted: boolean;
        id: string;
    };
    listExamples(req: AuthedRequest, id: string): {
        items: {
            id: string;
            workspaceId: string;
            requestId: string;
            name: string;
            statusCode: number;
            statusText: string;
            headers: {
                id: string;
                key: string;
                value: string;
                enabled: boolean;
                description?: string | undefined;
            }[];
            body: string;
            version: number;
            createdAt?: string | undefined;
        }[];
    };
    saveExample(req: AuthedRequest, rawBody: unknown): {
        id: string;
        workspaceId: string;
        requestId: string;
        name: string;
        statusCode: number;
        statusText: string;
        headers: {
            id: string;
            key: string;
            value: string;
            enabled: boolean;
            description?: string | undefined;
        }[];
        body: string;
        version: number;
        createdAt?: string | undefined;
    };
    updateExample(req: AuthedRequest, id: string, rawBody: unknown): {
        id: string;
        workspaceId: string;
        requestId: string;
        name: string;
        statusCode: number;
        statusText: string;
        headers: {
            id: string;
            key: string;
            value: string;
            enabled: boolean;
            description?: string | undefined;
        }[];
        body: string;
        version: number;
        createdAt?: string | undefined;
    };
    deleteExample(req: AuthedRequest, id: string): {
        deleted: boolean;
        id: string;
    };
    refreshCollection(req: AuthedRequest, id: string, rawBody: unknown): {
        applied: boolean;
        added: {
            name: string;
            method: string;
            urlTemplate: string;
        }[];
        updated: {
            id: string;
            name: string;
            method: string;
            urlTemplate: string;
            changes: string[];
            hasPostResponseScript: boolean;
            exampleCount: number;
        }[];
        removed: {
            id: string;
            name: string;
            method: string;
            urlTemplate: string;
        }[];
        unchangedCount: number;
        warnings: import("../engines/import-export/index.js").ImportWarning[];
    };
    listEnvironments(req: AuthedRequest, workspaceId?: string): {
        items: {
            id: string;
            workspaceId: string;
            name: string;
            variables: {
                id: string;
                key: string;
                value: string;
                enabled: boolean;
                isSecret: boolean;
                secretRef?: string | undefined;
                localOverride?: string | undefined;
                description?: string | undefined;
            }[];
            isActive: boolean;
            version: number;
            createdAt?: string | undefined;
            updatedAt?: string | undefined;
        }[];
    };
    saveEnvironment(req: AuthedRequest, rawBody: unknown): {
        id: string;
        workspaceId: string;
        name: string;
        variables: {
            id: string;
            key: string;
            value: string;
            enabled: boolean;
            isSecret: boolean;
            secretRef?: string | undefined;
            localOverride?: string | undefined;
            description?: string | undefined;
        }[];
        isActive: boolean;
        version: number;
        createdAt?: string | undefined;
        updatedAt?: string | undefined;
    };
    deleteEnvironment(req: AuthedRequest, id: string, workspaceId?: string): {
        deleted: boolean;
        id: string;
    };
    lintCollection(req: AuthedRequest, id: string): {
        score: number;
        findings: import("../engines/import-export/openapi.js").GovernanceFinding[];
    };
    listCollectionPrs(req: AuthedRequest, id: string): {
        items: CollectionReview[];
    };
    createCollectionPr(req: AuthedRequest, sourceId: string, rawBody: unknown): CollectionReview;
    private reviewFingerprint;
    private ownedReview;
    private assertReviewCurrent;
    commentCollectionPr(req: AuthedRequest, id: string, rawBody: unknown): CollectionReview;
    approveCollectionPr(req: AuthedRequest, id: string): CollectionReview;
    recordCollectionPrCi(req: AuthedRequest, id: string, rawBody: unknown): CollectionReview;
    mergeCollectionPr(req: AuthedRequest, prId: string): CollectionReview;
    listCatalog(req: AuthedRequest): {
        items: {
            tags: string[];
            collectionId: string;
            organisationId: string;
            name: string;
            description: string;
            requestCount: number;
            publishedBy: string;
            publishedAt: string;
            owner: string;
            lifecycle: "draft" | "active" | "deprecated";
            version: string;
        }[];
        imports: {
            updateAvailable: boolean;
            collectionId: string;
            collectionName: string;
            sourceId: string;
            importedVersion: string;
            currentVersion: string;
            currentPublishedAt: string;
            importedPublishedAt: string;
        }[];
    };
    importCatalogEntry(req: AuthedRequest, id: string, rawBody: unknown): {
        id: string;
        workspaceId: string;
        name: string;
        description: string;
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
            type: "apikey";
            key: string;
            value: string;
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
            consumerKey: string;
            consumerSecret: string;
            token: string;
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
        variables: {
            id: string;
            key: string;
            value: string;
            enabled: boolean;
            isSecret: boolean;
            secretRef?: string | undefined;
        }[];
        sortOrder: number;
        version: number;
        createdAt?: string | undefined;
        updatedAt?: string | undefined;
    };
    previewCatalog(req: AuthedRequest, id: string): {
        requests: {
            name: string;
            method: string;
            protocol: "http" | "graphql" | "websocket" | "sse" | "grpc";
            bodyMode: "graphql" | "none" | "raw" | "urlencoded" | "multipart" | "binary";
            authType: "none" | "inherit" | "basic" | "bearer" | "apikey" | "oauth2" | "awsv4" | "oauth1" | "digest" | "ntlm" | "hawk";
        }[];
        variables: {
            key: string;
            isSecret: boolean;
        }[];
        tags: string[];
        collectionId: string;
        organisationId: string;
        name: string;
        description: string;
        requestCount: number;
        publishedBy: string;
        publishedAt: string;
        owner: string;
        lifecycle: "draft" | "active" | "deprecated";
        version: string;
    };
    publishToCatalog(req: AuthedRequest, id: string, rawBody?: unknown): {
        tags: string[];
        collectionId: string;
        organisationId: string;
        name: string;
        description: string;
        requestCount: number;
        publishedBy: string;
        publishedAt: string;
        owner: string;
        lifecycle: "draft" | "active" | "deprecated";
        version: string;
    };
    unpublishCatalog(req: AuthedRequest, id: string): {
        deleted: boolean;
    };
    listManagedSecrets(req: AuthedRequest, workspaceId: string): {
        configured: boolean;
        items: {
            id: string;
            name: string;
            scope: string;
            reference: string;
            origins: string[];
            version: number;
            updatedAt: string;
        }[];
    };
    saveManagedSecret(req: AuthedRequest, workspaceId: string, rawBody: unknown): {
        saved: boolean;
    };
    deleteManagedSecret(req: AuthedRequest, workspaceId: string, id: string): {
        deleted: boolean;
    };
    resolveManagedSecrets(req: AuthedRequest, workspaceId: string, rawBody: unknown): {
        values: {
            reference: string;
            value: string;
        }[];
    };
    syncExternalVault(req: AuthedRequest, workspaceId: string, rawBody: unknown): Promise<{
        provider: "hashicorp-kv2" | "aws-secrets-manager" | "azure-key-vault" | "gcp-secret-manager" | "custom-json";
        environmentId: string;
        syncedKeys: string[];
        storedAsReferences: boolean;
    }>;
    getDesignRules(req: AuthedRequest, id: string): {
        rules: {
            summarySeverity: "error" | "off" | "warning";
            operationIdSeverity: "error" | "off" | "warning";
            requireAuthentication: boolean;
            requireTags: boolean;
            requireHttps: boolean;
            requiredResponses: string[];
        };
    };
    saveDesignRules(req: AuthedRequest, id: string, rawBody: unknown): {
        rules: {
            summarySeverity: "error" | "off" | "warning";
            operationIdSeverity: "error" | "off" | "warning";
            requireAuthentication: boolean;
            requireTags: boolean;
            requireHttps: boolean;
            requiredResponses: string[];
        };
    };
    listSpecs(req: AuthedRequest, workspaceId?: string): {
        items: {
            id: string;
            workspaceId: string;
            name: string;
            format: "yaml" | "json";
            content: string;
            version: number;
            updatedAt: string;
            updatedBy: string;
        }[];
    };
    createSpec(req: AuthedRequest, rawBody: unknown): {
        id: string;
        workspaceId: string;
        name: string;
        format: "yaml" | "json";
        content: string;
        version: number;
        updatedAt: string;
        updatedBy: string;
    };
    updateSpec(req: AuthedRequest, id: string, rawBody: unknown): {
        id: string;
        workspaceId: string;
        name: string;
        format: "yaml" | "json";
        content: string;
        version: number;
        updatedAt: string;
        updatedBy: string;
    };
    deleteSpec(req: AuthedRequest, id: string): {
        deleted: boolean;
    };
    validateSpec(rawBody: unknown): import("../engines/enterprise-connectors/index.js").SpecValidationSummary;
    formatSpec(rawBody: unknown): {
        content: string;
        format: "json" | "yaml";
    };
    reviewSpec(req: AuthedRequest, id: string, rawBody: unknown): {
        baseline: {
            kind: string;
            version: number;
            approvedBy: string;
        } | {
            kind: string;
            version: number;
            approvedBy?: undefined;
        };
        affectedRequests: {
            id: string;
            name: string;
            method: string;
            collectionId: string | null;
            hasAssertions: boolean;
        }[];
        comparable: boolean;
        changes: {
            endpoint: string;
            kind: "added" | "removed" | "changed";
            attention: boolean;
            details: string[];
        }[];
        governance: import("../engines/enterprise-connectors/schema-review.js").GovernanceRule[];
        gate: {
            passed: boolean;
            attentionCount: number;
            errorCount: number;
        };
        message: string;
    };
    getSpecBaseline(req: AuthedRequest, id: string): {
        baseline: {
            id: string;
            specId: string;
            version: number;
            content: string;
            approvedBy: string;
            approvedAt: string;
        } | null;
    };
    approveSpecBaseline(req: AuthedRequest, id: string, rawBody: unknown): {
        id: string;
        specId: string;
        version: number;
        content: string;
        approvedBy: string;
        approvedAt: string;
    };
    syncSpecToCollection(req: AuthedRequest, id: string): {
        collection: {
            id: string;
            workspaceId: string;
            name: string;
            description: string;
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
                type: "apikey";
                key: string;
                value: string;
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
                consumerKey: string;
                consumerSecret: string;
                token: string;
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
            variables: {
                id: string;
                key: string;
                value: string;
                enabled: boolean;
                isSecret: boolean;
                secretRef?: string | undefined;
            }[];
            sortOrder: number;
            version: number;
            createdAt?: string | undefined;
            updatedAt?: string | undefined;
        };
        folderCount: number;
        requestCount: number;
    };
    generateSpecFromCollection(req: AuthedRequest, id: string, rawBody: unknown): {
        id: string;
        workspaceId: string;
        name: string;
        format: "yaml" | "json";
        content: string;
        version: number;
        updatedAt: string;
        updatedBy: string;
    };
    generateSdkForCollection(req: AuthedRequest, id: string, rawBody: unknown): import("../engines/sdk-generator/index.js").GeneratedSdkResult;
    listGitSyncConnections(req: AuthedRequest, workspaceId?: string): {
        items: {
            token: undefined;
            hasToken: boolean;
            id: string;
            workspaceId: string;
            collectionId: string;
            provider: "github" | "gitlab" | "bitbucket";
            repoUrl: string;
            branch: string;
            filePath: string;
            lastSyncedAt: string | null;
            lastCommitSha: string | null;
            lastSyncedContent: string | null;
            createdAt: string;
        }[];
    };
    connectGitSync(req: AuthedRequest, rawBody: unknown): {
        token: undefined;
        hasToken: boolean;
        id: string;
        workspaceId: string;
        collectionId: string;
        provider: "github" | "gitlab" | "bitbucket";
        repoUrl: string;
        branch: string;
        filePath: string;
        lastSyncedAt?: string | null;
        lastCommitSha?: string | null;
        lastSyncedContent?: string | null;
        createdAt: string;
    };
    deleteGitSync(req: AuthedRequest, id: string): {
        deleted: boolean;
    };
    private serializeCollectionForGit;
    diffGitSync(req: AuthedRequest, id: string): {
        connectionId: string;
        filePath: string;
        branch: string;
        diff: {
            added: number;
            removed: number;
            unchanged: number;
            hunks: Array<{
                type: "add" | "remove" | "context";
                line: string;
            }>;
        };
    };
    private fetchGitRemote;
    pushGitSync(req: AuthedRequest, id: string, rawBody: unknown): Promise<{
        syncedAt: string;
        commitSha: string | undefined;
        remoteStatus: string;
    }>;
    pullGitSync(req: AuthedRequest, id: string): Promise<{
        syncedAt: string;
        updatedRequests: number;
    }>;
    createGitPullRequest(req: AuthedRequest, id: string, rawBody: unknown): Promise<{
        url: string | undefined;
        number: number | undefined;
        provider: string;
    }>;
    listCertificates(req: AuthedRequest, workspaceId?: string): {
        items: {
            keyPem: string | undefined;
            pfxBase64: string | undefined;
            passphrase: string | undefined;
            id: string;
            workspaceId: string;
            hostPattern: string;
            certPem: string | undefined;
            caPem: string | undefined;
            enabled: boolean;
            createdAt: string;
        }[];
    };
    createCertificate(req: AuthedRequest, rawBody: unknown): {
        keyPem: string | undefined;
        pfxBase64: string | undefined;
        passphrase: string | undefined;
        id: string;
        workspaceId: string;
        hostPattern: string;
        certPem?: string;
        caPem?: string;
        enabled: boolean;
        createdAt: string;
    };
    deleteCertificate(req: AuthedRequest, id: string, workspaceId?: string): {
        deleted: boolean;
    };
    getOrgGovernancePolicy(req: AuthedRequest, orgId: string): {
        requireAuth: boolean;
        requireDescriptions: boolean;
        requireHttps: boolean;
        namingConvention: "any" | "kebab-case" | "Title Case";
        minScore: number;
        updatedAt?: string;
    };
    updateOrgGovernancePolicy(req: AuthedRequest, orgId: string, rawBody: unknown): {
        updatedAt: string;
        requireAuth: boolean;
        requireDescriptions: boolean;
        requireHttps: boolean;
        namingConvention: "any" | "kebab-case" | "Title Case";
        minScore: number;
    };
    getOrgAnalytics(req: AuthedRequest, orgId: string): {
        organisationId: string;
        policy: {
            requireAuth: boolean;
            requireDescriptions: boolean;
            requireHttps: boolean;
            namingConvention: "any" | "kebab-case" | "Title Case";
            minScore: number;
            updatedAt?: string;
        };
        totals: {
            workspaces: number;
            members: number;
            collections: number;
            requests: number;
            environments: number;
            monitors: number;
            specs: number;
            runs: number;
            passedRuns: number;
            failedRuns: number;
            avgLatencyMs: number;
            avgGovernanceScore: number;
        };
        collectionScores: {
            collectionId: string;
            collectionName: string;
            workspaceName: string;
            requestCount: number;
            score: number;
            compliant: boolean;
            issueCount: number;
        }[];
    };
}
