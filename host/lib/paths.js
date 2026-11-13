import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { APP_DIR_NAME } from './constants.js';

/** Per-user directory for the helper's state and logs. */
export function configDir() {
  const home = os.homedir();
  let base;
  if (process.platform === 'darwin') base = path.join(home, 'Library', 'Application Support');
  else if (process.platform === 'win32') base = process.env.APPDATA || path.join(home, 'AppData', 'Roaming');
  else base = process.env.XDG_CONFIG_HOME || path.join(home, '.config');
  const dir = path.join(base, APP_DIR_NAME);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/** Private directory holding the per-profile unix sockets. */
export function socketDir() {
  const uid = typeof process.getuid === 'function' ? process.getuid() : 'user';
  const dir = path.join(os.tmpdir(), `${APP_DIR_NAME}-${uid}`);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  return dir;
}
