import { SqliteStorage } from './storage/sqlite-storage.js';
if (process.env.NODE_ENV === 'production') {
    console.error('Refusing to run synthetic development seed in production.');
    process.exit(1);
}
const dbPath = process.env.SQLITE_DB_PATH ?? './.postpecker-data/postpecker.sqlite';
const storage = new SqliteStorage(dbPath);
storage.upsertWorkspace({
    id: 'ws-default',
    organisationId: 'org-default',
    projectId: 'proj-default',
    name: 'Default Workspace',
    visibility: 'private',
    defaultAuth: { type: 'none' },
    version: 1,
});
storage.saveCollection({
    id: 'col-synthetic-sample',
    workspaceId: 'ws-default',
    name: 'Synthetic Sample API',
    description: 'Synthetic development fixture collection (never run automatically in production)',
    auth: { type: 'none' },
    scripts: { preRequest: { code: '', approved: true }, postResponse: { code: '', approved: true } },
    variables: [],
    sortOrder: 0,
    version: 1,
});
storage.saveRequest({
    id: 'req-synthetic-health',
    workspaceId: 'ws-default',
    collectionId: 'col-synthetic-sample',
    folderId: null,
    name: 'Backend Health Live',
    protocol: 'http',
    method: 'GET',
    urlTemplate: 'http://127.0.0.1:4000/api/v1/health/live',
    queryParams: [],
    headers: [],
    auth: { type: 'inherit' },
    body: { mode: 'none' },
    scripts: { preRequest: { code: '', approved: true }, postResponse: { code: '', approved: true } },
    settings: {
        timeoutMs: 10000,
        followRedirects: true,
        maxRedirects: 10,
        verifyTls: true,
        decompress: true,
        maxResponseBytes: 10485760,
        preserveHeaderOrder: false,
        engine: 'auto',
        sendCookies: true,
        storeCookies: true,
        forwardAuthOnCrossOriginRedirect: false,
    },
    documentation: 'Synthetic development fixture checking local backend readiness.',
    sortOrder: 0,
    version: 1,
});
storage.close();
console.log('Synthetic development fixtures seeded.');
//# sourceMappingURL=cli-seed.js.map