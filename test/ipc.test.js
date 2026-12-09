import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { closeServer, endpointFor, request, serve } from '../host/lib/ipc.js';

const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cps-ipc-'));

test('endpoints are stable and distinct per profile', () => {
  const a = endpointFor('/udd', 'Default', { baseDir });
  assert.equal(a, endpointFor('/udd', 'Default', { baseDir }));
  assert.notEqual(a, endpointFor('/udd', 'Profile 1', { baseDir }));
  assert.match(endpointFor('/udd', 'Default', { platform: 'win32' }), /^\\\\\.\\pipe\\/);
});

test('request/serve round-trip and offline detection', async () => {
  const endpoint = endpointFor('/udd', 'roundtrip', { baseDir });
  const server = await serve(endpoint, async (msg) => ({ ok: true, echo: msg.type }));
  assert.deepEqual(await request(endpoint, { type: 'ping' }), { ok: true, echo: 'ping' });
  await closeServer(server, endpoint);
  assert.equal(await request(endpoint, { type: 'ping' }, 300), null);
});

test('serve replaces a stale socket file', { skip: process.platform === 'win32' }, async () => {
  const endpoint = endpointFor('/udd', 'stale', { baseDir });
  // Leave a socket file with no listener behind, as a crashed host would.
  const dead = net.createServer();
  await new Promise((resolve) => dead.listen(endpoint, resolve));
  dead.close();
  if (!fs.existsSync(endpoint)) fs.writeFileSync(endpoint, '');

  const server = await serve(endpoint, async () => ({ ok: true }));
  assert.deepEqual(await request(endpoint, { type: 'ping' }), { ok: true });
  await closeServer(server, endpoint);
});
