#!/usr/bin/env node
// Registers the native messaging host with Chrome/Chromium.
// Usage: node scripts/install.js [--uninstall] [--browser chrome,chromium]
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { browsersForPlatform } from '../host/lib/browsers.js';
import { HOST_NAME } from '../host/lib/constants.js';
import { extensionIdFromKey } from './extension-id.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const hostDir = path.join(root, 'host');
const isWindows = process.platform === 'win32';
const launcher = path.join(hostDir, isWindows ? 'run-host.bat' : 'run-host.sh');
const windowsManifest = path.join(hostDir, `${HOST_NAME}.json`);

const args = process.argv.slice(2);
const uninstall = args.includes('--uninstall');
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
  fs.rmSync(launcher, { force: true });
  fs.rmSync(windowsManifest, { force: true });
  process.exit(0);
}

const extensionManifest = JSON.parse(fs.readFileSync(path.join(root, 'extension', 'manifest.json'), 'utf8'));
const extensionId = extensionIdFromKey(extensionManifest.key);
const hostScript = path.join(hostDir, 'host.js');

// Chrome starts hosts with a minimal environment, so pin the absolute node path.
if (isWindows) {
  fs.writeFileSync(launcher, `@echo off\r\n"${process.execPath}" "${hostScript}" %*\r\n`);
} else {
  fs.writeFileSync(launcher, `#!/bin/sh\nexec "${process.execPath}" "${hostScript}" "$@"\n`, { mode: 0o755 });
}

const hostManifest = {
  name: HOST_NAME,
  description: 'Chrome Profile Switcher helper',
  path: launcher,
  type: 'stdio',
  allowed_origins: [`chrome-extension://${extensionId}/`],
};
const manifestJson = `${JSON.stringify(hostManifest, null, 2)}\n`;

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
Node:         ${process.execPath}

Next: in every profile, open chrome://extensions, enable Developer mode,
click "Load unpacked" and select: ${path.join(root, 'extension')}
Re-run this script if you move the project or change Node versions.`);
