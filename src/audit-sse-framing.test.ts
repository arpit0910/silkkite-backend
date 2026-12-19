import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { expect, it } from 'vitest';
import { inspectSseStream } from './engines/protocol-engine/streams.js';

async function readEvents(text: string, fragmented = false, maxEvents?: number) {
  const server = http.createServer(async (_req, response) => {
    response.writeHead(200, { 'Content-Type': 'text/event-stream' });
    if (fragmented) {
      for (const byte of Buffer.from(text)) {
        if (response.destroyed) break;
        response.write(Buffer.from([byte])); await delay(2);
      }
      response.end();
    } else response.end(text);
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    return await inspectSseStream({ url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, timeoutMs: 3000, maxEvents });
  } finally { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); }
}

it.each(['\n', '\r\n', '\r'])('parses fragmented UTF-8 and SSE line ending %j', async ending => {
  const result = await readEvents(['\uFEFFdata: café 🪁', 'data: next', '', ''].join(ending), true);
  expect(result.events).toEqual([expect.objectContaining({ event: 'message', data: 'café 🪁\nnext' })]);
});
it('does not turn heartbeats or unknown/id-only fields into messages', async () => {
  const result = await readEvents(': keepalive\n\nretry: 500\n\nid: persisted\n\nunknown: ignored\n\ndata: real\n\n');
  expect(result.events).toEqual([expect.objectContaining({ id: 'persisted', event: 'message', data: 'real' })]);
});
it('preserves payload and field whitespace after removing only one ASCII space', async () => {
  const result = await readEvents('id:  padded \nevent:  custom \ndata:  indented\ndata:\tindented\ndata: trailing  \n\n');
  expect(result.events).toEqual([expect.objectContaining({ id: ' padded ', event: ' custom ', data: ' indented\n\tindented\ntrailing  ' })]);
});
it('retains last-event ID, ignores null-containing IDs and supports explicit ID reset', async () => {
  const result = await readEvents('id: first\ndata: one\n\nid: invalid\0id\ndata: two\n\ndata: three\n\nid:\ndata: four\n\n');
  expect(result.events.map(({ id, data }) => ({ id, data }))).toEqual([
    { id: 'first', data: 'one' }, { id: 'first', data: 'two' }, { id: 'first', data: 'three' }, { id: '', data: 'four' },
  ]);
});
it('dispatches empty data fields, including fields without a colon', async () => {
  const result = await readEvents('data\n\ndata:\n\ndata: \n\n');
  expect(result.events.map(event => event.data)).toEqual(['', '', '']);
});
it('resets the event type after blank lines and discards incomplete final events', async () => {
  const result = await readEvents('event: unused\n\ndata: complete\n\nevent: custom\ndata: unfinished\n');
  expect(result.events).toEqual([expect.objectContaining({ event: 'message', data: 'complete' })]);
});
it('counts real messages rather than keepalives toward the event limit', async () => {
  const result = await readEvents(': ping\n\n: ping\n\ndata: one\n\ndata: two\n\ndata: three\n\n', false, 2);
  expect(result.events.map(event => event.data)).toEqual(['one', 'two']);
  expect(result.truncated).toBe(true);
});
