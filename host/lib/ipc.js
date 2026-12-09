import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { APP_DIR_NAME } from './constants.js';
import { socketDir } from './paths.js';

const hash = (value, length = 16) => crypto.createHash('sha256').update(value).digest('hex').slice(0, length);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Unix socket path / Windows named pipe that the host of a given profile listens on. */
export function endpointFor(userDataDir, profileDir, { platform = process.platform, baseDir } = {}) {
  const id = hash(`${userDataDir}\0${profileDir}`);
  if (platform === 'win32') return `\\\\.\\pipe\\${APP_DIR_NAME}-${hash(os.userInfo().username, 8)}-${id}`;
  return path.join(baseDir ?? socketDir(), `${id}.sock`);
}

const isPipe = (endpoint) => endpoint.startsWith('\\\\.\\pipe\\');

function onFirstLine(socket, callback) {
  let buffer = '';
  socket.setEncoding('utf8');
  const onData = (chunk) => {
    buffer += chunk;
    const newline = buffer.indexOf('\n');
    if (newline === -1) return;
    socket.off('data', onData);
    let message = null;
    try {
      message = JSON.parse(buffer.slice(0, newline));
    } catch {}
    callback(message);
  };
  socket.on('data', onData);
}

/** Sends one JSON line and resolves with the JSON reply, or null on error/timeout. */
export function request(endpoint, message, timeoutMs = 1000) {
  return new Promise((resolve) => {
    const socket = net.createConnection(endpoint);
    let done = false;
    const finish = (value) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      socket.destroy();
      resolve(value);
    };
    const timer = setTimeout(() => finish(null), timeoutMs);
    socket.on('error', () => finish(null));
    socket.on('close', () => finish(null));
    socket.on('connect', () => socket.write(`${JSON.stringify(message)}\n`));
    onFirstLine(socket, finish);
  });
}

/** Listens on `endpoint`; `handler(msg)` returns the reply. Cleans up stale unix sockets. */
export async function serve(endpoint, handler, { retries = 10, retryDelayMs = 300 } = {}) {
  const server = net.createServer((socket) => {
    socket.on('error', () => {});
    onFirstLine(socket, async (message) => {
      let reply;
      try {
        reply = await handler(message ?? {});
      } catch (err) {
        reply = { ok: false, error: err.message };
      }
      socket.end(`${JSON.stringify(reply ?? { ok: true })}\n`);
    });
  });

  for (let attempt = 0; ; attempt++) {
    try {
      await new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(endpoint, () => {
          server.off('error', reject);
          resolve();
        });
      });
      return server;
    } catch (err) {
      if (err.code !== 'EADDRINUSE' || attempt >= retries) throw err;
      // A dead host can leave its socket file behind; a live one (e.g. a host that is
      // still shutting down after an extension reload) gets a moment to exit.
      if (!isPipe(endpoint) && !(await request(endpoint, { type: 'ping' }, 300))) {
        try {
          fs.unlinkSync(endpoint);
        } catch {}
        continue;
      }
      await sleep(retryDelayMs);
    }
  }
}

export function closeServer(server, endpoint) {
  return new Promise((resolve) => {
    if (!server) return resolve();
    server.close(() => resolve());
    if (endpoint && !isPipe(endpoint)) {
      try {
        fs.unlinkSync(endpoint);
      } catch {}
    }
  });
}
