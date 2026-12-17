import { z } from 'zod';

export const RoleSchema = z.enum(['OWNER', 'ADMIN', 'EDITOR', 'TESTER', 'VIEWER']);
export type Role = z.infer<typeof RoleSchema>;

export const ProtocolSchema = z.enum(['http', 'graphql', 'websocket', 'sse', 'grpc']);
export type Protocol = z.infer<typeof ProtocolSchema>;

export const KeyValueEntrySchema = z.object({
  id: z.string().min(1),
  key: z.string(),
  value: z.string(),
  enabled: z.boolean().default(true),
  description: z.string().optional(),
});
export type KeyValueEntry = z.infer<typeof KeyValueEntrySchema>;

export const MultipartFieldSchema = z.discriminatedUnion('fieldType', [
  z.object({
    id: z.string().min(1),
    fieldType: z.literal('text'),
    key: z.string(),
    value: z.string(),
    enabled: z.boolean().default(true),
    contentType: z.string().optional(),
    description: z.string().optional(),
  }),
  z.object({
    id: z.string().min(1),
    fieldType: z.literal('file'),
    key: z.string(),
    fileName: z.string(),
    filePath: z.string().optional(),
    contentBase64: z.string().optional(),
    mimeType: z.string().optional(),
    enabled: z.boolean().default(true),
    description: z.string().optional(),
  }),
]);
export type MultipartField = z.infer<typeof MultipartFieldSchema>;

export const RawLanguageSchema = z.enum(['json', 'xml', 'text', 'html', 'javascript']);
export type RawLanguage = z.infer<typeof RawLanguageSchema>;

export const BodyConfigSchema = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('none') }),
  z.object({
    mode: z.literal('raw'),
    language: RawLanguageSchema.default('json'),
    raw: z.string().default(''),
  }),
  z.object({
    mode: z.literal('urlencoded'),
    entries: z.array(KeyValueEntrySchema).default([]),
  }),
  z.object({
    mode: z.literal('multipart'),
    entries: z.array(MultipartFieldSchema).default([]),
  }),
  z.object({
    mode: z.literal('binary'),
    fileName: z.string().default(''),
    filePath: z.string().optional(),
    contentBase64: z.string().optional(),
    mimeType: z.string().default('application/octet-stream'),
  }),
  z.object({
    mode: z.literal('graphql'),
    query: z.string().default(''),
    variables: z.string().default('{}'),
  }),
]);
export type BodyConfig = z.infer<typeof BodyConfigSchema>;

export const AuthConfigSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('inherit') }),
  z.object({ type: z.literal('none') }),
  z.object({
    type: z.literal('basic'),
    username: z.string().default(''),
    password: z.string().default(''),
  }),
  z.object({
    type: z.literal('bearer'),
    token: z.string().default(''),
    prefix: z.string().default('Bearer'),
  }),
  z.object({
    type: z.literal('apikey'),
    key: z.string().default(''),
    value: z.string().default(''),
    in: z.enum(['header', 'query']).default('header'),
  }),
  z.object({
    type: z.literal('oauth2'),
    grantType: z.enum(['authorization_code_pkce', 'client_credentials']).default('authorization_code_pkce'),
    accessToken: z.string().default(''),
    tokenUrl: z.string().default(''),
    authorizationUrl: z.string().default(''),
    clientId: z.string().default(''),
    clientSecretRef: z.string().optional(),
    scope: z.string().default(''),
    headerPrefix: z.string().default('Bearer'),
  }),
  z.object({
    type: z.literal('awsv4'),
    accessKeyId: z.string().default(''),
    secretAccessKey: z.string().default(''),
    sessionToken: z.string().default(''),
    region: z.string().default('us-east-1'),
    service: z.string().default('execute-api'),
  }),
  z.object({
    type: z.literal('oauth1'),
    consumerKey: z.string().default(''),
    consumerSecret: z.string().default(''),
    token: z.string().default(''),
    tokenSecret: z.string().default(''),
  }),
  z.object({
    type: z.literal('digest'),
    username: z.string().default(''),
    password: z.string().default(''),
    challengeHeader: z.string().default(''),
  }),
  z.object({
    type: z.literal('ntlm'),
    username: z.string().default(''),
    password: z.string().default(''),
    domain: z.string().default(''),
    workstation: z.string().default(''),
  }),
  z.object({
    type: z.literal('hawk'),
    authId: z.string().default(''),
    authKey: z.string().default(''),
    algorithm: z.enum(['sha256', 'sha1']).default('sha256'),
  }),
]);
export type AuthConfig = z.infer<typeof AuthConfigSchema>;

export const ScriptBlockSchema = z.object({
  code: z.string().default(''),
  approved: z.boolean().default(true),
  importedFrom: z.string().optional(),
});

export const RequestScriptsSchema = z.object({
  preRequest: ScriptBlockSchema.default({ code: '', approved: true }),
  postResponse: ScriptBlockSchema.default({ code: '', approved: true }),
});

export const RequestSettingsSchema = z.object({
  timeoutMs: z.number().int().min(100).max(600_000).default(30_000),
  followRedirects: z.boolean().default(true),
  maxRedirects: z.number().int().min(0).max(50).default(10),
  verifyTls: z.boolean().default(true),
  decompress: z.boolean().default(true),
  maxResponseBytes: z.number().int().min(1024).max(104_857_600).default(52_428_800),
  preserveHeaderOrder: z.boolean().default(false),
  engine: z.enum(['auto', 'undici', 'node-http']).default('auto'),
  sendCookies: z.boolean().default(true),
  storeCookies: z.boolean().default(true),
  forwardAuthOnCrossOriginRedirect: z.boolean().default(false),
  retryCount: z.number().int().min(0).max(5).optional(),
  retryDelayMs: z.number().int().min(100).max(30_000).optional(),
});

export const RequestDefinitionSchema = z.object({
  id: z.string().min(1),
  workspaceId: z.string().min(1),
  collectionId: z.string().min(1).nullable().default(null),
  folderId: z.string().nullable().default(null),
  name: z.string().min(1).max(200),
  protocol: ProtocolSchema.default('http'),
  method: z.string().min(1).max(32).default('GET'),
  urlTemplate: z.string().default(''),
  queryParams: z.array(KeyValueEntrySchema).default([]),
  headers: z.array(KeyValueEntrySchema).default([]),
  auth: AuthConfigSchema.default({ type: 'inherit' }),
  body: BodyConfigSchema.default({ mode: 'none' }),
  scripts: RequestScriptsSchema.default({
    preRequest: { code: '', approved: true },
    postResponse: { code: '', approved: true },
  }),
  settings: RequestSettingsSchema.prefault({}),
  documentation: z.string().default(''),
  sortOrder: z.number().int().default(0),
  version: z.number().int().min(1).default(1),
  createdAt: z.string().optional(),
  updatedAt: z.string().optional(),
});
export type RequestDefinition = z.infer<typeof RequestDefinitionSchema>;

export const FolderSchema = z.object({
  id: z.string().min(1),
  workspaceId: z.string().min(1),
  collectionId: z.string().min(1),
  parentFolderId: z.string().nullable().default(null),
  name: z.string().min(1).max(200),
  description: z.string().default(''),
  auth: AuthConfigSchema.default({ type: 'inherit' }),
  scripts: RequestScriptsSchema.default({
    preRequest: { code: '', approved: true },
    postResponse: { code: '', approved: true },
  }),
  sortOrder: z.number().int().default(0),
  version: z.number().int().min(1).default(1),
  createdAt: z.string().optional(),
  updatedAt: z.string().optional(),
});
export type Folder = z.infer<typeof FolderSchema>;

export const CollectionSchema = z.object({
  id: z.string().min(1),
  workspaceId: z.string().min(1),
  name: z.string().min(1).max(200),
  description: z.string().default(''),
  auth: AuthConfigSchema.default({ type: 'none' }),
  scripts: RequestScriptsSchema.default({
    preRequest: { code: '', approved: true },
    postResponse: { code: '', approved: true },
  }),
  variables: z
    .array(
      z.object({
        id: z.string().min(1),
        key: z.string().min(1),
        value: z.string(),
        enabled: z.boolean().default(true),
        isSecret: z.boolean().default(false),
        secretRef: z.string().optional(),
      }),
    )
    .default([]),
  sortOrder: z.number().int().default(0),
  version: z.number().int().min(1).default(1),
  createdAt: z.string().optional(),
  updatedAt: z.string().optional(),
});
export type Collection = z.infer<typeof CollectionSchema>;

export const VariableScopeSchema = z.enum([
  'global',
  'collection',
  'environment',
  'iterationData',
  'localRuntime',
]);
export type VariableScope = z.infer<typeof VariableScopeSchema>;

export const VariableEntrySchema = z.object({
  id: z.string().min(1),
  key: z.string().min(1),
  value: z.string().default(''),
  enabled: z.boolean().default(true),
  isSecret: z.boolean().default(false),
  secretRef: z.string().optional(),
  localOverride: z.string().optional(),
  description: z.string().optional(),
});
export type VariableEntry = z.infer<typeof VariableEntrySchema>;

export const EnvironmentSchema = z.object({
  id: z.string().min(1),
  workspaceId: z.string().min(1),
  name: z.string().min(1).max(200),
  variables: z.array(VariableEntrySchema).default([]),
  isActive: z.boolean().default(false),
  version: z.number().int().min(1).default(1),
  createdAt: z.string().optional(),
  updatedAt: z.string().optional(),
});
export type Environment = z.infer<typeof EnvironmentSchema>;

export const WorkspaceSchema = z.object({
  id: z.string().min(1),
  organisationId: z.string().min(1),
  projectId: z.string().min(1),
  name: z.string().min(1).max(200),
  visibility: z.enum(['private', 'team', 'organisation']).default('private'),
  defaultAuth: AuthConfigSchema.default({ type: 'none' }),
  version: z.number().int().min(1).default(1),
  createdAt: z.string().optional(),
  updatedAt: z.string().optional(),
});
export type Workspace = z.infer<typeof WorkspaceSchema>;

export const SavedExampleSchema = z.object({
  id: z.string().min(1),
  workspaceId: z.string().min(1),
  requestId: z.string().min(1),
  name: z.string().min(1).max(200),
  statusCode: z.number().int(),
  statusText: z.string().default(''),
  headers: z.array(KeyValueEntrySchema).default([]),
  body: z.string().default(''),
  version: z.number().int().min(1).default(1),
  createdAt: z.string().optional(),
});
export type SavedExample = z.infer<typeof SavedExampleSchema>;

export const ExecutionModeSchema = z.enum([
  'browser-direct',
  'backend-runner',
  'local-agent',
  'remote-runner',
  'cli',
]);
export type ExecutionMode = z.infer<typeof ExecutionModeSchema>;

export const ExecutionErrorCategorySchema = z.enum([
  'validation',
  'variable',
  'dns',
  'tls',
  'timeout',
  'cancelled',
  'transport',
  'redirect',
  'size_limit',
  'policy_blocked',
  'script',
  'assertion',
]);
export type ExecutionErrorCategory = z.infer<typeof ExecutionErrorCategorySchema>;

export const ExecutionErrorSchema = z.object({
  category: ExecutionErrorCategorySchema,
  code: z.string(),
  message: z.string(),
  details: z.record(z.string(), z.unknown()).optional(),
});
export type ExecutionError = z.infer<typeof ExecutionErrorSchema>;

export const ResponseHeaderSchema = z.object({
  name: z.string(),
  value: z.string(),
});
export type ResponseHeader = z.infer<typeof ResponseHeaderSchema>;

export const ResponseCookieSchema = z.object({
  name: z.string(),
  value: z.string(),
  domain: z.string().optional(),
  path: z.string().optional(),
  httpOnly: z.boolean().optional(),
  secure: z.boolean().optional(),
  expires: z.string().optional(),
});
export type ResponseCookie = z.infer<typeof ResponseCookieSchema>;

export const TimingBreakdownSchema = z.object({
  totalMs: z.number().nonnegative(),
  dnsMs: z.number().nonnegative().nullable().default(null),
  connectMs: z.number().nonnegative().nullable().default(null),
  tlsMs: z.number().nonnegative().nullable().default(null),
  ttfbMs: z.number().nonnegative().nullable().default(null),
  downloadMs: z.number().nonnegative().nullable().default(null),
});

export const AssertionResultSchema = z.object({
  id: z.string(),
  name: z.string(),
  passed: z.boolean(),
  error: z.string().optional(),
  durationMs: z.number().nonnegative().default(0),
});

export const RunResultSchema = z.object({
  runId: z.string().min(1),
  requestId: z.string().optional(),
  executionMode: ExecutionModeSchema,
  status: z.enum(['completed', 'failed', 'cancelled']),
  statusCode: z.number().int().nullable().default(null),
  statusText: z.string().default(''),
  headers: z.array(ResponseHeaderSchema).default([]),
  cookies: z.array(ResponseCookieSchema).default([]),
  bodyText: z.string().nullable().default(null),
  bodyBase64: z.string().nullable().default(null),
  contentType: z.string().nullable().default(null),
  byteCount: z.number().int().nonnegative().default(0),
  truncated: z.boolean().default(false),
  timings: TimingBreakdownSchema,
  assertions: z.array(AssertionResultSchema).default([]),
  consoleOutput: z.array(z.string()).default([]),
  visualizer: z
    .object({
      template: z.string(),
      data: z.unknown().optional(),
    })
    .optional(),
  error: ExecutionErrorSchema.nullable().default(null),
  redactedRequest: z
    .object({
      method: z.string(),
      url: z.string(),
      headers: z.array(KeyValueEntrySchema),
    })
    .optional(),
  startedAt: z.string(),
  finishedAt: z.string(),
});
export type RunResult = z.infer<typeof RunResultSchema>;

export const ExecutionEventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('started'), runId: z.string(), timestamp: z.string() }),
  z.object({ type: z.literal('variables_resolved'), runId: z.string(), timestamp: z.string() }),
  z.object({ type: z.literal('pre_script_completed'), runId: z.string(), timestamp: z.string() }),
  z.object({ type: z.literal('headers_received'), runId: z.string(), statusCode: z.number(), timestamp: z.string() }),
  z.object({ type: z.literal('chunk_received'), runId: z.string(), bytes: z.number(), timestamp: z.string() }),
  z.object({ type: z.literal('completed'), runId: z.string(), result: RunResultSchema }),
  z.object({ type: z.literal('failed'), runId: z.string(), error: ExecutionErrorSchema }),
  z.object({ type: z.literal('cancelled'), runId: z.string(), timestamp: z.string() }),
]);
export type ExecutionEvent = z.infer<typeof ExecutionEventSchema>;

export const ExecuteRequestPayloadSchema = z.object({
  request: RequestDefinitionSchema,
  environmentId: z.string().optional(),
  environmentVariables: z.array(VariableEntrySchema).default([]),
  collectionVariables: z.array(VariableEntrySchema).default([]),
  globalVariables: z.array(VariableEntrySchema).default([]),
  iterationData: z.record(z.string(), z.string()).default({}),
  inheritedAuth: AuthConfigSchema.optional(),
  executionMode: ExecutionModeSchema.default('backend-runner'),
});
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
  resolvedHeaders: Array<{ key: string; value: string }>;
  resolvedQueryParams: Array<{ key: string; value: string }>;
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

export const SyncEntityTypeSchema = z.enum([
  'workspace',
  'collection',
  'folder',
  'request',
  'environment',
  'example',
]);

export const SyncOperationSchema = z.object({
  operationId: z.string().min(1),
  idempotencyKey: z.string().min(1),
  entityType: SyncEntityTypeSchema,
  entityId: z.string().min(1),
  action: z.enum(['create', 'update', 'delete']),
  baseRevision: z.number().int().nonnegative(),
  payload: z.record(z.string(), z.unknown()),
  timestamp: z.string(),
});
export type SyncOperation = z.infer<typeof SyncOperationSchema>;
