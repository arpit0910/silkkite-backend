import { MonitorService } from '../services/monitor.service.js';
import type { Request, Response } from 'express';
import { type AuthedRequest } from '../auth/auth.guard.js';
import { type Collection, type RequestDefinition } from '../contracts/index.js';
import { type CollectionRunSummary } from '../engines/collection-runner/index.js';
import { ControlPlaneStore } from '../storage/control-plane-store.js';
export declare class ExecutionAndSyncController {
    private readonly store;
    private readonly monitors;
    private readonly activeControllers;
    private readonly activeLoadTests;
    private readonly webhookCaptures;
    private readonly mockLogs;
    private readonly statefulMockStore;
    constructor(store: ControlPlaneStore, monitors: MonitorService);
    executeRequest(req: AuthedRequest, rawBody: unknown, response: Response): Promise<{
        runId: string;
        executionMode: "browser-direct" | "backend-runner" | "local-agent" | "remote-runner" | "cli";
        status: "cancelled" | "completed" | "failed";
        statusCode: number | null;
        statusText: string;
        headers: {
            name: string;
            value: string;
        }[];
        cookies: {
            name: string;
            value: string;
            domain?: string | undefined;
            path?: string | undefined;
            httpOnly?: boolean | undefined;
            secure?: boolean | undefined;
            expires?: string | undefined;
        }[];
        bodyText: string | null;
        bodyBase64: string | null;
        contentType: string | null;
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
        error: {
            category: "validation" | "variable" | "dns" | "tls" | "timeout" | "cancelled" | "transport" | "redirect" | "size_limit" | "policy_blocked" | "script" | "assertion";
            code: string;
            message: string;
            details?: Record<string, unknown> | undefined;
        } | null;
        startedAt: string;
        finishedAt: string;
        requestId?: string | undefined;
        visualizer?: {
            template: string;
            data?: unknown;
        } | undefined;
        redactedRequest?: {
            method: string;
            url: string;
            headers: {
                id: string;
                key: string;
                value: string;
                enabled: boolean;
                description?: string | undefined;
            }[];
        } | undefined;
    }>;
    runCollectionEndpoint(req: AuthedRequest, collectionId: string, rawBody: unknown, response: Response): Promise<CollectionRunSummary>;
    testAccessControl(req: AuthedRequest, collectionId: string, rawBody: unknown, response: Response): Promise<import("../engines/security/access-control.js").AccessControlReport>;
    testNegativeValidation(req: AuthedRequest, collectionId: string, rawBody: unknown, response: Response): Promise<{
        baselinePassed: boolean;
        baselineStatusCode: number | null;
        results: {
            name: string;
            statusCode: number | null;
            outcome: "passed" | "failed" | "inconclusive";
            message: string;
        }[];
        generatedCases: number;
        message: string;
    }>;
    loadTestCollection(req: AuthedRequest, collectionId: string, rawBody: unknown, response: Response): Promise<import("../engines/collection-runner/index.js").LoadTestSummary | {
        nodeMetrics: {
            runnerId: string;
            runnerName: string;
            region: string;
            virtualUsers: number;
            totalRequests: number;
            passedRequests: number;
            failedRequests: number;
            avgMs: number;
            p95Ms: number;
        }[];
        totalRequests: number;
        passedRequests: number;
        failedRequests: number;
        passRate: number;
        latencyMs: {
            min: number;
            max: number;
            avg: number;
            p50: number;
            p95: number;
            p99: number;
        };
        avgMs: number;
        p95Ms: number;
        durationMs: number;
        rps: number;
        statusBreakdown: Record<string, number>;
        rateLimitedCount: number;
        slaPassed: boolean;
        slaFailures: string[];
        runId: string;
        distributed: boolean;
        profile: "steady" | "burst-spam" | "spike" | "ramp-up";
        virtualUsers: number;
    }>;
    scanSecrets(req: AuthedRequest, collectionId: string): {
        findings: import("../engines/import-export/index.js").SecretFinding[];
    };
    cancelRun(req: AuthedRequest, id: string): {
        cancelled: boolean;
        runId: string;
    };
    listHistory(req: AuthedRequest, workspaceId?: string): {
        items: {
            runId: string;
            executionMode: "browser-direct" | "backend-runner" | "local-agent" | "remote-runner" | "cli";
            status: "cancelled" | "completed" | "failed";
            statusCode: number | null;
            statusText: string;
            headers: {
                name: string;
                value: string;
            }[];
            cookies: {
                name: string;
                value: string;
                domain?: string | undefined;
                path?: string | undefined;
                httpOnly?: boolean | undefined;
                secure?: boolean | undefined;
                expires?: string | undefined;
            }[];
            bodyText: string | null;
            bodyBase64: string | null;
            contentType: string | null;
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
            error: {
                category: "validation" | "variable" | "dns" | "tls" | "timeout" | "cancelled" | "transport" | "redirect" | "size_limit" | "policy_blocked" | "script" | "assertion";
                code: string;
                message: string;
                details?: Record<string, unknown> | undefined;
            } | null;
            startedAt: string;
            finishedAt: string;
            requestId?: string | undefined;
            visualizer?: {
                template: string;
                data?: unknown;
            } | undefined;
            redactedRequest?: {
                method: string;
                url: string;
                headers: {
                    id: string;
                    key: string;
                    value: string;
                    enabled: boolean;
                    description?: string | undefined;
                }[];
            } | undefined;
        }[];
    };
    previewImport(req: AuthedRequest, rawBody: unknown): import("../engines/import-export/index.js").ImportPreviewResult;
    previewImportFromUrl(req: AuthedRequest, rawBody: unknown): Promise<{
        fetchedContent: string;
        sourceUrl: string;
        format: "postman-v2.1" | "postman-environment" | "postpecker-native" | "curl" | "openapi-3" | "har" | "insomnia" | "bruno";
        collection?: Collection;
        folders: import("../contracts/index.js").Folder[];
        requests: RequestDefinition[];
        examples: import("../contracts/index.js").SavedExample[];
        environment?: import("../contracts/index.js").Environment;
        warnings: import("../engines/import-export/index.js").ImportWarning[];
        unsupportedFeatures: string[];
        quarantinedScriptCount: number;
    }>;
    commitImport(req: AuthedRequest, rawBody: unknown): {
        committed: boolean;
        collectionId: string | undefined;
        environmentId: string | undefined;
        preview: import("../engines/import-export/index.js").ImportPreviewResult;
    };
    exportCollection(req: AuthedRequest, rawBody: unknown): {
        document: {
            info: {
                _postman_id: string;
                name: string;
                description: string;
                schema: string;
            };
            auth: Record<string, unknown> | undefined;
            variable: {
                key: string;
                value: string;
                disabled: boolean;
            }[];
            item: unknown[];
        };
        warnings: import("../engines/import-export/index.js").ImportWarning[];
    } | {
        document: {
            openapi: string;
            info: {
                description?: string | undefined;
                title: string;
                version: string;
            };
            paths: Record<string, Record<string, unknown>>;
        };
        warnings: import("../engines/import-export/index.js").ImportWarning[];
    } | {
        document: import("../engines/import-export/index.js").NativeExportBundle;
        warnings: never[];
    };
    syncPush(req: AuthedRequest, rawBody: unknown): {
        accepted: {
            operationId: string;
            revision: number;
            sequence: number;
        }[];
        conflicts: {
            operationId: string;
            entityType: string;
            entityId: string;
            baseRevision: number;
            serverRevision: number;
            serverState: unknown;
        }[];
    };
    syncPull(req: AuthedRequest, workspaceId: string, cursorRaw?: string): {
        cursor: number;
        events: import("../auth/session.js").SyncEventRecord[];
    };
    inspectSse(rawBody: unknown, response: Response): Promise<{
        statusCode: number;
        events: import("../engines/protocol-engine/streams.js").SseEventRecord[];
        truncated: boolean;
    }>;
    inspectWs(rawBody: unknown, response: Response): Promise<{
        connected: boolean;
        messages: import("../engines/protocol-engine/streams.js").WsMessageRecord[];
        closeCode?: number;
    }>;
    parseGrpcProto(rawBody: unknown): import("../engines/protocol-engine/streams.js").GrpcServiceDefinition;
    invokeGrpc(rawBody: unknown, response: Response): Promise<{
        grpcStatus: string;
        responseText: string;
        headers: Record<string, string>;
    }>;
    private recordMockLog;
    listMockLogs(req: AuthedRequest, workspaceId: string): {
        items: {
            id: string;
            method: string;
            path: string;
            statusCode: number;
            stateful: boolean;
            timestamp: string;
        }[];
    };
    registerWebhook(req: AuthedRequest, rawBody: unknown): {
        token: string;
        expiresAt: string;
    };
    captureWebhook(token: string, req: Request): {
        received: boolean;
        eventId: string;
    };
    listWebhookEvents(req: AuthedRequest, token: string): {
        items: {
            id: string;
            method: string;
            headers: Record<string, string>;
            query: Record<string, unknown>;
            body: string;
            receivedAt: string;
        }[];
    };
    clearWebhookEvents(req: AuthedRequest, token: string): {
        cleared: boolean;
    };
    replayWebhookEvent(req: AuthedRequest, token: string, rawBody: unknown): Promise<{
        statusCode: number | null;
        durationMs: number;
        responseText: string;
    }>;
    private readonly mockChaosByWorkspace;
    getMockChaos(workspaceId?: string): {
        enabled: boolean;
        delayMs: number;
        failRate: number;
        statusCode: number;
    };
    setMockChaos(rawBody: unknown): {
        enabled: boolean;
        delayMs: number;
        failRate: number;
        statusCode: number;
    };
    serveMock(workspaceId: string, req: Request, res: Response): Promise<void>;
    listMonitors(req: AuthedRequest, workspaceId: string): {
        items: {
            id: string;
            workspaceId: string;
            collectionId: string;
            name: string;
            intervalMinutes: number;
            enabled: boolean;
            lastRunAt: string | null;
            lastStatus: string | null;
            nextRunAt: string | null;
            running: boolean;
            lastAlertStatus: string | null;
            createdAt: string;
            version: number;
            kind: string;
            displayUrl: string | null;
        }[];
        schedulerEnabled: boolean;
    };
    createHttpMonitor(req: AuthedRequest, rawBody: unknown): {
        id: string;
    };
    updateMonitor(req: AuthedRequest, id: string, workspaceId: string, rawBody: unknown): {
        updated: boolean;
    };
    createMonitor(req: AuthedRequest, rawBody: unknown): {
        id: string;
        workspaceId: string;
        collectionId: string;
        name: string;
        intervalMinutes: number;
        enabled: boolean;
        createdAt: string;
    };
    triggerMonitor(req: AuthedRequest, id: string, workspaceId: string): Promise<{
        monitorId: string;
        summary: {
            status: string;
            failedRequests: number;
            items: never[];
            runId: string;
            totalIterations: number;
            totalRequests: number;
            passedRequests: number;
            totalAssertions: number;
            passedAssertions: number;
            failedAssertions: number;
            startedAt: string;
            finishedAt: string;
        };
        alertDispatched: boolean;
    }>;
    monitorHistory(req: AuthedRequest, id: string, workspaceId: string): {
        notifications: {
            emailEnabled: boolean;
            webhookConfigured: boolean;
        };
        policy: {
            runnerId: string | null;
            runnerTokenRef: string | null;
            failureThreshold: number;
            cooldownMinutes: number;
            notifyRecovery: boolean;
            maintenanceUntil: string | null;
        };
        failures: number;
        incidentOpen: boolean;
        lastNotifiedAt: string | null;
        items: {
            id: number;
            status: string;
            totalMs: number;
            failedRequests: number;
            failedAssertions: number;
            createdAt: string;
            reason: string | null;
            statusCode: number | null;
        }[];
    };
    updateMonitorPolicy(req: AuthedRequest, id: string, workspaceId: string, rawBody: unknown): {
        policy: {
            runnerId: string | null;
            runnerTokenRef: string | null;
            failureThreshold: number;
            cooldownMinutes: number;
            notifyRecovery: boolean;
            maintenanceUntil: string | null;
        };
    };
    updateMonitorNotifications(req: AuthedRequest, id: string, workspaceId: string, rawBody: unknown): {
        updated: boolean;
    };
    updateMonitorPolicyPost(req: AuthedRequest, id: string, workspaceId: string, body: unknown): {
        policy: {
            runnerId: string | null;
            runnerTokenRef: string | null;
            failureThreshold: number;
            cooldownMinutes: number;
            notifyRecovery: boolean;
            maintenanceUntil: string | null;
        };
    };
    deleteMonitorPost(req: AuthedRequest, id: string, workspaceId: string): {
        deleted: boolean;
    };
    deleteMonitor(req: AuthedRequest, id: string, workspaceId: string): {
        deleted: boolean;
    };
    listRevisions(req: AuthedRequest, id: string): {
        items: {
            id: string;
            version: number;
            authorEmail: string;
            createdAt: string;
            snapshot: unknown;
        }[];
    };
    listComments(req: AuthedRequest, id: string): {
        items: {
            id: string;
            requestId: string;
            authorEmail: string;
            body: string;
            createdAt: string;
        }[];
    };
    addComment(req: AuthedRequest, id: string, rawBody: unknown): {
        id: string;
        workspaceId: string;
        requestId: string;
        authorEmail: string;
        body: string;
        createdAt: string;
    };
    deleteComment(req: AuthedRequest, id: string, workspaceId: string): {
        deleted: boolean;
    };
    createShareLink(req: AuthedRequest, collectionId: string, rawBody?: unknown): {
        token: string;
        workspaceId: string;
        collectionId: string;
        createdBy: string;
        createdAt: string;
        config: {
            branding: {
                title?: string | undefined;
                logoUrl?: string | undefined;
                accentColor?: string | undefined;
                customCss?: string | undefined;
                footerText?: string | undefined;
            };
            versions: {
                version: string;
                collectionId: string;
                label?: string | undefined;
            }[];
            hubCollectionIds: string[];
        };
    };
    getSharedCollection(token: string, version?: string): {
        hub: {
            branding: {
                title?: string;
                logoUrl?: string;
                accentColor?: string;
                customCss?: string;
                footerText?: string;
            };
            versions: {
                version: string;
                label?: string;
                collectionId: string;
            }[];
            activeVersion: string;
            hubCollections: {
                id: string;
                name: string;
                description: string;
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
            }[];
        };
        schemaVersion: "postpecker/v1";
        collection: Collection;
        folders: import("../contracts/index.js").Folder[];
        requests: RequestDefinition[];
        examples: import("../contracts/index.js").SavedExample[];
    };
    listRunners(req: AuthedRequest, workspaceId?: string): {
        items: {
            status: string;
            id: string;
            workspaceId: string;
            name: string;
            region: string;
            endpointUrl: string;
            maxVUs: number;
            lastHeartbeatAt: string;
            capabilities: Record<string, unknown>;
            createdAt: string;
        }[];
    };
    registerRunner(req: AuthedRequest, rawBody: unknown): {
        id: string;
        workspaceId: string;
        name: string;
        region: string;
        endpointUrl: string;
        status: string;
        maxVUs: number;
        lastHeartbeatAt: string;
        capabilities?: Record<string, unknown>;
        createdAt: string;
    };
    heartbeatRunner(req: AuthedRequest, id: string, workspaceId?: string): {
        id: string;
        workspaceId: string;
        name: string;
        region: string;
        endpointUrl: string;
        status: string;
        maxVUs: number;
        lastHeartbeatAt: string;
        capabilities?: Record<string, unknown>;
        createdAt: string;
    };
    deleteRunner(req: AuthedRequest, id: string, workspaceId?: string): {
        deleted: boolean;
    };
    private readonly activeTunnels;
    listTunnels(req: AuthedRequest, workspaceId?: string): {
        items: {
            id: string;
            workspaceId: string;
            name: string;
            localTarget: string;
            token: string;
            status: "connected" | "disconnected";
            lastHeartbeatAt: string;
        }[];
    };
    registerTunnel(req: AuthedRequest, rawBody: unknown): void;
    deleteTunnel(req: AuthedRequest, id: string): {
        deleted: boolean;
    };
    private readonly proxyCapture;
    listCaptureSessions(req: AuthedRequest, workspaceId?: string): {
        items: {
            id: string;
            workspaceId: string;
            port: number;
            running: boolean;
            startedAt: string;
            stoppedAt: string | undefined;
            exchanges: import("../engines/p9-enterprise/index.js").CapturedExchange[];
        }[];
    };
    startCaptureSession(req: AuthedRequest, rawBody: unknown): Promise<Omit<import("../engines/p9-enterprise/index.js").CaptureSession, "server">>;
    stopCaptureSession(req: AuthedRequest, id: string): Promise<{
        id: string;
        workspaceId: string;
        port: number;
        running: boolean;
        startedAt: string;
        stoppedAt: string;
        exchanges: import("../engines/p9-enterprise/index.js").CapturedExchange[];
    }>;
    importCaptureSession(req: AuthedRequest, id: string, rawBody: unknown): {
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
        importedCount: number;
    };
    registerDocsDomain(req: AuthedRequest, collectionId: string, rawBody: unknown): {
        customDomain: string;
        token: string;
    };
    resolveSharedByDomain(host: string, version?: string): {
        hub: {
            branding: {
                title?: string;
                logoUrl?: string;
                accentColor?: string;
                customCss?: string;
                footerText?: string;
            };
            versions: {
                version: string;
                label?: string;
                collectionId: string;
            }[];
            activeVersion: string;
            hubCollections: {
                id: string;
                name: string;
                description: string;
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
            }[];
        };
        schemaVersion: "postpecker/v1";
        collection: Collection;
        folders: import("../contracts/index.js").Folder[];
        requests: RequestDefinition[];
        examples: import("../contracts/index.js").SavedExample[];
    };
    exportStaticDocs(req: AuthedRequest, collectionId: string, title?: string, accentColor?: string, logoUrl?: string): {
        filename: string;
        html: string;
    };
    aiGenerate(rawBody: unknown): Promise<{
        mode: "request" | "tests" | "openapi" | "debug";
        provider: "openai-compatible" | "builtin";
        warning?: string;
        output: string;
        requestDraft?: {
            name: string;
            method: string;
            urlTemplate: string;
            bodyRaw?: string;
        };
    }>;
    exportRunReport(rawBody: unknown): {
        format: "html" | "junit";
        filename: string;
        mimeType: string;
        content: string;
    };
    runMultiEnv(req: AuthedRequest, rawBody: unknown): Promise<{
        requestName: string;
        consistentStatus: boolean;
        results: {
            environmentId: string;
            environmentName: string;
            status: "cancelled" | "completed" | "failed";
            statusCode: number | null;
            statusText: string;
            totalMs: number;
            byteCount: number;
            bodyText: string | null;
            truncated: boolean;
            error: string | null;
        }[];
    }>;
    getCollectionDependencyGraph(req: AuthedRequest, collectionId: string): import("../engines/p10-beyond/index.js").CollectionDependencyGraph;
}
