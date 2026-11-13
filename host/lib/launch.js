import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { log } from './log.js';

/** First existing candidate; bare names are looked up on PATH. */
export function resolveExecutable(candidates, env = process.env, platform = process.platform) {
  const exts = platform === 'win32' ? (env.PATHEXT || '.EXE;.CMD;.BAT').split(';') : [''];
  for (const candidate of candidates) {
    if (path.isAbsolute(candidate)) {
      if (fs.existsSync(candidate)) return candidate;
      continue;
    }
    for (const dir of (env.PATH || '').split(path.delimiter).filter(Boolean)) {
      for (const ext of exts) {
        const full = path.join(dir, candidate + ext);
        if (fs.existsSync(full)) return full;
      }
    }
  }
  return null;
}

/**
 * Opens a window in `profileDir`. The running browser receives the request via its
 * process singleton, so this never starts a second browser instance.
 */
export function launchProfile(browser, profileDir) {
  const executable = resolveExecutable(browser.executables);
  if (!executable) throw new Error(`Cannot find the ${browser.name} executable`);
  const child = spawn(executable, [`--profile-directory=${profileDir}`], { detached: true, stdio: 'ignore' });
  child.on('error', (err) => log('launch failed', err));
  child.unref();
}
