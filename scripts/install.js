#!/usr/bin/env node
// Registers the native messaging host with Chrome/Chromium.
// Usage: node scripts/install.js [--dev] [--uninstall] [--browser chrome,chromium]
//   default    build a standalone binary and install it outside the project folder
//   --dev      run host/host.js from this checkout with the current Node (for development)
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { browsersForPlatform } from '../host/lib/browsers.js';
import { HOST_NAME } from '../host/lib/constants.js';
import { configDir } from '../host/lib/paths.js';
import { extensionIdFromKey } from './extension-id.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const isWindows = process.platform === 'win32';
const binDir = path.join(configDir(), 'bin');
const devLauncher = path.join(root, 'host', isWindows ? 'run-host.bat' : 'run-host.sh');
const windowsManifest = path.join(configDir(), `${HOST_NAME}.json`);

const args = process.argv.slice(2);
const uninstall = args.includes('--uninstall');
const dev = args.includes('--dev');
const flag = args.findIndex((a) => a === '--browser' || a.startsWith('--browser='));
const only = flag === -1 ? null : (args[flag].includes('=') ? args[flag].split('=')[1] : args[flag + 1] ?? '').split(',');

const browsers = browsersForPlatform().filter((b) => (only ? only.includes(b.id) : fs.existsSync(b.userDataDir)));
if (browsers.length === 0) {
  console.error('No supported browser found. Use --browser chrome to force one.');
  process.exit(1);
}

if (uninstall) {
  for (const browser of browsers) {
    if (isWindows) {
      try {
        execFileSync('reg', ['delete', `${browser.registryKey}\\${HOST_NAME}`, '/f'], { stdio: 'ignore' });
      } catch {}
    } else {
      fs.rmSync(path.join(browser.nativeHostsDir, `${HOST_NAME}.json`), { force: true });
    }
    console.log(`Removed native host from ${browser.name}`);
  }
  for (const target of [devLauncher, windowsManifest, binDir]) fs.rmSync(target, { recursive: true, force: true });
  process.exit(0);
}

const hostPath = dev ? writeDevLauncher() : await installBinary();

const extensionManifest = JSON.parse(fs.readFileSync(path.join(root, 'extension', 'manifest.json'), 'utf8'));
const extensionId = extensionIdFromKey(extensionManifest.key);
const manifestJson = `${JSON.stringify(
  {
    name: HOST_NAME,
    description: 'Chrome Profile Switcher helper',
    path: hostPath,
    type: 'stdio',
    allowed_origins: [`chrome-extension://${extensionId}/`],
  },
  null,
  2,
)}\n`;

for (const browser of browsers) {
  if (isWindows) {
    fs.writeFileSync(windowsManifest, manifestJson);
    execFileSync('reg', ['add', `${browser.registryKey}\\${HOST_NAME}`, '/ve', '/t', 'REG_SZ', '/d', windowsManifest, '/f'], {
      stdio: 'ignore',
    });
  } else {
    fs.mkdirSync(browser.nativeHostsDir, { recursive: true });
    fs.writeFileSync(path.join(browser.nativeHostsDir, `${HOST_NAME}.json`), manifestJson);
  }
  console.log(`Registered native host for ${browser.name}`);
}

console.log(`
Extension ID: ${extensionId}
Helper:       ${hostPath}${dev ? `\n              (dev mode: re-run after moving the project or changing Node versions)` : ''}

Next: in every profile, open chrome://extensions, enable Developer mode,
click "Load unpacked" and select: ${path.join(root, 'extension')}
If the extension is already loaded, click Reload on it so the helper restarts.`);

/** Wrapper that runs the source with this exact Node, since Chrome starts hosts with a minimal PATH. */
function writeDevLauncher() {
  const hostScript = path.join(root, 'host', 'host.js');
  if (isWindows) fs.writeFileSync(devLauncher, `@echo off\r\n"${process.execPath}" "${hostScript}" %*\r\n`);
  else fs.writeFileSync(devLauncher, `#!/bin/sh\nexec "${process.execPath}" "${hostScript}" "$@"\n`, { mode: 0o755 });
  return devLauncher;
}

async function installBinary() {
  const { buildHost, BINARY_NAME } = await import('./build-host.js');
  const built = await buildHost();
  const target = path.join(binDir, BINARY_NAME);
  fs.mkdirSync(binDir, { recursive: true });
  // Running helpers keep the old file open: move it aside instead of overwriting it in place.
  const old = `${target}.old`;
  fs.rmSync(old, { force: true });
  if (fs.existsSync(target)) fs.renameSync(target, old);
  fs.copyFileSync(built, target);
  fs.chmodSync(target, 0o755);
  try {
    fs.rmSync(old, { force: true });
  } catch {} // Windows: still locked by a running helper; removed on the next install.
  return target;
}
