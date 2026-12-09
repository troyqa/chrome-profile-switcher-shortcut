import fs from 'node:fs';
import path from 'node:path';
import { configDir } from './paths.js';

const MAX_SIZE = 512 * 1024;

/** Appends to host.log; stdout is reserved for the native messaging channel. */
export function log(...args) {
  try {
    const file = path.join(configDir(), 'host.log');
    try {
      if (fs.statSync(file).size > MAX_SIZE) fs.renameSync(file, `${file}.old`);
    } catch {}
    const text = args.map((a) => (a instanceof Error ? a.stack : typeof a === 'string' ? a : JSON.stringify(a))).join(' ');
    fs.appendFileSync(file, `${new Date().toISOString()} [${process.pid}] ${text}\n`);
  } catch {}
}
