import 'reflect-metadata';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { NestFactory } from '@nestjs/core';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { AppModule } from './app.module.js';
import { ControlPlaneStore } from './storage/control-plane-store.js';
import { WorkspaceSchema } from './contracts/index.js';
import { signSessionToken } from './auth/session.js';

let api: string, sink: string, close: () => Promise<void>, server: http.Server;
let received = 0;
let headers: http.IncomingHttpHeaders = {};
const tokens: Record<string, string> = {};
const call = (actor: string, path: string, body?: unknown, method = body === undefined ? 'GET' : 'POST') => fetch(api + path, {
  method, headers: { 'Content-Type': 'application/json', ...(tokens[actor] ? { Authorization: `Bearer ${tokens[actor]}` } : {}) },
  body: body === undefined ? undefined : JSON.stringify(body),
});

beforeAll(async () => {
  for (const [key, value] of Object.entries({ NODE_ENV: 'test', SQLITE_DB_PATH: ':memory:', BACKUP_ENABLED: 'false', MONITOR_SCHEDULER_ENABLED: 'false', REQUIRE_AUTH: 'true', AUTH_MODE: 'dev-oidc', ALLOW_LOCALHOST_EXECUTION: 'true', REMOTE_RUNNER_ALLOW_PRIVATE_CIDRS: 'false' })) vi.stubEnv(key, value);
  const app = await NestFactory.create(AppModule, { logger: false });
  app.setGlobalPrefix('api/v1'); await app.listen(0, '127.0.0.1'); close = () => app.close(); api = `${await app.getUrl()}/api/v1`;
  const store = app.get(ControlPlaneStore);
  for (const [name, org, role] of [['owner', 'a', 'OWNER'], ['other', 'b', 'OWNER'], ['viewer', 'a', 'VIEWER'], ['tester', 'a', 'TESTER'], ['admin', 'a', 'ADMIN'], ['editor', 'a', 'EDITOR'], ['other-admin', 'b', 'ADMIN'], ['other-editor', 'b', 'EDITOR'], ['other-tester', 'b', 'TESTER'], ['other-viewer', 'b', 'VIEWER']] as const) {
    const user = { userId: name, email: `${name}@audit.test`, displayName: name, organisationId: org, role };
    store.ensureOrg({ id: org, name: org, slug: org, createdAt: new Date().toISOString() }, user); tokens[name] = signSessionToken(user);
  }
  for (const org of ['a', 'b']) store.sqlite.upsertWorkspace(WorkspaceSchema.parse({ id: `ws-${org}`, organisationId: org, projectId: org, name: org }));
  server = http.createServer((req, res) => {
    received++; headers = req.headers;
    if (req.url === '/redirect') { res.writeHead(307, { Location: sink + '/private' }); res.end(); return; }
    req.resume(); req.on('end', () => { res.end(req.url === '/large' ? 'x'.repeat(100_000) : 'fixture reply'); });
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve)); sink = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(async () => { await close?.(); if (server) await new Promise<void>(resolve => server.close(() => resolve())); vi.unstubAllEnvs(); });

it('does not expose an unregistered globally named capture to another organisation', async () => {
  await call('', '/hooks/legacy-shared-token', { secret: 'synthetic-only' });
  expect((await call('other', '/hooks/legacy-shared-token/events')).status).toBe(404);
});

it('requires tester permission before gRPC can invoke a target', async () => {
  expect((await call('viewer', '/protocols/grpc/invoke', { url: sink, service: 'Fixture', method: 'Read', payload: '{}' })).status).toBe(403);
});

it('allows administrators/editors to manage captures while enforcing tenant isolation for every foreign role', async () => {
  for (const actor of ['admin', 'editor']) {
    const created = await call(actor, '/hooks/register', { workspaceId: 'ws-a' });
    expect(created.status).toBe(201);
    const { token } = await created.json() as { token: string };
    expect((await call('', `/hooks/${token}`, { message: 'synthetic' })).status).toBe(200);
    for (const foreign of ['other', 'other-admin', 'other-editor', 'other-tester', 'other-viewer']) {
      expect((await call(foreign, `/hooks/${token}/events`)).status).toBe(404);
      expect((await call(foreign, '/hooks/register', { workspaceId: 'ws-a' })).status).toBe(['other-tester', 'other-viewer'].includes(foreign) ? 403 : 404);
    }
    expect((await call(actor, `/hooks/${token}/events`)).status).toBe(200);
    expect((await call(actor, `/hooks/${token}/events`, undefined, 'DELETE')).status).toBe(200);
  }
});

it('denies anonymous and viewer execution across every streaming protocol before contacting targets', async () => {
  const before = received;
  for (const [path, body] of [
    ['/protocols/sse', { url: sink, timeoutMs: 100 }],
    ['/protocols/ws', { url: sink.replace('http:', 'ws:'), timeoutMs: 100 }],
    ['/protocols/grpc/invoke', { url: sink, service: 'Fixture', method: 'Read' }],
  ] as const) {
    expect((await call('', path, body)).status).toBe(401);
    expect((await call('viewer', path, body)).status).toBe(403);
  }
  expect(received).toBe(before);
});

it('creates owned captures, isolates every action and limits credential forwarding and redirects', async () => {
  expect((await call('viewer', '/hooks/register', { workspaceId: 'ws-a' })).status).toBe(403);
  expect((await call('other', '/hooks/register', { workspaceId: 'ws-a' })).status).toBe(404);
  const created = await call('owner', '/hooks/register', { workspaceId: 'ws-a' }); expect(created.status).toBe(201);
  const { token } = await created.json() as { token: string };
  expect(token.length).toBeGreaterThanOrEqual(32);
  const captured = await fetch(`${api}/hooks/${token}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer captured-secret', Cookie: 'private=cookie', 'X-Api-Key': 'captured-key' }, body: '{"event":"fixture"}' });
  expect(captured.status).toBe(200);
  const events = await (await call('owner', `/hooks/${token}/events`)).json() as { items: Array<{ id: string }> }; expect(events.items).toHaveLength(1);
  const eventId = events.items[0]!.id;
  for (const [path, body, method] of [[`/hooks/${token}/events`, undefined, 'GET'], [`/hooks/${token}/events`, undefined, 'DELETE'], [`/hooks/${token}/replay`, { eventId, targetUrl: sink }, 'POST']] as const) expect((await call('other', path, body, method)).status).toBe(404);
  expect((await call('viewer', `/hooks/${token}/replay`, { eventId, targetUrl: sink })).status).toBe(403);
  const replay = await call('tester', `/hooks/${token}/replay`, { eventId, targetUrl: sink }); expect(replay.status).toBe(201);
  expect(headers.authorization).toBeUndefined(); expect(headers.cookie).toBeUndefined(); expect(headers['x-api-key']).toBeUndefined();
  const before = received;
  const redirected = await call('tester', `/hooks/${token}/replay`, { eventId, targetUrl: sink + '/redirect' }); expect(redirected.status).toBe(201);
  expect(received).toBe(before + 1);
  expect((await redirected.json() as { statusCode: number }).statusCode).toBe(307);
  const large = await (await call('tester', `/hooks/${token}/replay`, { eventId, targetUrl: sink + '/large' })).json() as { responseText: string };
  expect(large.responseText.length).toBeLessThanOrEqual(2000);
  expect((await call('viewer', `/hooks/${token}/events`, undefined, 'DELETE')).status).toBe(403);
  expect((await call('owner', `/hooks/${token}/events`, undefined, 'DELETE')).status).toBe(200);
});
