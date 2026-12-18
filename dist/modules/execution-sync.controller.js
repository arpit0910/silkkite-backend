var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
import { WebhookCaptures } from '../services/webhook-capture.js';
import { ConflictException } from '@nestjs/common';
import { HttpMonitorSchema } from '../services/http-monitor.js';
import { runNegativeChecks } from '../engines/security/negative-tests.js';
import { redactText } from '../engines/variable-engine/index.js';
import { createManagedSecretProvider } from '../services/managed-vault.js';
import { MonitorPolicySchema } from '../services/monitor-policy.js';
import { AiDiagnosticsSchema } from '../engines/p9-enterprise/ai-diagnostics.js';
import { allocateLoadWorkers, aggregateLoadResults, validateWorkerResult } from '../engines/collection-runner/distributed.js';
import { validateExecutionTarget } from '../engines/request-engine/egress.js';
import { MonitorService } from '../services/monitor.service.js';
import { applyImportSetup, ImportSetupSchema } from '../engines/import-export/setup.js';
import { All, BadRequestException, Body, Controller, Delete, ForbiddenException, HttpException, Get, Inject, NotFoundException, Param, Patch, Post, Query, Req, Res, UnauthorizedException, } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { Public, RequireRole } from '../auth/auth.guard.js';
import { newId } from '../auth/session.js';
import { CollectionSchema, ExecuteRequestPayloadSchema, FolderSchema, RequestDefinitionSchema, SyncOperationSchema, VariableEntrySchema, } from '../contracts/index.js';
import { parseIterationData, runCollection, runLoadTest } from '../engines/collection-runner/index.js';
import { formatHtmlReport, formatJunitReport } from '../engines/collection-runner/reporters.js';
import { generateAiArtifact, generateStaticDocsHtml, ProxyCaptureManager, } from '../engines/p9-enterprise/index.js';
import { buildCollectionDependencyGraph } from '../engines/p10-beyond/index.js';
import { exportNativeCollection, exportOpenApi3Collection, exportPostmanV21Collection, extractMissingCollectionVariables, importPostmanCollection, importPostmanEnvironment, parseCurlCommand, scanCollectionSecrets, } from '../engines/import-export/index.js';
import { importAsyncApi, importOpenApi3 } from '../engines/import-export/openapi.js';
import { importBrunoFile, importHarCollection, importInsomniaCollection, } from '../engines/import-export/additional-formats.js';
import { prepareAndExecuteHttpRequest } from '../engines/request-engine/index.js';
import { AccessControlInputSchema, resolveAccessIdentities, runAccessControlChecks } from '../engines/security/access-control.js';
import { inspectSseStream, inspectWebSocket, invokeGrpcUnary, parseProtoSchema } from '../engines/protocol-engine/streams.js';
import { ControlPlaneStore } from '../storage/control-plane-store.js';
const ImportPayloadSchema = z.object({
    workspaceId: z.string().min(1),
    format: z.enum(['postman-v2.1', 'postman-environment', 'postpecker-native', 'curl', 'openapi-3', 'asyncapi', 'har', 'insomnia', 'bruno']),
    content: z.string().min(1).max(10_485_760),
    collectionId: z.string().optional(),
    setupVariables: ImportSetupSchema.default([]),
});
const ExportPayloadSchema = z.object({
    collectionId: z.string().min(1),
    format: z.enum(['postpecker-native', 'postman-v2.1', 'openapi-3']).default('postpecker-native'),
});
const SyncPushSchema = z.object({
    workspaceId: z.string().min(1),
    operations: z.array(SyncOperationSchema).max(200),
});
const RunCollectionSchema = z.object({
    summaryOnly: z.boolean().default(false),
    requestIds: z.array(z.string().min(1)).min(1).optional(),
    setupRequestId: z.string().min(1).optional(),
    cleanupRequestId: z.string().min(1).optional(),
    environmentVariables: z.array(VariableEntrySchema).default([]),
    iterationDataFormat: z.enum(['json', 'csv']).optional(),
    iterationDataContent: z.string().max(1_048_576).optional(),
    stopOnError: z.boolean().default(false),
});
let ExecutionAndSyncController = class ExecutionAndSyncController {
    store;
    monitors;
    activeControllers = new Map();
    activeLoadTests = new Map();
    webhookCaptures;
    mockLogs = new Map();
    statefulMockStore = new Map();
    constructor(store, monitors) {
        this.store = store;
        this.monitors = monitors;
        this.webhookCaptures = new WebhookCaptures(store);
    }
    async executeRequest(req, rawBody, response) {
        const payload = ExecuteRequestPayloadSchema.parse(rawBody);
        const col = this.store.sqlite.getCollection(payload.request.collectionId);
        if (payload.request.collectionId !== null && (!col || col.workspaceId !== payload.request.workspaceId))
            throw new NotFoundException({ code: 'COLLECTION_NOT_FOUND', message: 'Collection not found' });
        const storedRequest = this.store.sqlite.getRequest(payload.request.id);
        if (storedRequest && storedRequest.workspaceId !== payload.request.workspaceId)
            throw new NotFoundException({ code: 'REQUEST_NOT_FOUND', message: 'Request not found' });
        const wsByOrg = this.store.getWorkspaceForOrg(payload.request.workspaceId, req.authUser.organisationId);
        const isLinkedCol = !wsByOrg && this.store.sqlite.isUserLinkedToCollection(req.authUser.userId, payload.request.collectionId);
        const ws = wsByOrg ?? (isLinkedCol ? this.store.sqlite.listWorkspaces().find((w) => w.id === payload.request.workspaceId) : null);
        if (!ws)
            throw new NotFoundException({ code: 'WORKSPACE_NOT_FOUND', message: 'Workspace not found' });
        if (payload.environmentId && (!wsByOrg || !this.store.getEnvironmentForOrg(payload.environmentId, ws.id, req.authUser.organisationId))) {
            throw new NotFoundException({ code: 'ENVIRONMENT_NOT_FOUND', message: 'Environment not found' });
        }
        const runId = newId('run');
        const controller = new AbortController();
        this.activeControllers.set(runId, { controller, organisationId: req.authUser.organisationId });
        const onClose = () => { if (!response.writableEnded)
            controller.abort(); };
        response.once('close', onClose);
        const effectiveCollectionVars = col ? (payload.collectionVariables.length > 0 ? payload.collectionVariables : col.variables) : [];
        const vault = createManagedSecretProvider(this.store.sqlite, ws.id, wsByOrg ? req.authUser.userId : '');
        try {
            const result = await prepareAndExecuteHttpRequest({
                runId,
                request: payload.request,
                scopes: {
                    global: payload.globalVariables,
                    collection: effectiveCollectionVars,
                    environment: payload.environmentVariables,
                    iterationData: payload.iterationData,
                },
                collectionAuth: col?.auth,
                workspaceAuth: wsByOrg ? ws.defaultAuth : { type: 'none' },
                executionMode: 'backend-runner',
                secretProvider: wsByOrg ? vault.provider : undefined,
                signal: controller.signal,
                allowUrlHost: async (url) => { vault.checkTarget(url); await validateExecutionTarget(url); },
                clientCertificates: wsByOrg ? this.store.sqlite.listClientCertificates(ws.id) : [],
                onScriptVariables: ({ collectionUpdates, collectionUnsets, environmentUpdates, environmentUnsets }) => {
                    const currentCol = wsByOrg && col ? this.store.getCollectionForOrg(col.id, req.authUser.organisationId) : null;
                    if (currentCol && (Object.keys(collectionUpdates).length > 0 || collectionUnsets.length > 0)) {
                        const nextVars = currentCol.variables.filter((v) => !collectionUnsets.includes(v.key));
                        for (const [k, v] of Object.entries(collectionUpdates)) {
                            if ([...vault.sensitiveValues].some(secret => secret && v.includes(secret)))
                                continue;
                            const idx = nextVars.findIndex((item) => item.key === k);
                            if (idx >= 0) {
                                nextVars[idx] = { ...nextVars[idx], value: v, enabled: true };
                            }
                            else {
                                nextVars.push({ id: newId('var'), key: k, value: v, isSecret: false, enabled: true });
                            }
                        }
                        this.store.sqlite.saveCollection({ ...currentCol, variables: nextVars }, currentCol.version);
                    }
                    if (payload.environmentId &&
                        (Object.keys(environmentUpdates).length > 0 || environmentUnsets.length > 0)) {
                        const env = this.store.sqlite.listEnvironments(ws.id).find((e) => e.id === payload.environmentId);
                        if (env) {
                            const nextEnvVars = env.variables.filter((v) => !environmentUnsets.includes(v.key));
                            for (const [k, v] of Object.entries(environmentUpdates)) {
                                if ([...vault.sensitiveValues].some(secret => secret && v.includes(secret)))
                                    continue;
                                const idx = nextEnvVars.findIndex((item) => item.key === k);
                                if (idx >= 0) {
                                    nextEnvVars[idx] = { ...nextEnvVars[idx], value: v, enabled: true };
                                }
                                else {
                                    nextEnvVars.push({ id: newId('var'), key: k, value: v, isSecret: false, enabled: true });
                                }
                            }
                            this.store.sqlite.saveEnvironment({ ...env, variables: nextEnvVars });
                        }
                    }
                },
            });
            const persistBodies = process.env.PERSIST_HISTORY_BODIES === 'true';
            const redactedForHistory = {
                ...result,
                headers: result.headers.map((h) => h.name.toLowerCase() === 'set-cookie' ? { ...h, value: '***REDACTED***' } : h),
                cookies: result.cookies.map((c) => ({ ...c, value: '***REDACTED***' })),
                bodyText: persistBodies ? result.bodyText : null,
                bodyBase64: persistBodies && vault.sensitiveValues.size === 0 ? result.bodyBase64 : null,
            };
            this.store.sqlite.recordRunHistory(ws.id, JSON.parse(JSON.stringify(redactedForHistory, (_key, value) => typeof value === 'string' ? redactText(value, vault.sensitiveValues) : value)));
            return result;
        }
        finally {
            response.off('close', onClose);
            this.activeControllers.delete(runId);
        }
    }
    async runCollectionEndpoint(req, collectionId, rawBody, response) {
        const input = RunCollectionSchema.parse(rawBody);
        const col = this.store.sqlite.getCollection(collectionId);
        if (!col)
            throw new NotFoundException({ code: 'COLLECTION_NOT_FOUND', message: 'Collection not found' });
        const ws = this.store.getWorkspaceForOrg(col.workspaceId, req.authUser.organisationId);
        if (!ws)
            throw new NotFoundException({ code: 'COLLECTION_NOT_FOUND', message: 'Collection not found' });
        const allRequests = this.store.sqlite.listRequests(collectionId);
        const lifecycleRequest = (id) => {
            if (!id)
                return undefined;
            const request = allRequests.find((item) => item.id === id && item.workspaceId === ws.id);
            if (!request)
                throw new NotFoundException({ code: 'REQUEST_NOT_FOUND', message: 'Lifecycle request must belong to this collection' });
            return request;
        };
        const setupRequest = lifecycleRequest(input.setupRequestId);
        const cleanupRequest = lifecycleRequest(input.cleanupRequestId);
        if (input.requestIds?.some((id) => !allRequests.some((request) => request.id === id)))
            throw new NotFoundException({ code: 'REQUEST_NOT_FOUND', message: 'Selected request not found in collection' });
        const selectedRequests = input.requestIds?.length
            ? input.requestIds
                .map((id) => allRequests.find((r) => r.id === id))
                .filter((r) => Boolean(r))
            : allRequests.sort((a, b) => a.sortOrder - b.sortOrder);
        const testRequests = selectedRequests.filter((request) => request.id !== setupRequest?.id && request.id !== cleanupRequest?.id);
        if (!testRequests.length)
            throw new BadRequestException({ code: 'EMPTY_TEST_SELECTION', message: 'Select at least one test request besides setup and cleanup' });
        let iterations = [{}];
        if (input.iterationDataFormat && input.iterationDataContent?.trim()) {
            try {
                iterations = parseIterationData(input.iterationDataFormat, input.iterationDataContent);
            }
            catch (err) {
                throw new BadRequestException({
                    code: 'INVALID_ITERATION_DATA',
                    message: err instanceof Error ? err.message : 'Invalid iteration data',
                });
            }
        }
        const runId = newId('crun');
        const controller = new AbortController();
        this.activeControllers.set(runId, { controller, organisationId: req.authUser.organisationId });
        const onClose = () => {
            if (!response.writableEnded)
                controller.abort();
        };
        response.once('close', onClose);
        try {
            const summary = await runCollection({
                secretRuntime: () => createManagedSecretProvider(this.store.sqlite, ws.id, req.authUser.userId),
                runId,
                requests: testRequests,
                setupRequest, cleanupRequest,
                scopes: {
                    environment: input.environmentVariables,
                    collection: col.variables,
                },
                workspaceAuth: ws.defaultAuth,
                collectionAuth: col.auth,
                iterations,
                stopOnError: input.stopOnError,
                signal: controller.signal,
                allowUrlHost: validateExecutionTarget,
            });
            return input.summaryOnly ? { ...summary, items: summary.items.map(item => ({ ...item, result: { ...item.result, bodyText: null, bodyBase64: null, headers: [], cookies: [], consoleOutput: [] } })) } : summary;
        }
        finally {
            response.off('close', onClose);
            this.activeControllers.delete(runId);
        }
    }
    async testAccessControl(req, collectionId, rawBody, response) {
        const input = AccessControlInputSchema.parse(rawBody);
        const col = this.store.getCollectionForOrg(collectionId, req.authUser.organisationId);
        if (!col)
            throw new NotFoundException({ code: 'COLLECTION_NOT_FOUND', message: 'Collection not found' });
        const request = this.store.sqlite.getRequest(input.requestId);
        if (!request || request.collectionId !== col.id || request.workspaceId !== col.workspaceId) {
            throw new NotFoundException({ code: 'REQUEST_NOT_FOUND', message: 'Saved request not found in this collection' });
        }
        if (request.protocol !== 'http' || request.method.toUpperCase() !== 'GET') {
            throw new BadRequestException({ code: 'UNSUPPORTED_SECURITY_REQUEST', message: 'Access-control checks currently support HTTP GET requests only.' });
        }
        const environment = input.environmentId
            ? this.store.getEnvironmentForOrg(input.environmentId, col.workspaceId, req.authUser.organisationId)
            : null;
        if (input.environmentId && !environment)
            throw new NotFoundException({ code: 'ENVIRONMENT_NOT_FOUND', message: 'Environment not found' });
        let identities;
        try {
            identities = resolveAccessIdentities(input.identities, { collection: col.variables, environment: environment?.variables ?? [] });
        }
        catch (error) {
            throw new BadRequestException({ code: 'IDENTITY_VARIABLE_MISSING', message: error instanceof Error ? error.message : 'Configure identity variables' });
        }
        const controller = new AbortController();
        const onClose = () => { if (!response.writableEnded)
            controller.abort(); };
        response.once('close', onClose);
        try {
            return await runAccessControlChecks({
                request, identities,
                scopes: { collection: col.variables, environment: environment?.variables ?? [] },
                signal: controller.signal, allowUrlHost: validateExecutionTarget,
            });
        }
        finally {
            response.off('close', onClose);
        }
    }
    async testNegativeValidation(req, collectionId, rawBody, response) {
        const body = z.object({ requestId: z.string(), specId: z.string(), environmentId: z.string().optional(), authorized: z.literal(true) }).parse(rawBody);
        const collection = this.store.getCollectionForOrg(collectionId, req.authUser.organisationId), request = this.store.getRequestForOrg(body.requestId, req.authUser.organisationId), spec = this.store.sqlite.getApiSpec(body.specId);
        if (!collection || !request || request.collectionId !== collection.id || !spec || spec.workspaceId !== collection.workspaceId)
            throw new NotFoundException({ code: 'SECURITY_INPUT_NOT_FOUND', message: 'Choose a request and specification from this workspace.' });
        if (request.protocol !== 'http' || request.method.toUpperCase() !== 'GET')
            throw new BadRequestException({ code: 'GET_REQUIRED', message: 'Negative validation requires a saved HTTP GET request.' });
        const workspace = this.store.getWorkspaceForOrg(collection.workspaceId, req.authUser.organisationId);
        const environment = body.environmentId ? this.store.getEnvironmentForOrg(body.environmentId, workspace.id, req.authUser.organisationId) : null;
        if (body.environmentId && !environment)
            throw new NotFoundException({ code: 'ENVIRONMENT_NOT_FOUND', message: 'Environment not found' });
        const controller = new AbortController(), close = () => { if (!response.writableEnded)
            controller.abort(); };
        response.once('close', close);
        try {
            return await runNegativeChecks({ request, content: spec.content, environment: environment?.variables ?? [], collectionVariables: collection.variables, collectionAuth: collection.auth, workspaceAuth: workspace.defaultAuth, signal: controller.signal, allowUrlHost: validateExecutionTarget, secretRuntime: () => createManagedSecretProvider(this.store.sqlite, workspace.id, req.authUser.userId) });
        }
        catch {
            throw new BadRequestException({ code: 'NEGATIVE_TEST_UNAVAILABLE', message: 'Check the specification, matching GET operation and request configuration.' });
        }
        finally {
            response.off('close', close);
        }
    }
    async loadTestCollection(req, collectionId, rawBody, response) {
        const input = z
            .object({
            virtualUsers: z.number().int().min(1).max(500).default(5),
            iterationsPerVu: z.number().int().min(1).max(100).default(5),
            profile: z.enum(['steady', 'burst-spam', 'spike', 'ramp-up']).default('steady'),
            thinkTimeMs: z.number().int().min(0).max(10_000).default(0),
            maxRequests: z.number().int().min(1).max(5000).optional(),
            environmentVariables: z.array(VariableEntrySchema).default([]),
            maxP95Ms: z.number().positive().optional(),
            minPassRate: z.number().min(0).max(100).optional(),
            distributed: z.boolean().default(false),
            includeLatencySamples: z.boolean().default(false),
            runnerIds: z.array(z.string()).default([]),
        })
            .parse(rawBody);
        const col = this.store.sqlite.getCollection(collectionId);
        if (!col)
            throw new NotFoundException({ code: 'COLLECTION_NOT_FOUND', message: 'Collection not found' });
        const ws = this.store.getWorkspaceForOrg(col.workspaceId, req.authUser.organisationId);
        if (!ws)
            throw new NotFoundException({ code: 'COLLECTION_NOT_FOUND', message: 'Collection not found' });
        const requests = this.store.sqlite.listRequests(collectionId).sort((a, b) => a.sortOrder - b.sortOrder);
        const organisationId = req.authUser.organisationId;
        const active = [...this.activeLoadTests.values()].reduce((sum, count) => sum + count, 0);
        if (active >= 4 || (this.activeLoadTests.get(organisationId) ?? 0) >= 1)
            throw new HttpException({ code: 'LOAD_CAPACITY_REACHED', message: 'Load-test capacity reached. Wait for the active run to finish or cancel it before retrying.' }, 429);
        this.activeLoadTests.set(organisationId, (this.activeLoadTests.get(organisationId) ?? 0) + 1);
        const controller = new AbortController();
        const onClose = () => {
            if (!response.writableEnded)
                controller.abort();
        };
        response.once('close', onClose);
        try {
            if (!input.distributed && input.virtualUsers > 50) {
                throw new BadRequestException({
                    code: 'VU_LIMIT_EXCEEDED',
                    message: 'Single-node load tests are capped at 50 VUs. Enable distributed mode with worker runners to scale up to 500 VUs.',
                });
            }
            const allRunners = this.store.sqlite.listRunnerNodes(ws.id).filter(r => r.status === 'online' && (!/^https?:/.test(r.endpointUrl) || Date.now() - Date.parse(r.lastHeartbeatAt) < 120_000));
            const selectedRunners = input.runnerIds.length > 0
                ? allRunners.filter((r) => input.runnerIds.includes(r.id))
                : allRunners;
            if (input.distributed) {
                let allocations;
                try {
                    allocations = allocateLoadWorkers(selectedRunners, input.virtualUsers);
                }
                catch (error) {
                    throw new BadRequestException({ code: 'INSUFFICIENT_RUNNER_CAPACITY', message: error.message });
                }
                const started = performance.now();
                const budget = input.maxRequests ?? 5000;
                if (budget < allocations.length)
                    throw new BadRequestException({ code: 'INVALID_REQUEST_BUDGET', message: 'Max requests must allow at least one request per selected worker.' });
                let remainingBudget = budget;
                const jobs = allocations.map((allocation, index) => {
                    const maxRequests = Math.floor(remainingBudget / (allocations.length - index));
                    remainingBudget -= maxRequests;
                    return { ...allocation, maxRequests };
                });
                try {
                    for (const { worker } of jobs)
                        if (/^https?:\/\//.test(worker.endpointUrl)) {
                            const endpoint = new URL(worker.endpointUrl);
                            const allowed = (process.env.REMOTE_RUNNER_ALLOWED_ORIGINS || '').split(',').map(value => value.trim());
                            if (endpoint.username || endpoint.password || endpoint.search || endpoint.hash || !allowed.includes(endpoint.origin))
                                throw new BadRequestException({ code: 'UNTRUSTED_RUNNER_ORIGIN', message: 'An operator must add this worker origin to REMOTE_RUNNER_ALLOWED_ORIGINS before platform credentials can be sent to it.' });
                            await validateExecutionTarget(endpoint);
                        }
                    const results = await Promise.all(jobs.map(async ({ worker, virtualUsers, maxRequests }) => {
                        let result;
                        if (/^https?:\/\//.test(worker.endpointUrl)) {
                            const remote = await fetch(`${worker.endpointUrl.replace(/\/+$/, '')}/api/v1/collections/${encodeURIComponent(collectionId)}/load-test`, {
                                method: 'POST', redirect: 'error', signal: AbortSignal.any([controller.signal, AbortSignal.timeout(180_000)]),
                                headers: { 'Content-Type': 'application/json', ...(req.headers.authorization ? { Authorization: req.headers.authorization } : {}) },
                                body: JSON.stringify({ virtualUsers, iterationsPerVu: input.iterationsPerVu, profile: input.profile, thinkTimeMs: input.thinkTimeMs, maxRequests, environmentVariables: input.environmentVariables, distributed: false, includeLatencySamples: true }),
                            });
                            if (!remote.ok)
                                throw new BadRequestException({ code: 'REMOTE_RUNNER_FAILED', message: `Worker ${worker.name} returned HTTP ${remote.status}.` });
                            result = await remote.json();
                        }
                        else {
                            result = await runLoadTest({ runId: newId('lrun'), requests, scopes: { environment: input.environmentVariables, collection: col.variables }, workspaceAuth: ws.defaultAuth, collectionAuth: col.auth, virtualUsers, iterationsPerVu: input.iterationsPerVu, profile: input.profile, thinkTimeMs: input.thinkTimeMs, maxRequests, signal: controller.signal, allowUrlHost: validateExecutionTarget, includeLatencySamples: true });
                        }
                        try {
                            result = validateWorkerResult(result, virtualUsers, maxRequests);
                        }
                        catch {
                            throw new BadRequestException({ code: 'INVALID_WORKER_RESULT', message: 'A worker returned incomplete results or exceeded its allocated capacity. Upgrade the worker and try again.' });
                        }
                        return { worker, result };
                    }));
                    const aggregate = aggregateLoadResults(results.map(item => item.result), Math.max(1, Math.round(performance.now() - started)), input.maxP95Ms, input.minPassRate);
                    return { runId: newId('dlrun'), distributed: true, profile: input.profile, virtualUsers: jobs.reduce((sum, job) => sum + job.virtualUsers, 0), ...aggregate, nodeMetrics: results.map(({ worker, result }) => ({ runnerId: worker.id, runnerName: worker.name, region: worker.region, virtualUsers: result.virtualUsers, totalRequests: result.totalRequests, passedRequests: result.passedRequests, failedRequests: result.failedRequests, avgMs: result.latencyMs.avg, p95Ms: result.latencyMs.p95 })) };
                }
                catch (error) {
                    controller.abort();
                    if (error instanceof BadRequestException)
                        throw error;
                    throw new BadRequestException({ code: 'DISTRIBUTED_RUN_FAILED', message: 'A worker could not complete this run. Check worker connectivity, execution policy, timeout and version compatibility before trying again.' });
                }
            }
            return await runLoadTest({
                runId: newId('lrun'),
                requests,
                scopes: { environment: input.environmentVariables, collection: col.variables },
                workspaceAuth: ws.defaultAuth,
                collectionAuth: col.auth,
                virtualUsers: input.virtualUsers,
                includeLatencySamples: input.includeLatencySamples,
                iterationsPerVu: input.iterationsPerVu,
                profile: input.profile,
                thinkTimeMs: input.thinkTimeMs,
                maxRequests: input.maxRequests,
                maxP95Ms: input.maxP95Ms,
                minPassRate: input.minPassRate,
                signal: controller.signal,
                allowUrlHost: validateExecutionTarget,
            });
        }
        finally {
            response.off('close', onClose);
            const remaining = (this.activeLoadTests.get(organisationId) ?? 1) - 1;
            if (remaining)
                this.activeLoadTests.set(organisationId, remaining);
            else
                this.activeLoadTests.delete(organisationId);
        }
    }
    scanSecrets(req, collectionId) {
        const col = this.store.getCollectionForOrg(collectionId, req.authUser.organisationId);
        if (!col)
            throw new NotFoundException({ code: 'COLLECTION_NOT_FOUND', message: 'Collection not found' });
        const requests = this.store.sqlite.listRequests(collectionId);
        return { findings: scanCollectionSecrets(col, requests) };
    }
    cancelRun(req, id) {
        const entry = this.activeControllers.get(id);
        if (!entry)
            return { cancelled: false, runId: id };
        if (entry.organisationId !== req.authUser.organisationId) {
            throw new ForbiddenException({ code: 'CROSS_TENANT_DENIED', message: 'Cannot cancel another tenant run' });
        }
        entry.controller.abort();
        return { cancelled: true, runId: id };
    }
    listHistory(req, workspaceId) {
        const workspaces = this.store.listWorkspacesForOrg(req.authUser.organisationId);
        const targetWs = workspaceId ? workspaces.find((w) => w.id === workspaceId) : workspaces[0];
        if (!targetWs)
            throw new NotFoundException({ code: 'WORKSPACE_NOT_FOUND', message: 'Workspace not found' });
        return { items: this.store.sqlite.listRunHistory(targetWs.id) };
    }
    previewImport(req, rawBody) {
        const input = ImportPayloadSchema.parse(rawBody);
        const ws = this.store.getWorkspaceForOrg(input.workspaceId, req.authUser.organisationId);
        if (!ws)
            throw new NotFoundException({ code: 'WORKSPACE_NOT_FOUND', message: 'Workspace not found' });
        try {
            if (input.format === 'curl') {
                return parseCurlCommand(input.content, ws.id, input.collectionId ?? newId('col'));
            }
            if (input.format === 'bruno') {
                return importBrunoFile(input.content, ws.id);
            }
            if (input.format === 'openapi-3') {
                return importOpenApi3(input.content, ws.id);
            }
            if (input.format === 'asyncapi') {
                return importAsyncApi(input.content, ws.id);
            }
            const parsedJson = JSON.parse(input.content);
            if (input.format === 'postman-v2.1')
                return importPostmanCollection(parsedJson, ws.id);
            if (input.format === 'postpecker-native') {
                const native = parsedJson;
                if (!native.collection || !Array.isArray(native.requests)) {
                    throw new Error('Native Postpecker export must contain collection and requests[]');
                }
                const newColId = newId('col');
                return {
                    format: 'postpecker-native',
                    collection: CollectionSchema.parse({ ...native.collection, id: newColId, workspaceId: ws.id, version: 1 }),
                    folders: (native.folders ?? []).map((f) => FolderSchema.parse({ ...f, id: newId('fol'), collectionId: newColId, workspaceId: ws.id, version: 1 })),
                    requests: native.requests.map((r) => RequestDefinitionSchema.parse({ ...r, id: newId('req'), collectionId: newColId, workspaceId: ws.id, version: 1 })),
                    environment: undefined,
                    examples: [],
                    warnings: [],
                    unsupportedFeatures: [],
                    quarantinedScriptCount: 0,
                };
            }
            if (input.format === 'har')
                return importHarCollection(parsedJson, ws.id);
            if (input.format === 'insomnia')
                return importInsomniaCollection(parsedJson, ws.id);
            return importPostmanEnvironment(parsedJson, ws.id);
        }
        catch (err) {
            throw new BadRequestException({
                code: 'IMPORT_PARSE_ERROR',
                message: err instanceof Error ? err.message : 'Failed to parse import content',
            });
        }
    }
    async previewImportFromUrl(req, rawBody) {
        const input = z
            .object({
            workspaceId: z.string().min(1),
            url: z.string().url().max(2048),
            format: z
                .enum(['postman-v2.1', 'postman-environment', 'postpecker-native', 'curl', 'openapi-3', 'asyncapi', 'har', 'insomnia', 'bruno'])
                .default('openapi-3'),
        })
            .parse(rawBody);
        const ws = this.store.getWorkspaceForOrg(input.workspaceId, req.authUser.organisationId);
        if (!ws)
            throw new NotFoundException({ code: 'WORKSPACE_NOT_FOUND', message: 'Workspace not found' });
        let currentUrl;
        try {
            currentUrl = new URL(input.url);
        }
        catch {
            throw new BadRequestException({ code: 'INVALID_URL', message: 'Invalid import URL' });
        }
        if (currentUrl.username || currentUrl.password) {
            throw new BadRequestException({
                code: 'DISALLOWED_CREDENTIALS',
                message: 'Import URLs must not contain embedded username or password credentials',
            });
        }
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 10_000);
        let response = null;
        try {
            for (let hop = 0; hop <= 5; hop += 1) {
                await validateExecutionTarget(currentUrl);
                const res = await fetch(currentUrl.toString(), {
                    method: 'GET',
                    redirect: 'manual',
                    signal: controller.signal,
                    headers: { Accept: 'application/json, application/yaml, text/yaml, text/plain, */*' },
                });
                if (res.status >= 300 && res.status < 400) {
                    const location = res.headers.get('location');
                    if (!location) {
                        throw new BadRequestException({ code: 'INVALID_REDIRECT', message: 'Redirect response missing Location header' });
                    }
                    if (hop === 5) {
                        throw new BadRequestException({ code: 'TOO_MANY_REDIRECTS', message: 'Too many redirects while fetching import URL' });
                    }
                    currentUrl = new URL(location, currentUrl);
                    if (currentUrl.username || currentUrl.password) {
                        throw new BadRequestException({
                            code: 'DISALLOWED_CREDENTIALS',
                            message: 'Redirect target must not contain embedded credentials',
                        });
                    }
                    continue;
                }
                response = res;
                break;
            }
        }
        catch (err) {
            if (err instanceof BadRequestException)
                throw err;
            const errObj = err;
            throw new BadRequestException({
                code: errObj?.code ?? 'URL_FETCH_FAILED',
                message: errObj?.message || 'Failed to fetch import URL',
            });
        }
        finally {
            clearTimeout(timer);
        }
        if (!response || !response.ok) {
            throw new BadRequestException({
                code: 'URL_FETCH_FAILED',
                message: `Import URL returned HTTP ${response?.status ?? 'error'}`,
            });
        }
        const contentLength = Number(response.headers.get('content-length') ?? 0);
        const maxBytes = 5 * 1024 * 1024;
        if (contentLength > maxBytes) {
            throw new BadRequestException({
                code: 'IMPORT_TOO_LARGE',
                message: `Import document exceeds 5 MB limit (${contentLength} bytes)`,
            });
        }
        const fetchedContent = await response.text();
        if (Buffer.byteLength(fetchedContent, 'utf8') > maxBytes) {
            throw new BadRequestException({
                code: 'IMPORT_TOO_LARGE',
                message: 'Import document exceeds 5 MB limit',
            });
        }
        const preview = this.previewImport(req, {
            workspaceId: input.workspaceId,
            format: input.format,
            content: fetchedContent,
        });
        return {
            ...preview,
            fetchedContent,
            sourceUrl: `${currentUrl.origin}${currentUrl.pathname}`,
        };
    }
    commitImport(req, rawBody) {
        if (!req.headers.authorization?.startsWith('Bearer ')) {
            throw new UnauthorizedException({
                code: 'AUTH_REQUIRED',
                message: 'Please sign in before importing collections',
            });
        }
        const input = ImportPayloadSchema.parse(rawBody);
        const ws = this.store.getWorkspaceForOrg(input.workspaceId, req.authUser.organisationId);
        if (!ws)
            throw new NotFoundException({ code: 'WORKSPACE_NOT_FOUND', message: 'Workspace not found' });
        if (input.collectionId) {
            const target = this.store.getCollectionForOrg(input.collectionId, req.authUser.organisationId);
            if (!target || target.workspaceId !== ws.id)
                throw new NotFoundException({ code: 'COLLECTION_NOT_FOUND', message: 'Collection not found' });
            if (input.setupVariables.length)
                throw new BadRequestException({ code: 'IMPORT_SETUP_TARGET', message: 'Configure variables when importing a new collection or environment' });
        }
        const preview = this.previewImport(req, rawBody);
        const inheritedAuth = [...(preview.collection ? [preview.collection.auth] : []), ...preview.folders.map((folder) => folder.auth)];
        const discoveredVars = extractMissingCollectionVariables(preview.requests, [...(preview.collection?.variables ?? []), ...(preview.environment?.variables ?? [])], 'import-setup', inheritedAuth);
        const allowedKeys = discoveredVars.map((v) => v.key);
        let configuredVars;
        let configuredEnvironment;
        try {
            configuredVars = applyImportSetup(extractMissingCollectionVariables(preview.requests, preview.collection?.variables ?? [], 'import-col', inheritedAuth), input.setupVariables, allowedKeys);
            if (preview.environment)
                configuredEnvironment = applyImportSetup(extractMissingCollectionVariables(preview.requests, preview.environment.variables, 'import-env', inheritedAuth), input.setupVariables, allowedKeys);
        }
        catch (error) {
            throw new BadRequestException({ code: 'IMPORT_SETUP_INVALID', message: error instanceof Error ? error.message : 'Invalid import setup' });
        }
        let targetColId = input.collectionId;
        let savedCollectionVars = [];
        if (preview.collection) {
            const freshColId = newId('col');
            const enrichedCollection = {
                ...preview.collection,
                id: freshColId,
                workspaceId: ws.id,
                version: 1,
                variables: configuredVars.map((v) => ({ ...v, id: newId('cvar') })),
            };
            const savedCol = this.store.sqlite.saveCollection(enrichedCollection);
            targetColId = savedCol.id;
            savedCollectionVars = savedCol.variables;
        }
        else if (preview.requests.length > 0 && !targetColId) {
            const freshColId = newId('col');
            const extractedVars = configuredVars.map((v) => ({ ...v, id: newId('cvar') }));
            const col = this.store.sqlite.saveCollection({
                id: freshColId,
                workspaceId: ws.id,
                name: 'Imported cURL Requests',
                description: '',
                auth: { type: 'none' },
                scripts: { preRequest: { code: '', approved: true }, postResponse: { code: '', approved: true } },
                variables: extractedVars,
                sortOrder: 0,
                version: 1,
            });
            targetColId = col.id;
            savedCollectionVars = col.variables;
        }
        const folderIdMap = new Map();
        for (const folder of preview.folders) {
            folderIdMap.set(folder.id, newId('fld'));
        }
        for (const folder of preview.folders) {
            this.store.sqlite.saveFolder({
                ...folder,
                id: folderIdMap.get(folder.id),
                workspaceId: ws.id,
                collectionId: targetColId,
                parentFolderId: folder.parentFolderId ? (folderIdMap.get(folder.parentFolderId) ?? null) : null,
                version: 1,
            });
        }
        const requestIdMap = new Map();
        for (const request of preview.requests) {
            const freshReqId = newId('req');
            requestIdMap.set(request.id, freshReqId);
            this.store.sqlite.saveRequest({
                ...request,
                id: freshReqId,
                workspaceId: ws.id,
                collectionId: targetColId,
                folderId: request.folderId ? (folderIdMap.get(request.folderId) ?? null) : null,
                version: 1,
            });
        }
        for (const ex of preview.examples) {
            this.store.sqlite.saveExample({
                ...ex,
                id: newId('ex'),
                workspaceId: ws.id,
                requestId: requestIdMap.get(ex.requestId) ?? ex.requestId,
            });
        }
        let importedEnvironmentId;
        if (preview.environment) {
            const savedEnvironment = this.store.sqlite.saveEnvironment({
                ...preview.environment,
                id: newId('env'),
                workspaceId: ws.id,
                variables: configuredEnvironment.map((v) => ({ ...v, id: newId('evar') })),
                version: 1,
            });
            importedEnvironmentId = savedEnvironment.id;
        }
        else if (savedCollectionVars.length > 0) {
            const targetEnvName = `${preview.collection?.name ?? 'Imported Collection'} Env`;
            const existingEnvs = this.store.sqlite.listEnvironments(ws.id);
            const matchingEnv = existingEnvs.find((e) => e.name === targetEnvName);
            if (matchingEnv && input.setupVariables.length === 0) {
                importedEnvironmentId = matchingEnv.id;
                const mergedVars = [...matchingEnv.variables];
                for (const cv of savedCollectionVars) {
                    if (!mergedVars.some((ev) => ev.key === cv.key)) {
                        mergedVars.push({ ...cv, id: newId('evar') });
                    }
                }
                this.store.sqlite.saveEnvironment({
                    ...matchingEnv,
                    variables: mergedVars,
                    version: matchingEnv.version + 1,
                });
            }
            else {
                const hasActiveEnv = existingEnvs.some((e) => e.isActive);
                let environmentName = targetEnvName;
                for (let suffix = 2; existingEnvs.some((env) => env.name === environmentName); suffix++)
                    environmentName = `${targetEnvName} (${suffix})`;
                const savedEnvironment = this.store.sqlite.saveEnvironment({
                    id: newId('env'),
                    workspaceId: ws.id,
                    name: environmentName,
                    isActive: !hasActiveEnv,
                    variables: savedCollectionVars.map((v) => ({ ...v, id: newId('evar') })),
                    version: 1,
                });
                importedEnvironmentId = savedEnvironment.id;
            }
        }
        this.store.recordAudit({
            organisationId: req.authUser.organisationId,
            actorId: req.authUser.userId,
            action: 'import.committed',
            resourceType: 'workspace',
            resourceId: ws.id,
            metadata: {
                format: preview.format,
                requestCount: preview.requests.length,
                quarantinedScripts: preview.quarantinedScriptCount,
            },
        });
        return { committed: true, collectionId: targetColId, environmentId: importedEnvironmentId, preview };
    }
    exportCollection(req, rawBody) {
        const input = ExportPayloadSchema.parse(rawBody);
        const owned = this.store.getCollectionForOrg(input.collectionId, req.authUser.organisationId);
        const linked = !owned && this.store.sqlite.isUserLinkedToCollection(req.authUser.userId, input.collectionId)
            ? this.store.sqlite.getCollection(input.collectionId)
            : null;
        const col = owned ?? linked;
        if (!col)
            throw new NotFoundException({ code: 'COLLECTION_NOT_FOUND', message: 'Collection not found' });
        const folders = this.store.sqlite.listFolders(col.id);
        const requests = this.store.sqlite.listRequests(col.id);
        const examples = requests.flatMap((r) => this.store.sqlite.listExamples(r.id));
        this.store.recordAudit({
            organisationId: req.authUser.organisationId,
            actorId: req.authUser.userId,
            action: 'collection.exported',
            resourceType: 'collection',
            resourceId: col.id,
            metadata: { format: input.format },
        });
        if (input.format === 'postman-v2.1') {
            return exportPostmanV21Collection({ collection: col, folders, requests, examples });
        }
        if (input.format === 'openapi-3') {
            return exportOpenApi3Collection({ collection: col, folders, requests, examples });
        }
        return {
            document: exportNativeCollection({ collection: col, folders, requests, examples }),
            warnings: [],
        };
    }
    syncPush(req, rawBody) {
        const input = SyncPushSchema.parse(rawBody);
        const ws = this.store.getWorkspaceForOrg(input.workspaceId, req.authUser.organisationId);
        if (!ws)
            throw new NotFoundException({ code: 'WORKSPACE_NOT_FOUND', message: 'Workspace not found' });
        const accepted = [];
        const conflicts = [];
        for (const op of input.operations) {
            const dup = this.store.processedIdempotencyKeys.get(op.idempotencyKey);
            if (dup && (dup.organisationId !== req.authUser.organisationId || dup.workspaceId !== ws.id))
                throw new BadRequestException({ code: 'IDEMPOTENCY_SCOPE_MISMATCH', message: 'Use an idempotency key for this workspace.' });
            if (dup) {
                accepted.push({ operationId: op.operationId, revision: dup.revision, sequence: dup.sequence });
                continue;
            }
            if (op.entityType === 'request') {
                const existing = this.store.sqlite.getRequest(op.entityId);
                if (existing && existing.workspaceId !== ws.id)
                    throw new NotFoundException({ code: 'REQUEST_NOT_FOUND', message: 'Request not found' });
                if (op.action === 'create' && existing)
                    throw new BadRequestException({ code: 'REQUEST_EXISTS', message: 'This request already exists.' });
                if (op.action !== 'create' && !existing)
                    throw new NotFoundException({ code: 'REQUEST_NOT_FOUND', message: 'Request not found' });
                let candidate;
                if (op.action !== 'delete') {
                    const changes = (op.payload ?? {});
                    if (changes.workspaceId !== undefined && changes.workspaceId !== ws.id)
                        throw new BadRequestException({ code: 'WORKSPACE_MISMATCH', message: 'Request workspace cannot change.' });
                    const changedCollection = Object.hasOwn(changes, 'collectionId') && changes.collectionId !== existing?.collectionId;
                    candidate = RequestDefinitionSchema.parse({ ...existing, ...changes, id: op.entityId, workspaceId: ws.id,
                        ...(changedCollection && !Object.hasOwn(changes, 'folderId') ? { folderId: null } : {}) });
                    const collection = this.store.getCollectionForOrg(candidate.collectionId, req.authUser.organisationId);
                    if (candidate.collectionId !== null && (!collection || collection.workspaceId !== ws.id))
                        throw new NotFoundException({ code: 'COLLECTION_NOT_FOUND', message: 'Collection not found' });
                    if (candidate.folderId) {
                        const folder = this.store.getFolderForOrg(candidate.folderId, req.authUser.organisationId);
                        if (!collection || !folder || folder.workspaceId !== ws.id || folder.collectionId !== collection.id)
                            throw new NotFoundException({ code: 'FOLDER_NOT_FOUND', message: 'Folder not found' });
                    }
                }
                if ((op.action === 'update' || op.action === 'delete') && existing && existing.version !== op.baseRevision) {
                    conflicts.push({
                        operationId: op.operationId,
                        entityType: op.entityType,
                        entityId: op.entityId,
                        baseRevision: op.baseRevision,
                        serverRevision: existing.version,
                        serverState: existing,
                    });
                    continue;
                }
                if (op.action === 'delete') {
                    this.store.sqlite.deleteRequest(op.entityId);
                    const ev = this.store.appendSyncEvent({
                        organisationId: req.authUser.organisationId,
                        workspaceId: ws.id,
                        entityType: 'request',
                        entityId: op.entityId,
                        action: 'delete',
                        revision: (existing?.version ?? op.baseRevision) + 1,
                        payload: {},
                        idempotencyKey: op.idempotencyKey,
                        actorId: req.authUser.userId,
                    });
                    accepted.push({ operationId: op.operationId, revision: ev.revision, sequence: ev.sequence });
                }
                else {
                    const saved = this.store.sqlite.saveRequest(candidate, existing ? op.baseRevision : undefined);
                    const ev = this.store.appendSyncEvent({
                        organisationId: req.authUser.organisationId,
                        workspaceId: ws.id,
                        entityType: 'request',
                        entityId: saved.id,
                        action: op.action,
                        revision: saved.version,
                        payload: saved,
                        idempotencyKey: op.idempotencyKey,
                        actorId: req.authUser.userId,
                    });
                    accepted.push({ operationId: op.operationId, revision: saved.version, sequence: ev.sequence });
                }
            }
        }
        return { accepted, conflicts };
    }
    syncPull(req, workspaceId, cursorRaw = '0') {
        const ws = this.store.getWorkspaceForOrg(workspaceId, req.authUser.organisationId);
        if (!ws)
            throw new NotFoundException({ code: 'WORKSPACE_NOT_FOUND', message: 'Workspace not found' });
        const cursor = Number(cursorRaw) || 0;
        const events = this.store.syncEvents.filter((e) => e.organisationId === req.authUser.organisationId &&
            e.workspaceId === ws.id &&
            e.sequence > cursor);
        const nextCursor = events.length > 0 ? events[events.length - 1].sequence : cursor;
        return { cursor: nextCursor, events };
    }
    async inspectSse(rawBody, response) {
        const input = z
            .object({
            url: z.string().url(),
            headers: z.record(z.string(), z.string()).optional(),
            maxEvents: z.number().int().min(1).max(200).default(20),
            timeoutMs: z.number().int().min(100).max(30_000).default(5000),
        })
            .parse(rawBody);
        const controller = new AbortController();
        const onClose = () => {
            if (!response.writableEnded)
                controller.abort();
        };
        response.once('close', onClose);
        try {
            return await inspectSseStream({
                ...input,
                signal: controller.signal,
                allowUrlHost: validateExecutionTarget,
            });
        }
        finally {
            response.off('close', onClose);
        }
    }
    async inspectWs(rawBody, response) {
        const input = z
            .object({
            url: z.string().url(),
            messages: z.array(z.string()).max(50).default([]),
            maxMessages: z.number().int().min(1).max(200).default(20),
            timeoutMs: z.number().int().min(100).max(15_000).default(2000),
        })
            .parse(rawBody);
        const controller = new AbortController();
        const onClose = () => {
            if (!response.writableEnded)
                controller.abort();
        };
        response.once('close', onClose);
        try {
            return await inspectWebSocket({
                ...input,
                signal: controller.signal,
                allowUrlHost: validateExecutionTarget,
            });
        }
        finally {
            response.off('close', onClose);
        }
    }
    parseGrpcProto(rawBody) {
        const input = z.object({ proto: z.string().min(1).optional(), protoContent: z.string().min(1).optional() }).parse(rawBody);
        const protoText = input.proto ?? input.protoContent ?? '';
        if (!protoText.trim()) {
            throw new BadRequestException({ code: 'INVALID_PROTO', message: 'Proto schema is required' });
        }
        try {
            return parseProtoSchema(protoText);
        }
        catch (err) {
            throw new BadRequestException({
                code: 'INVALID_PROTO',
                message: err instanceof Error ? err.message : 'Invalid proto3 schema',
            });
        }
    }
    async invokeGrpc(rawBody, response) {
        const input = z
            .object({
            url: z.string().url(),
            service: z.string().min(1),
            method: z.string().min(1),
            payload: z.string().default('{}'),
            timeoutMs: z.number().int().min(200).max(15000).optional(),
        })
            .parse(rawBody);
        const controller = new AbortController();
        const onClose = () => { if (!response.writableEnded)
            controller.abort(); };
        response.once('close', onClose);
        try {
            return await invokeGrpcUnary({ ...input, signal: controller.signal, allowUrlHost: validateExecutionTarget });
        }
        finally {
            response.off('close', onClose);
        }
    }
    recordMockLog(workspaceId, method, path, statusCode, stateful) {
        const list = this.mockLogs.get(workspaceId) ?? [];
        list.unshift({
            id: newId('mlog'),
            method,
            path,
            statusCode,
            stateful,
            timestamp: new Date().toISOString(),
        });
        this.mockLogs.set(workspaceId, list.slice(0, 100));
    }
    listMockLogs(req, workspaceId) {
        const ws = this.store.getWorkspaceForOrg(workspaceId, req.authUser.organisationId);
        if (!ws)
            throw new NotFoundException({ code: 'WORKSPACE_NOT_FOUND', message: 'Workspace not found' });
        return { items: this.mockLogs.get(ws.id) ?? [] };
    }
    registerWebhook(req, rawBody) {
        const body = z.object({ workspaceId: z.string().min(1) }).parse(rawBody);
        return this.webhookCaptures.create(req.authUser.organisationId, body.workspaceId);
    }
    captureWebhook(token, req) {
        return this.webhookCaptures.capture(token, req);
    }
    listWebhookEvents(req, token) {
        return this.webhookCaptures.events(token, req.authUser.organisationId);
    }
    clearWebhookEvents(req, token) {
        return this.webhookCaptures.clear(token, req.authUser.organisationId);
    }
    async replayWebhookEvent(req, token, rawBody) {
        const body = z.object({ eventId: z.string().min(1), targetUrl: z.string().url() }).parse(rawBody);
        const event = this.webhookCaptures.event(token, req.authUser.organisationId, body.eventId);
        const headers = Object.entries(event.headers).filter(([key]) => ['content-type', 'accept'].includes(key.toLowerCase()))
            .map(([key, value], index) => ({ id: String(index), key, value, enabled: true }));
        const started = performance.now();
        const result = await prepareAndExecuteHttpRequest({ runId: newId('replay'), executionMode: 'backend-runner', signal: AbortSignal.timeout(10_000), allowUrlHost: validateExecutionTarget,
            request: RequestDefinitionSchema.parse({ id: newId('hook'), workspaceId: 'webhook-replay', collectionId: null, name: 'Webhook replay', method: event.method, urlTemplate: body.targetUrl,
                headers, auth: { type: 'none' }, body: ['GET', 'HEAD'].includes(event.method) ? { mode: 'none' } : { mode: 'raw', raw: event.body, language: 'text' },
                settings: { timeoutMs: 10_000, followRedirects: false, maxResponseBytes: 65_536, sendCookies: false, storeCookies: false, verifyTls: true } }) });
        if (result.error)
            throw new BadRequestException({ code: 'WEBHOOK_REPLAY_FAILED', message: 'Webhook replay failed. Check the target and network policy.' });
        return { statusCode: result.statusCode, durationMs: Math.round(performance.now() - started), responseText: (result.bodyText ?? '').slice(0, 2000) };
    }
    mockChaosByWorkspace = new Map();
    getMockChaos(workspaceId = 'ws-default') {
        return (this.mockChaosByWorkspace.get(workspaceId) ?? {
            enabled: false,
            delayMs: 350,
            failRate: 0.25,
            statusCode: 503,
        });
    }
    setMockChaos(rawBody) {
        const body = z
            .object({
            workspaceId: z.string().default('ws-default'),
            enabled: z.boolean().default(false),
            delayMs: z.number().int().min(0).max(5000).default(350),
            failRate: z.number().min(0).max(1).default(0.25),
            statusCode: z.number().int().min(400).max(599).default(503),
        })
            .parse(rawBody);
        const cfg = {
            enabled: body.enabled,
            delayMs: body.delayMs,
            failRate: body.failRate,
            statusCode: body.statusCode,
        };
        this.mockChaosByWorkspace.set(body.workspaceId, cfg);
        return cfg;
    }
    async serveMock(workspaceId, req, res) {
        const wsChaos = this.mockChaosByWorkspace.get(workspaceId);
        const delayMs = Math.min(5000, Math.max(0, Number(req.query.__delay ?? req.headers['x-mock-delay'] ?? (wsChaos?.enabled ? wsChaos.delayMs : 0)) || 0));
        if (delayMs > 0) {
            await new Promise((r) => setTimeout(r, delayMs));
        }
        const failRate = Math.min(1, Math.max(0, Number(req.query.__failRate ?? req.headers['x-mock-fail-rate'] ?? (wsChaos?.enabled ? wsChaos.failRate : 0)) || 0));
        const prefix = `/api/v1/mock/${workspaceId}`;
        const rawPath = req.path.startsWith(prefix) ? req.path.slice(prefix.length) || '/' : '/';
        const failStatus = wsChaos?.enabled ? wsChaos.statusCode : 503;
        if (failRate > 0 && Math.random() < failRate) {
            this.recordMockLog(workspaceId, req.method, rawPath, failStatus, false);
            res.status(failStatus).json({ code: 'MOCK_CHAOS_FAILURE', message: `Simulated mock chaos failure (${failStatus})` });
            return;
        }
        const isStateful = req.query.__stateful === 'true' || req.headers['x-mock-stateful'] === 'true';
        if (isStateful) {
            const storeKey = `${workspaceId}:${rawPath}`;
            const items = this.statefulMockStore.get(storeKey) ?? [];
            if (req.method === 'POST') {
                const record = {
                    id: newId('mitem'),
                    ...(req.body && typeof req.body === 'object' ? req.body : { value: req.body }),
                };
                items.push(record);
                this.statefulMockStore.set(storeKey, items);
                this.recordMockLog(workspaceId, req.method, rawPath, 201, true);
                res.status(201).json(record);
                return;
            }
            if (req.method === 'DELETE') {
                this.statefulMockStore.delete(storeKey);
                this.recordMockLog(workspaceId, req.method, rawPath, 200, true);
                res.status(200).json({ cleared: true });
                return;
            }
            if (req.method === 'GET') {
                this.recordMockLog(workspaceId, req.method, rawPath, 200, true);
                res.status(200).json({ items });
                return;
            }
        }
        const cols = this.store.sqlite.listCollections(workspaceId);
        const requests = cols.flatMap((c) => this.store.sqlite.listRequests(c.id));
        const matching = requests.filter((r) => {
            if (r.method.toUpperCase() !== req.method.toUpperCase())
                return false;
            try {
                const u = new URL(r.urlTemplate.replace(/\{\{[^}]+\}\}/g, 'http://mock.local'));
                return u.pathname === rawPath;
            }
            catch {
                return r.urlTemplate.endsWith(rawPath);
            }
        });
        if (matching.length === 0) {
            this.recordMockLog(workspaceId, req.method, rawPath, 404, false);
            res.status(404).json({ code: 'MOCK_NOT_FOUND', message: `No mock route for ${req.method} ${rawPath}` });
            return;
        }
        const withExample = matching
            .map((r) => ({ r, ex: this.store.sqlite.listExamples(r.id)[0] }))
            .find((x) => Boolean(x.ex));
        const matchedReq = withExample?.r ?? matching[0];
        const ex = withExample?.ex;
        if (!ex) {
            this.recordMockLog(workspaceId, req.method, rawPath, 200, false);
            res.status(200).json({ mock: true, requestId: matchedReq.id, message: 'No saved example; default 200 OK' });
            return;
        }
        for (const h of ex.headers) {
            if (h.enabled && h.key && h.key.toLowerCase() !== 'content-length')
                res.setHeader(h.key, h.value);
        }
        const interpolated = (ex.body ?? '')
            .replace(/\{\{\s*\$timestamp\s*\}\}/g, () => Math.floor(Date.now() / 1000).toString())
            .replace(/\{\{\s*\$isoTimestamp\s*\}\}/g, () => new Date().toISOString())
            .replace(/\{\{\s*\$(?:guid|uuid|randomUUID)\s*\}\}/g, () => crypto.randomUUID())
            .replace(/\{\{\s*\$randomInt\s*\}\}/g, () => String(Math.floor(Math.random() * 1001)))
            .replace(/\{\{\s*\$randomEmail\s*\}\}/g, () => `user.${randomBytes(3).toString('hex')}@example.com`)
            .replace(/\{\{\s*\$randomBoolean\s*\}\}/g, () => (Math.random() > 0.5 ? 'true' : 'false'))
            .replace(/\{\{\s*\$randomHexColor\s*\}\}/g, () => `#${randomBytes(3).toString('hex')}`)
            .replace(/\{\{\s*\$randomName\s*\}\}/g, () => {
            const names = ['Alice Johnson', 'Bob Smith', 'Carol Lee', 'David Kim', 'Eva Patel'];
            return names[Math.floor(Math.random() * names.length)];
        });
        this.recordMockLog(workspaceId, req.method, rawPath, ex.statusCode, false);
        res.status(ex.statusCode).send(interpolated);
    }
    listMonitors(req, workspaceId) {
        const ws = this.store.getWorkspaceForOrg(workspaceId, req.authUser.organisationId);
        if (!ws)
            throw new NotFoundException({ code: 'WORKSPACE_NOT_FOUND', message: 'Workspace not found' });
        return { items: this.store.sqlite.listMonitors(ws.id), schedulerEnabled: process.env.MONITOR_SCHEDULER_ENABLED !== 'false' };
    }
    createHttpMonitor(req, rawBody) {
        const input = z.object({ workspaceId: z.string().min(1), name: z.string().trim().min(1).max(120), intervalMinutes: z.number().int().min(1).max(10080).default(15), target: HttpMonitorSchema, alertWebhookUrl: z.string().url().optional(), notifyEmail: z.boolean().default(false), policy: MonitorPolicySchema.optional() }).parse(rawBody);
        const ws = this.store.getWorkspaceForOrg(input.workspaceId, req.authUser.organisationId);
        if (!ws)
            throw new NotFoundException({ code: 'WORKSPACE_NOT_FOUND', message: 'Workspace not found' });
        if (input.policy?.runnerId)
            throw new BadRequestException({ code: 'HTTP_RUNNER_UNSUPPORTED', message: 'Endpoint checks run from this backend.' });
        if (this.store.sqlite.listMonitors(ws.id).length >= 100)
            throw new BadRequestException({ code: 'MONITOR_LIMIT', message: 'This workspace has reached its limit of 100 monitors.' });
        const monitor = { id: newId('mon'), workspaceId: ws.id, collectionId: '', name: input.name, intervalMinutes: input.intervalMinutes, enabled: true, createdAt: new Date().toISOString() };
        this.store.sqlite.createHttpMonitor(monitor, input.target, input.alertWebhookUrl ?? null, input.policy ?? MonitorPolicySchema.parse({}), input.notifyEmail ? req.authUser.email : null);
        return { id: monitor.id };
    }
    updateMonitor(req, id, workspaceId, rawBody) {
        const ws = this.store.getWorkspaceForOrg(workspaceId, req.authUser.organisationId);
        if (!ws || !this.store.sqlite.listMonitors(workspaceId).some(m => m.id === id))
            throw new NotFoundException({ code: 'MONITOR_NOT_FOUND', message: 'Monitor not found' });
        const input = z.object({ name: z.string().trim().min(1).max(120), intervalMinutes: z.number().int().min(1).max(10080), enabled: z.boolean(), expectedVersion: z.number().int().min(1) }).parse(rawBody);
        if (!this.store.sqlite.updateMonitorSettings(id, workspaceId, input.expectedVersion, input))
            throw new ConflictException({ code: 'VERSION_CONFLICT', message: 'This monitor changed. Refresh and try again.' });
        return { updated: true };
    }
    createMonitor(req, rawBody) {
        const input = z
            .object({
            workspaceId: z.string().min(1),
            collectionId: z.string().min(1),
            name: z.string().min(1).max(120),
            intervalMinutes: z.number().int().min(1).max(10_080).default(60),
            alertWebhookUrl: z.string().url().optional(),
            policy: MonitorPolicySchema.optional(),
            notifyEmail: z.boolean().default(false),
        })
            .parse(rawBody);
        const ws = this.store.getWorkspaceForOrg(input.workspaceId, req.authUser.organisationId);
        if (!ws)
            throw new NotFoundException({ code: 'WORKSPACE_NOT_FOUND', message: 'Workspace not found' });
        const col = this.store.getCollectionForOrg(input.collectionId, req.authUser.organisationId);
        if (!col || col.workspaceId !== ws.id)
            throw new NotFoundException({ code: 'COLLECTION_NOT_FOUND', message: 'Collection not found' });
        if (input.policy?.runnerId && !this.store.sqlite.listRunnerNodes(ws.id).some(runner => runner.id === input.policy.runnerId))
            throw new NotFoundException({ code: 'RUNNER_NOT_FOUND', message: 'Choose a runner in this workspace.' });
        if (this.store.sqlite.listMonitors(ws.id).length >= 100)
            throw new BadRequestException({ code: 'MONITOR_LIMIT', message: 'This workspace has reached its limit of 100 monitors.' });
        const monitor = {
            id: newId('mon'),
            workspaceId: ws.id,
            collectionId: input.collectionId,
            name: input.name,
            intervalMinutes: input.intervalMinutes,
            enabled: true,
            createdAt: new Date().toISOString(),
        };
        this.store.sqlite.saveMonitor(monitor);
        this.store.sqlite.configureMonitor(monitor.id, input.alertWebhookUrl ?? null);
        this.store.sqlite.setMonitorEmail(monitor.id, input.notifyEmail ? req.authUser.email : null);
        this.store.sqlite.saveMonitorPolicy(monitor.id, input.policy ?? MonitorPolicySchema.parse({}));
        return monitor;
    }
    async triggerMonitor(req, id, workspaceId) {
        const ws = this.store.getWorkspaceForOrg(workspaceId, req.authUser.organisationId);
        if (!ws)
            throw new NotFoundException({ code: 'WORKSPACE_NOT_FOUND', message: 'Workspace not found' });
        const monitor = this.store.sqlite.listMonitors(ws.id).find((m) => m.id === id);
        if (!monitor)
            throw new NotFoundException({ code: 'MONITOR_NOT_FOUND', message: 'Monitor not found' });
        return this.monitors.execute(monitor.id, false);
    }
    monitorHistory(req, id, workspaceId) {
        const workspace = this.store.getWorkspaceForOrg(workspaceId, req.authUser.organisationId);
        if (!workspace || !this.store.sqlite.listMonitors(workspaceId).some(monitor => monitor.id === id))
            throw new NotFoundException({ code: 'MONITOR_NOT_FOUND', message: 'Monitor not found' });
        const monitor = this.store.sqlite.monitorExecution(id);
        return { items: this.store.sqlite.listMonitorSamples(id), ...this.store.sqlite.getMonitorPolicy(id), notifications: { emailEnabled: Boolean(monitor.notifyEmail), webhookConfigured: Boolean(monitor.alertWebhookUrl) } };
    }
    updateMonitorPolicy(req, id, workspaceId, rawBody) {
        const workspace = this.store.getWorkspaceForOrg(workspaceId, req.authUser.organisationId);
        if (!workspace || !this.store.sqlite.listMonitors(workspaceId).some(monitor => monitor.id === id))
            throw new NotFoundException({ code: 'MONITOR_NOT_FOUND', message: 'Monitor not found' });
        const policy = MonitorPolicySchema.parse(rawBody);
        if (policy.runnerId && this.store.sqlite.monitorTargetSummary(id).kind !== 'collection')
            throw new BadRequestException({ code: 'HTTP_RUNNER_UNSUPPORTED', message: 'Endpoint checks run from this backend.' });
        if (policy.runnerId && !this.store.sqlite.listRunnerNodes(workspaceId).some(runner => runner.id === policy.runnerId))
            throw new NotFoundException({ code: 'RUNNER_NOT_FOUND', message: 'Choose a runner in this workspace.' });
        this.store.sqlite.saveMonitorPolicy(id, policy);
        return { policy };
    }
    updateMonitorNotifications(req, id, workspaceId, rawBody) {
        const ws = this.store.getWorkspaceForOrg(workspaceId, req.authUser.organisationId);
        if (!ws || !this.store.sqlite.listMonitors(workspaceId).some(m => m.id === id))
            throw new NotFoundException({ code: 'MONITOR_NOT_FOUND', message: 'Monitor not found' });
        const input = z.object({ expectedVersion: z.number().int().min(1), notifyEmail: z.boolean(), alertWebhookUrl: z.string().url().nullable().optional() }).parse(rawBody);
        if (!this.store.sqlite.updateMonitorNotifications(id, workspaceId, input.expectedVersion, input.notifyEmail ? req.authUser.email : null, input.alertWebhookUrl))
            throw new ConflictException({ code: 'VERSION_CONFLICT', message: 'This monitor changed. Refresh and try again.' });
        return { updated: true };
    }
    updateMonitorPolicyPost(req, id, workspaceId, body) {
        return this.updateMonitorPolicy(req, id, workspaceId, body);
    }
    deleteMonitorPost(req, id, workspaceId) { return this.deleteMonitor(req, id, workspaceId); }
    deleteMonitor(req, id, workspaceId) {
        const ws = this.store.getWorkspaceForOrg(workspaceId, req.authUser.organisationId);
        if (!ws)
            throw new NotFoundException({ code: 'WORKSPACE_NOT_FOUND', message: 'Workspace not found' });
        const existing = this.store.sqlite.listMonitors(ws.id).find(monitor => monitor.id === id);
        if (!existing)
            throw new NotFoundException({ code: 'MONITOR_NOT_FOUND', message: 'Monitor not found' });
        if (existing.running)
            throw new ConflictException({ code: 'MONITOR_BUSY', message: 'Wait for the running check to finish before deleting.' });
        return { deleted: this.store.sqlite.deleteMonitor(ws.id, id) };
    }
    listRevisions(req, id) {
        const existing = this.store.getRequestForOrg(id, req.authUser.organisationId);
        if (!existing)
            throw new NotFoundException({ code: 'REQUEST_NOT_FOUND', message: 'Request not found' });
        return { items: this.store.sqlite.listRevisions(id) };
    }
    listComments(req, id) {
        const existing = this.store.getRequestForOrg(id, req.authUser.organisationId);
        if (!existing)
            throw new NotFoundException({ code: 'REQUEST_NOT_FOUND', message: 'Request not found' });
        return { items: this.store.sqlite.listComments(id) };
    }
    addComment(req, id, rawBody) {
        const existing = this.store.getRequestForOrg(id, req.authUser.organisationId);
        if (!existing)
            throw new NotFoundException({ code: 'REQUEST_NOT_FOUND', message: 'Request not found' });
        const input = z.object({ body: z.string().min(1).max(2000) }).parse(rawBody);
        const comment = {
            id: newId('cmt'),
            workspaceId: existing.workspaceId,
            requestId: id,
            authorEmail: req.authUser.email,
            body: input.body,
            createdAt: new Date().toISOString(),
        };
        this.store.sqlite.addComment(comment);
        return comment;
    }
    deleteComment(req, id, workspaceId) {
        const ws = this.store.getWorkspaceForOrg(workspaceId, req.authUser.organisationId);
        if (!ws)
            throw new NotFoundException({ code: 'WORKSPACE_NOT_FOUND', message: 'Workspace not found' });
        return { deleted: this.store.sqlite.deleteComment(ws.id, id) };
    }
    createShareLink(req, collectionId, rawBody) {
        const col = this.store.getCollectionForOrg(collectionId, req.authUser.organisationId);
        if (!col)
            throw new NotFoundException({ code: 'COLLECTION_NOT_FOUND', message: 'Collection not found' });
        const body = z
            .object({
            token: z.string().optional(),
            branding: z
                .object({
                title: z.string().optional(),
                logoUrl: z.string().optional(),
                accentColor: z.string().optional(),
                customCss: z.string().optional(),
                footerText: z.string().optional(),
            })
                .optional(),
            versions: z
                .array(z.object({
                version: z.string().min(1),
                label: z.string().optional(),
                collectionId: z.string().min(1),
            }))
                .optional(),
            hubCollectionIds: z.array(z.string()).optional(),
        })
            .parse(rawBody ?? {});
        const token = body.token?.trim() || `pp_share_${randomBytes(12).toString('hex')}`;
        const existingShare = this.store.sqlite.findShareLink(token);
        if (existingShare && (existingShare.collectionId !== col.id || existingShare.workspaceId !== col.workspaceId))
            throw new BadRequestException({ code: 'SHARE_TOKEN_IN_USE', message: 'This share token belongs to another collection.' });
        const linkedIds = [...(body.hubCollectionIds ?? []), ...(body.versions ?? []).map(item => item.collectionId)];
        if (linkedIds.some(id => this.store.sqlite.getCollection(id)?.workspaceId !== col.workspaceId))
            throw new BadRequestException({ code: 'INVALID_HUB_COLLECTION', message: 'Every docs version and hub collection must belong to this workspace.' });
        const config = {
            branding: body.branding ?? {},
            versions: body.versions && body.versions.length > 0
                ? body.versions
                : [{ version: 'v1', label: 'v1 (Latest)', collectionId: col.id }],
            hubCollectionIds: body.hubCollectionIds ?? [col.id],
        };
        const link = {
            token,
            workspaceId: col.workspaceId,
            collectionId: col.id,
            createdBy: req.authUser.email,
            createdAt: new Date().toISOString(),
            config,
        };
        this.store.sqlite.createShareLink(link);
        return link;
    }
    getSharedCollection(token, version) {
        const link = this.store.sqlite.findShareLink(token);
        if (!link)
            throw new NotFoundException({ code: 'SHARE_NOT_FOUND', message: 'Share link not found' });
        const cfg = (link.config ?? {});
        const versions = cfg.versions && cfg.versions.length > 0
            ? cfg.versions
            : [{ version: 'v1', label: 'v1 (Latest)', collectionId: link.collectionId }];
        const activeVersionEntry = (version ? versions.find((v) => v.version === version) : undefined) ?? versions[0];
        const targetColId = activeVersionEntry?.collectionId ?? link.collectionId;
        const col = this.store.sqlite.getCollection(targetColId);
        if (!col || col.workspaceId !== link.workspaceId)
            throw new NotFoundException({ code: 'COLLECTION_NOT_FOUND', message: 'Collection not found' });
        const requests = this.store.sqlite.listRequests(col.id);
        const hubCollections = (cfg.hubCollectionIds ?? [col.id])
            .map((cid) => this.store.sqlite.getCollection(cid))
            .filter((c) => Boolean(c && c.workspaceId === link.workspaceId))
            .map((c) => ({
            id: c.id,
            name: c.name,
            description: c.description,
            requests: this.store.sqlite.listRequests(c.id),
        }));
        return {
            ...exportNativeCollection({ collection: col, folders: [], requests, examples: [] }),
            hub: {
                branding: cfg.branding ?? {},
                versions,
                activeVersion: activeVersionEntry?.version ?? 'v1',
                hubCollections,
            },
        };
    }
    // --- P8-06: Distributed / Multi-Worker Runners ---
    listRunners(req, workspaceId) {
        const wsId = workspaceId ?? 'ws-default';
        const ws = this.store.getWorkspaceForOrg(wsId, req.authUser.organisationId);
        if (!ws)
            throw new NotFoundException({ code: 'WORKSPACE_NOT_FOUND', message: 'Workspace not found' });
        return { items: this.store.sqlite.listRunnerNodes(ws.id).map(node => ({ ...node, status: /^https?:/.test(node.endpointUrl) && Date.now() - Date.parse(node.lastHeartbeatAt) >= 120_000 ? 'offline' : node.status })) };
    }
    registerRunner(req, rawBody) {
        const body = z
            .object({
            workspaceId: z.string().default('ws-default'),
            name: z.string().min(1).max(120),
            region: z.string().min(1).default('us-east-1'),
            endpointUrl: z.string().default('local://worker'),
            maxVUs: z.number().int().min(10).max(500).default(100),
        })
            .parse(rawBody);
        const ws = this.store.getWorkspaceForOrg(body.workspaceId, req.authUser.organisationId);
        if (!ws)
            throw new NotFoundException({ code: 'WORKSPACE_NOT_FOUND', message: 'Workspace not found' });
        if (body.endpointUrl !== 'local://worker') {
            let endpoint;
            try {
                endpoint = new URL(body.endpointUrl);
            }
            catch {
                throw new BadRequestException({ code: 'INVALID_RUNNER_URL', message: 'Use local://worker or an absolute HTTP(S) worker URL.' });
            }
            if (!['http:', 'https:'].includes(endpoint.protocol) || endpoint.username || endpoint.password || endpoint.search || endpoint.hash)
                throw new BadRequestException({ code: 'INVALID_RUNNER_URL', message: 'Use an HTTP(S) worker URL without credentials, query or fragment.' });
        }
        const now = new Date().toISOString();
        return this.store.sqlite.upsertRunnerNode({
            id: newId('runner'),
            workspaceId: ws.id,
            name: body.name,
            region: body.region,
            endpointUrl: body.endpointUrl,
            status: 'online',
            maxVUs: Math.min(50, body.maxVUs),
            lastHeartbeatAt: now,
            capabilities: { loadTest: true, monitor: true },
            createdAt: now,
        });
    }
    heartbeatRunner(req, id, workspaceId) {
        const wsId = workspaceId ?? 'ws-default';
        const ws = this.store.getWorkspaceForOrg(wsId, req.authUser.organisationId);
        if (!ws)
            throw new NotFoundException({ code: 'WORKSPACE_NOT_FOUND', message: 'Workspace not found' });
        const nodes = this.store.sqlite.listRunnerNodes(ws.id);
        const node = nodes.find((n) => n.id === id);
        if (!node)
            throw new NotFoundException({ code: 'RUNNER_NOT_FOUND', message: 'Runner node not found' });
        return this.store.sqlite.upsertRunnerNode({
            ...node,
            status: 'online',
            lastHeartbeatAt: new Date().toISOString(),
        });
    }
    deleteRunner(req, id, workspaceId) {
        const wsId = workspaceId ?? 'ws-default';
        const ws = this.store.getWorkspaceForOrg(wsId, req.authUser.organisationId);
        if (!ws)
            throw new NotFoundException({ code: 'WORKSPACE_NOT_FOUND', message: 'Workspace not found' });
        if (!this.store.sqlite.listRunnerNodes(ws.id).some(node => node.id === id))
            throw new NotFoundException({ code: 'RUNNER_NOT_FOUND', message: 'Runner node not found' });
        return { deleted: this.store.sqlite.deleteRunnerNode(id) };
    }
    // --- P8-08: Local Agent Tunnel Registry ---
    activeTunnels = new Map();
    listTunnels(req, workspaceId) {
        const wsId = workspaceId ?? 'ws-default';
        const ws = this.store.getWorkspaceForOrg(wsId, req.authUser.organisationId);
        if (!ws)
            throw new NotFoundException({ code: 'WORKSPACE_NOT_FOUND', message: 'Workspace not found' });
        return {
            items: [...this.activeTunnels.values()].filter((t) => t.workspaceId === ws.id),
        };
    }
    registerTunnel(req, rawBody) {
        const body = z
            .object({
            workspaceId: z.string().default('ws-default'),
            name: z.string().min(1).default('Local Agent Tunnel'),
            localTarget: z.string().default('http://localhost:3000'),
        })
            .parse(rawBody ?? {});
        const ws = this.store.getWorkspaceForOrg(body.workspaceId, req.authUser.organisationId);
        if (!ws)
            throw new NotFoundException({ code: 'WORKSPACE_NOT_FOUND', message: 'Workspace not found' });
        throw new BadRequestException({ code: 'LOCAL_AGENT_PAIRING_REQUIRED', message: 'Run npm run agent on your computer, then pair it in Workspace Settings or Connection preflight. Tunnel registration does not establish a connection.' });
    }
    deleteTunnel(req, id) {
        const tunnel = this.activeTunnels.get(id);
        if (!tunnel || !this.store.getWorkspaceForOrg(tunnel.workspaceId, req.authUser.organisationId))
            throw new NotFoundException({ code: 'TUNNEL_NOT_FOUND', message: 'Tunnel not found' });
        return { deleted: this.activeTunnels.delete(id) };
    }
    // --- P9-01: HTTP Traffic Capture Proxy ---
    proxyCapture = new ProxyCaptureManager();
    listCaptureSessions(req, workspaceId) {
        const wsId = workspaceId ?? 'ws-default';
        const ws = this.store.getWorkspaceForOrg(wsId, req.authUser.organisationId);
        if (!ws)
            throw new NotFoundException({ code: 'WORKSPACE_NOT_FOUND', message: 'Workspace not found' });
        return { items: this.proxyCapture.listSessions(ws.id) };
    }
    async startCaptureSession(req, rawBody) {
        const body = z
            .object({
            workspaceId: z.string().default('ws-default'),
            port: z.number().int().min(0).max(65535).default(0),
        })
            .parse(rawBody ?? {});
        const ws = this.store.getWorkspaceForOrg(body.workspaceId, req.authUser.organisationId);
        if (!ws)
            throw new NotFoundException({ code: 'WORKSPACE_NOT_FOUND', message: 'Workspace not found' });
        return this.proxyCapture.startSession(ws.id, body.port);
    }
    async stopCaptureSession(req, id) {
        const session = this.proxyCapture.getSession(id);
        if (!session || !this.store.getWorkspaceForOrg(session.workspaceId, req.authUser.organisationId))
            throw new NotFoundException({ code: 'CAPTURE_NOT_FOUND', message: 'Capture session not found' });
        const stopped = await this.proxyCapture.stopSession(id);
        if (!stopped)
            throw new NotFoundException({ code: 'CAPTURE_NOT_FOUND', message: 'Capture session not found' });
        return stopped;
    }
    importCaptureSession(req, id, rawBody) {
        const session = this.proxyCapture.getSession(id);
        if (!session)
            throw new NotFoundException({ code: 'CAPTURE_NOT_FOUND', message: 'Capture session not found' });
        const ws = this.store.getWorkspaceForOrg(session.workspaceId, req.authUser.organisationId);
        if (!ws)
            throw new NotFoundException({ code: 'CAPTURE_NOT_FOUND', message: 'Capture session not found' });
        const body = z.object({ collectionName: z.string().default(`Captured Traffic (${new Date().toLocaleTimeString()})`) }).parse(rawBody ?? {});
        const col = this.store.sqlite.saveCollection({
            id: newId('col'),
            workspaceId: ws.id,
            name: body.collectionName,
            description: `Captured via SilkKite HTTP Proxy on port ${session.port}`,
            auth: { type: 'none' },
            variables: [],
            scripts: {
                preRequest: { code: '', approved: true },
                postResponse: { code: '', approved: true },
            },
            sortOrder: 0,
            version: 1,
        });
        const createdRequests = [];
        session.exchanges.forEach((ex, idx) => {
            let pathLabel = ex.url;
            try {
                pathLabel = new URL(ex.url).pathname;
            }
            catch {
                // keep full url
            }
            const saved = this.store.sqlite.saveRequest(RequestDefinitionSchema.parse({
                id: newId('req'),
                workspaceId: ws.id,
                collectionId: col.id,
                folderId: null,
                name: `${ex.method} ${pathLabel}`,
                protocol: 'http',
                method: ex.method,
                urlTemplate: ex.url,
                headers: Object.entries(ex.headers).map(([key, value], hIdx) => ({
                    id: `h-${idx}-${hIdx}`,
                    key,
                    value,
                    enabled: true,
                })),
                queryParams: [],
                body: ex.requestBodyBase64 ? { mode: 'binary', fileName: 'captured-body.bin', contentBase64: ex.requestBodyBase64, mimeType: Object.entries(ex.headers).find(([key]) => key.toLowerCase() === 'content-type')?.[1] || 'application/octet-stream' } : ex.requestBody
                    ? { mode: 'raw', raw: ex.requestBody, language: /json/i.test(Object.entries(ex.headers).find(([key]) => key.toLowerCase() === 'content-type')?.[1] || '') ? 'json' : 'text' }
                    : { mode: 'none' },
                auth: { type: 'inherit' },
                scripts: {
                    preRequest: { code: '', approved: true },
                    postResponse: { code: '', approved: true },
                },
                sortOrder: idx,
            }));
            createdRequests.push(saved);
        });
        return { collection: col, importedCount: createdRequests.length };
    }
    // --- P9-03: Standalone Static Docs HTML Bundle Export & Custom Domain Mapping ---
    registerDocsDomain(req, collectionId, rawBody) {
        const col = this.store.getCollectionForOrg(collectionId, req.authUser.organisationId);
        if (!col)
            throw new NotFoundException({ code: 'COLLECTION_NOT_FOUND', message: 'Collection not found' });
        const body = z.object({ customDomain: z.string().min(1), token: z.string().min(1) }).parse(rawBody);
        const host = body.customDomain.trim().toLowerCase();
        if (host.length > 253 || !/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(host))
            throw new BadRequestException({ code: 'INVALID_DOCS_DOMAIN', message: 'Enter a hostname such as docs.example.com without a scheme, port or path.' });
        const link = this.store.sqlite.findShareLink(body.token.trim());
        if (!link || link.collectionId !== col.id || link.workspaceId !== col.workspaceId)
            throw new BadRequestException({ code: 'INVALID_SHARE_TOKEN', message: 'Publish this collection before mapping its domain.' });
        if (!this.store.sqlite.saveDocsDomain(host, col.id, body.token.trim()))
            throw new BadRequestException({ code: 'DOMAIN_IN_USE', message: 'This domain is already mapped to another collection.' });
        return { customDomain: host, token: body.token.trim() };
    }
    resolveSharedByDomain(host, version) {
        const token = this.store.sqlite.findDocsDomain(host.trim().toLowerCase());
        if (!token)
            throw new NotFoundException({ code: 'DOMAIN_NOT_MAPPED', message: `No docs hub mapped to ${host}` });
        return this.getSharedCollection(token, version);
    }
    exportStaticDocs(req, collectionId, title, accentColor, logoUrl) {
        const col = this.store.getCollectionForOrg(collectionId, req.authUser.organisationId);
        if (!col)
            throw new NotFoundException({ code: 'COLLECTION_NOT_FOUND', message: 'Collection not found' });
        const requests = this.store.sqlite.listRequests(col.id);
        const html = generateStaticDocsHtml({
            collection: col,
            requests,
            branding: { title, accentColor, logoUrl },
        });
        return { filename: `${col.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-docs.html`, html };
    }
    // --- P9-04: AI Assistant ("SilkKite AI") ---
    async aiGenerate(rawBody) {
        const body = z
            .object({
            mode: z.enum(['request', 'tests', 'openapi', 'debug']).default('request'),
            prompt: z.string().min(1).max(20_000),
            diagnostics: AiDiagnosticsSchema.optional(),
            apiKey: z.string().optional(),
            model: z.string().optional(),
        })
            .parse(rawBody);
        return generateAiArtifact(body);
    }
    // --- P9-05: Runner HTML & JUnit XML Report Export ---
    exportRunReport(rawBody) {
        const body = z
            .object({
            format: z.enum(['html', 'junit']).default('html'),
            suiteName: z.string().default('SilkKite Collection'),
            summary: z.unknown(),
        })
            .parse(rawBody);
        const summary = body.summary;
        const content = body.format === 'junit'
            ? formatJunitReport(summary, body.suiteName)
            : formatHtmlReport(summary, body.suiteName);
        return {
            format: body.format,
            filename: body.format === 'junit' ? 'silkkite-junit.xml' : 'silkkite-report.html',
            mimeType: body.format === 'junit' ? 'application/xml' : 'text/html',
            content,
        };
    }
    // --- P10-01: Multi-Environment Side-by-Side Runner (Opt-In) ---
    async runMultiEnv(req, rawBody) {
        const body = z
            .object({
            workspaceId: z.string().default('ws-default'),
            request: RequestDefinitionSchema,
            environmentIds: z.array(z.string().min(1)).min(1).max(10),
            globalVariables: z.array(VariableEntrySchema).default([]),
        })
            .parse(rawBody);
        const ws = this.store.getWorkspaceForOrg(body.workspaceId, req.authUser.organisationId);
        if (!ws)
            throw new NotFoundException({ code: 'WORKSPACE_NOT_FOUND', message: 'Workspace not found' });
        if (body.request.workspaceId !== ws.id)
            throw new BadRequestException({ code: 'WORKSPACE_MISMATCH', message: 'Request workspace must match the selected workspace' });
        const col = this.store.getCollectionForOrg(body.request.collectionId, req.authUser.organisationId);
        if (body.request.collectionId !== null && (!col || col.workspaceId !== ws.id))
            throw new NotFoundException({ code: 'COLLECTION_NOT_FOUND', message: 'Collection not found' });
        const storedRequest = this.store.sqlite.getRequest(body.request.id);
        if (storedRequest && storedRequest.workspaceId !== ws.id)
            throw new NotFoundException({ code: 'REQUEST_NOT_FOUND', message: 'Request not found' });
        const allEnvs = this.store.sqlite.listEnvironments(ws.id);
        const selectedEnvs = allEnvs.filter((e) => body.environmentIds.includes(e.id));
        if (new Set(body.environmentIds).size !== body.environmentIds.length)
            throw new BadRequestException({ code: 'DUPLICATE_ENVIRONMENTS', message: 'Choose each environment once' });
        if (selectedEnvs.length !== body.environmentIds.length)
            throw new NotFoundException({ code: 'ENVIRONMENT_NOT_FOUND', message: 'Environment not found' });
        const results = await Promise.all(selectedEnvs.map(async (env) => {
            const res = await prepareAndExecuteHttpRequest({
                runId: newId('mrun'),
                request: body.request,
                scopes: {
                    global: body.globalVariables,
                    collection: col?.variables ?? [],
                    environment: env.variables,
                },
                collectionAuth: col?.auth,
                workspaceAuth: ws.defaultAuth,
                executionMode: 'backend-runner',
                allowUrlHost: validateExecutionTarget,
                clientCertificates: this.store.sqlite.listClientCertificates(ws.id),
            });
            return {
                environmentId: env.id,
                environmentName: env.name,
                status: res.status,
                statusCode: res.statusCode,
                statusText: res.statusText,
                totalMs: Math.round(res.timings.totalMs),
                byteCount: res.byteCount,
                bodyText: res.bodyText,
                truncated: res.truncated,
                error: res.error?.message ?? null,
            };
        }));
        const statusCodes = new Set(results.map((r) => r.statusCode));
        return {
            requestName: body.request.name,
            consistentStatus: statusCodes.size <= 1,
            results,
        };
    }
    // --- P10-02: Collection Variable Dependency Graph ---
    getCollectionDependencyGraph(req, collectionId) {
        const col = this.store.getCollectionForOrg(collectionId, req.authUser.organisationId);
        if (!col)
            throw new NotFoundException({ code: 'COLLECTION_NOT_FOUND', message: 'Collection not found' });
        const requests = this.store.sqlite.listRequests(col.id);
        return buildCollectionDependencyGraph(col, requests);
    }
};
__decorate([
    Post('runs/execute'),
    RequireRole('TESTER'),
    __param(0, Req()),
    __param(1, Body()),
    __param(2, Res({ passthrough: true })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object, Object]),
    __metadata("design:returntype", Promise)
], ExecutionAndSyncController.prototype, "executeRequest", null);
__decorate([
    Post('collections/:id/run'),
    RequireRole('TESTER'),
    __param(0, Req()),
    __param(1, Param('id')),
    __param(2, Body()),
    __param(3, Res({ passthrough: true })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, Object, Object]),
    __metadata("design:returntype", Promise)
], ExecutionAndSyncController.prototype, "runCollectionEndpoint", null);
__decorate([
    Post('collections/:id/security/access-control'),
    RequireRole('TESTER'),
    __param(0, Req()),
    __param(1, Param('id')),
    __param(2, Body()),
    __param(3, Res({ passthrough: true })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, Object, Object]),
    __metadata("design:returntype", Promise)
], ExecutionAndSyncController.prototype, "testAccessControl", null);
__decorate([
    Post('collections/:id/security/negative-tests'),
    RequireRole('TESTER'),
    __param(0, Req()),
    __param(1, Param('id')),
    __param(2, Body()),
    __param(3, Res({ passthrough: true })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, Object, Object]),
    __metadata("design:returntype", Promise)
], ExecutionAndSyncController.prototype, "testNegativeValidation", null);
__decorate([
    Post('collections/:id/load-test'),
    RequireRole('TESTER'),
    __param(0, Req()),
    __param(1, Param('id')),
    __param(2, Body()),
    __param(3, Res({ passthrough: true })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, Object, Object]),
    __metadata("design:returntype", Promise)
], ExecutionAndSyncController.prototype, "loadTestCollection", null);
__decorate([
    Post('collections/:id/scan-secrets'),
    __param(0, Req()),
    __param(1, Param('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", void 0)
], ExecutionAndSyncController.prototype, "scanSecrets", null);
__decorate([
    Post('runs/:id/cancel'),
    RequireRole('TESTER'),
    __param(0, Req()),
    __param(1, Param('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", void 0)
], ExecutionAndSyncController.prototype, "cancelRun", null);
__decorate([
    Get('runs/history'),
    __param(0, Req()),
    __param(1, Query('workspaceId')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", void 0)
], ExecutionAndSyncController.prototype, "listHistory", null);
__decorate([
    Post('imports/preview'),
    RequireRole('EDITOR'),
    __param(0, Req()),
    __param(1, Body()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", void 0)
], ExecutionAndSyncController.prototype, "previewImport", null);
__decorate([
    Post('imports/preview-url'),
    RequireRole('EDITOR'),
    __param(0, Req()),
    __param(1, Body()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", Promise)
], ExecutionAndSyncController.prototype, "previewImportFromUrl", null);
__decorate([
    Post('imports/commit'),
    RequireRole('EDITOR'),
    __param(0, Req()),
    __param(1, Body()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", void 0)
], ExecutionAndSyncController.prototype, "commitImport", null);
__decorate([
    Post('exports'),
    __param(0, Req()),
    __param(1, Body()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", void 0)
], ExecutionAndSyncController.prototype, "exportCollection", null);
__decorate([
    Post('sync/push'),
    RequireRole('EDITOR'),
    __param(0, Req()),
    __param(1, Body()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", void 0)
], ExecutionAndSyncController.prototype, "syncPush", null);
__decorate([
    Get('sync/pull'),
    __param(0, Req()),
    __param(1, Query('workspaceId')),
    __param(2, Query('cursor')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, Object]),
    __metadata("design:returntype", void 0)
], ExecutionAndSyncController.prototype, "syncPull", null);
__decorate([
    Post('protocols/sse'),
    RequireRole('TESTER'),
    __param(0, Body()),
    __param(1, Res({ passthrough: true })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", Promise)
], ExecutionAndSyncController.prototype, "inspectSse", null);
__decorate([
    Post('protocols/ws'),
    RequireRole('TESTER'),
    __param(0, Body()),
    __param(1, Res({ passthrough: true })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", Promise)
], ExecutionAndSyncController.prototype, "inspectWs", null);
__decorate([
    Post('protocols/grpc/parse'),
    __param(0, Body()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], ExecutionAndSyncController.prototype, "parseGrpcProto", null);
__decorate([
    Post('protocols/grpc/invoke'),
    RequireRole('TESTER'),
    __param(0, Body()),
    __param(1, Res({ passthrough: true })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", Promise)
], ExecutionAndSyncController.prototype, "invokeGrpc", null);
__decorate([
    Get('mock-logs/:workspaceId'),
    __param(0, Req()),
    __param(1, Param('workspaceId')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", void 0)
], ExecutionAndSyncController.prototype, "listMockLogs", null);
__decorate([
    Post('hooks/register'),
    RequireRole('EDITOR'),
    __param(0, Req()),
    __param(1, Body()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", void 0)
], ExecutionAndSyncController.prototype, "registerWebhook", null);
__decorate([
    All('hooks/:token'),
    Public(),
    __param(0, Param('token')),
    __param(1, Req()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", void 0)
], ExecutionAndSyncController.prototype, "captureWebhook", null);
__decorate([
    Get('hooks/:token/events'),
    __param(0, Req()),
    __param(1, Param('token')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", void 0)
], ExecutionAndSyncController.prototype, "listWebhookEvents", null);
__decorate([
    Delete('hooks/:token/events'),
    RequireRole('EDITOR'),
    __param(0, Req()),
    __param(1, Param('token')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", void 0)
], ExecutionAndSyncController.prototype, "clearWebhookEvents", null);
__decorate([
    Post('hooks/:token/replay'),
    RequireRole('TESTER'),
    __param(0, Req()),
    __param(1, Param('token')),
    __param(2, Body()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, Object]),
    __metadata("design:returntype", Promise)
], ExecutionAndSyncController.prototype, "replayWebhookEvent", null);
__decorate([
    Get('mocks/chaos'),
    __param(0, Query('workspaceId')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], ExecutionAndSyncController.prototype, "getMockChaos", null);
__decorate([
    Post('mocks/chaos'),
    RequireRole('EDITOR'),
    __param(0, Body()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], ExecutionAndSyncController.prototype, "setMockChaos", null);
__decorate([
    All('mock/:workspaceId/*mockPath'),
    Public(),
    __param(0, Param('workspaceId')),
    __param(1, Req()),
    __param(2, Res()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object, Object]),
    __metadata("design:returntype", Promise)
], ExecutionAndSyncController.prototype, "serveMock", null);
__decorate([
    Get('monitors'),
    __param(0, Req()),
    __param(1, Query('workspaceId')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", void 0)
], ExecutionAndSyncController.prototype, "listMonitors", null);
__decorate([
    Post('monitors/http'),
    RequireRole('EDITOR'),
    __param(0, Req()),
    __param(1, Body()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", void 0)
], ExecutionAndSyncController.prototype, "createHttpMonitor", null);
__decorate([
    Post('monitors/:id/update'),
    RequireRole('EDITOR'),
    __param(0, Req()),
    __param(1, Param('id')),
    __param(2, Query('workspaceId')),
    __param(3, Body()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, String, Object]),
    __metadata("design:returntype", void 0)
], ExecutionAndSyncController.prototype, "updateMonitor", null);
__decorate([
    Post('monitors'),
    RequireRole('EDITOR'),
    __param(0, Req()),
    __param(1, Body()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", void 0)
], ExecutionAndSyncController.prototype, "createMonitor", null);
__decorate([
    Post('monitors/:id/trigger'),
    RequireRole('TESTER'),
    __param(0, Req()),
    __param(1, Param('id')),
    __param(2, Query('workspaceId')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, String]),
    __metadata("design:returntype", Promise)
], ExecutionAndSyncController.prototype, "triggerMonitor", null);
__decorate([
    Get('monitors/:id/history'),
    __param(0, Req()),
    __param(1, Param('id')),
    __param(2, Query('workspaceId')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, String]),
    __metadata("design:returntype", void 0)
], ExecutionAndSyncController.prototype, "monitorHistory", null);
__decorate([
    Patch('monitors/:id/policy'),
    RequireRole('EDITOR'),
    __param(0, Req()),
    __param(1, Param('id')),
    __param(2, Query('workspaceId')),
    __param(3, Body()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, String, Object]),
    __metadata("design:returntype", void 0)
], ExecutionAndSyncController.prototype, "updateMonitorPolicy", null);
__decorate([
    Post('monitors/:id/notifications/update'),
    RequireRole('EDITOR'),
    __param(0, Req()),
    __param(1, Param('id')),
    __param(2, Query('workspaceId')),
    __param(3, Body()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, String, Object]),
    __metadata("design:returntype", void 0)
], ExecutionAndSyncController.prototype, "updateMonitorNotifications", null);
__decorate([
    Post('monitors/:id/policy/update'),
    RequireRole('EDITOR'),
    __param(0, Req()),
    __param(1, Param('id')),
    __param(2, Query('workspaceId')),
    __param(3, Body()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, String, Object]),
    __metadata("design:returntype", void 0)
], ExecutionAndSyncController.prototype, "updateMonitorPolicyPost", null);
__decorate([
    Post('monitors/:id/remove'),
    RequireRole('EDITOR'),
    __param(0, Req()),
    __param(1, Param('id')),
    __param(2, Query('workspaceId')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, String]),
    __metadata("design:returntype", void 0)
], ExecutionAndSyncController.prototype, "deleteMonitorPost", null);
__decorate([
    Delete('monitors/:id'),
    RequireRole('EDITOR'),
    __param(0, Req()),
    __param(1, Param('id')),
    __param(2, Query('workspaceId')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, String]),
    __metadata("design:returntype", void 0)
], ExecutionAndSyncController.prototype, "deleteMonitor", null);
__decorate([
    Get('requests/:id/revisions'),
    __param(0, Req()),
    __param(1, Param('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", void 0)
], ExecutionAndSyncController.prototype, "listRevisions", null);
__decorate([
    Get('requests/:id/comments'),
    __param(0, Req()),
    __param(1, Param('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", void 0)
], ExecutionAndSyncController.prototype, "listComments", null);
__decorate([
    Post('requests/:id/comments'),
    RequireRole('TESTER'),
    __param(0, Req()),
    __param(1, Param('id')),
    __param(2, Body()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, Object]),
    __metadata("design:returntype", void 0)
], ExecutionAndSyncController.prototype, "addComment", null);
__decorate([
    Delete('comments/:id'),
    RequireRole('EDITOR'),
    __param(0, Req()),
    __param(1, Param('id')),
    __param(2, Query('workspaceId')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, String]),
    __metadata("design:returntype", void 0)
], ExecutionAndSyncController.prototype, "deleteComment", null);
__decorate([
    Post('collections/:id/share'),
    RequireRole('EDITOR'),
    __param(0, Req()),
    __param(1, Param('id')),
    __param(2, Body()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, Object]),
    __metadata("design:returntype", void 0)
], ExecutionAndSyncController.prototype, "createShareLink", null);
__decorate([
    Public(),
    Get('shared/:token'),
    __param(0, Param('token')),
    __param(1, Query('version')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String]),
    __metadata("design:returntype", void 0)
], ExecutionAndSyncController.prototype, "getSharedCollection", null);
__decorate([
    Get('runners'),
    __param(0, Req()),
    __param(1, Query('workspaceId')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", void 0)
], ExecutionAndSyncController.prototype, "listRunners", null);
__decorate([
    Post('runners/register'),
    RequireRole('EDITOR'),
    __param(0, Req()),
    __param(1, Body()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", void 0)
], ExecutionAndSyncController.prototype, "registerRunner", null);
__decorate([
    Post('runners/:id/heartbeat'),
    __param(0, Req()),
    __param(1, Param('id')),
    __param(2, Query('workspaceId')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, String]),
    __metadata("design:returntype", void 0)
], ExecutionAndSyncController.prototype, "heartbeatRunner", null);
__decorate([
    Delete('runners/:id'),
    RequireRole('EDITOR'),
    __param(0, Req()),
    __param(1, Param('id')),
    __param(2, Query('workspaceId')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, String]),
    __metadata("design:returntype", void 0)
], ExecutionAndSyncController.prototype, "deleteRunner", null);
__decorate([
    Get('tunnels'),
    __param(0, Req()),
    __param(1, Query('workspaceId')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", void 0)
], ExecutionAndSyncController.prototype, "listTunnels", null);
__decorate([
    Post('tunnels/register'),
    RequireRole('EDITOR'),
    __param(0, Req()),
    __param(1, Body()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", void 0)
], ExecutionAndSyncController.prototype, "registerTunnel", null);
__decorate([
    Delete('tunnels/:id'),
    RequireRole('EDITOR'),
    __param(0, Req()),
    __param(1, Param('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", void 0)
], ExecutionAndSyncController.prototype, "deleteTunnel", null);
__decorate([
    Get('proxy/capture/sessions'),
    __param(0, Req()),
    __param(1, Query('workspaceId')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", void 0)
], ExecutionAndSyncController.prototype, "listCaptureSessions", null);
__decorate([
    Post('proxy/capture/start'),
    RequireRole('EDITOR'),
    __param(0, Req()),
    __param(1, Body()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", Promise)
], ExecutionAndSyncController.prototype, "startCaptureSession", null);
__decorate([
    Post('proxy/capture/:id/stop'),
    RequireRole('EDITOR'),
    __param(0, Req()),
    __param(1, Param('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", Promise)
], ExecutionAndSyncController.prototype, "stopCaptureSession", null);
__decorate([
    Post('proxy/capture/:id/import'),
    RequireRole('EDITOR'),
    __param(0, Req()),
    __param(1, Param('id')),
    __param(2, Body()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, Object]),
    __metadata("design:returntype", void 0)
], ExecutionAndSyncController.prototype, "importCaptureSession", null);
__decorate([
    Post('collections/:id/docs-domain'),
    RequireRole('EDITOR'),
    __param(0, Req()),
    __param(1, Param('id')),
    __param(2, Body()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, Object]),
    __metadata("design:returntype", void 0)
], ExecutionAndSyncController.prototype, "registerDocsDomain", null);
__decorate([
    Public(),
    Get('shared/domain/:host'),
    __param(0, Param('host')),
    __param(1, Query('version')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String]),
    __metadata("design:returntype", void 0)
], ExecutionAndSyncController.prototype, "resolveSharedByDomain", null);
__decorate([
    Get('collections/:id/export-static-docs'),
    __param(0, Req()),
    __param(1, Param('id')),
    __param(2, Query('title')),
    __param(3, Query('accentColor')),
    __param(4, Query('logoUrl')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, String, String, String]),
    __metadata("design:returntype", void 0)
], ExecutionAndSyncController.prototype, "exportStaticDocs", null);
__decorate([
    Post('ai/generate'),
    __param(0, Body()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], ExecutionAndSyncController.prototype, "aiGenerate", null);
__decorate([
    Post('runs/export-report'),
    __param(0, Body()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], ExecutionAndSyncController.prototype, "exportRunReport", null);
__decorate([
    Post('runs/multi-env'),
    RequireRole('TESTER'),
    __param(0, Req()),
    __param(1, Body()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", Promise)
], ExecutionAndSyncController.prototype, "runMultiEnv", null);
__decorate([
    Get('collections/:id/dependency-graph'),
    __param(0, Req()),
    __param(1, Param('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", void 0)
], ExecutionAndSyncController.prototype, "getCollectionDependencyGraph", null);
ExecutionAndSyncController = __decorate([
    Controller(),
    __param(0, Inject(ControlPlaneStore)),
    __param(1, Inject(MonitorService)),
    __metadata("design:paramtypes", [ControlPlaneStore, MonitorService])
], ExecutionAndSyncController);
export { ExecutionAndSyncController };
//# sourceMappingURL=execution-sync.controller.js.map