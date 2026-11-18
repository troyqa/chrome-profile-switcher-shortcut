#!/usr/bin/env node
// Builds the native host as a standalone executable (Node single executable application),
// so it runs without Node installed or the project folder present.
// Usage: node scripts/build-host.js   → dist/profile-switcher-host[.exe]
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { inject } from 'postject';

const SEA_FUSE = 'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const isWindows = process.platform === 'win32';
const isMac = process.platform === 'darwin';

export const BINARY_NAME = isWindows ? 'profile-switcher-host.exe' : 'profile-switcher-host';

export async function buildHost() {
  fs.rmSync(dist, { recursive: true, force: true });
  fs.mkdirSync(dist, { recursive: true });

  // SEA needs a single CommonJS entry file.
  const bundle = path.join(dist, 'host.cjs');
  await build({
    entryPoints: [path.join(root, 'host', 'host.js')],
    outfile: bundle,
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: `node${process.versions.node.split('.')[0]}`,
    logLevel: 'warning',
  });

  const blob = path.join(dist, 'host.blob');
  const seaConfig = path.join(dist, 'sea-config.json');
  fs.writeFileSync(seaConfig, JSON.stringify({ main: bundle, output: blob, disableExperimentalSEAWarning: true }));
  execFileSync(process.execPath, ['--experimental-sea-config', seaConfig], { stdio: 'inherit' });

  const binary = path.join(dist, BINARY_NAME);
  fs.copyFileSync(process.execPath, binary);
  fs.chmodSync(binary, 0o755);
  if (isMac) execFileSync('codesign', ['--remove-signature', binary]);
  await inject(binary, 'NODE_SEA_BLOB', fs.readFileSync(blob), {
    sentinelFuse: SEA_FUSE,
    ...(isMac ? { machoSegmentName: 'NODE_SEA' } : {}),
  });
  // macOS refuses to run unsigned arm64 binaries; an ad-hoc signature is enough locally.
  if (isMac) execFileSync('codesign', ['--sign', '-', binary]);

  for (const file of [bundle, blob, seaConfig]) fs.rmSync(file);
  return binary;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const binary = await buildHost();
  console.log(`Built ${binary} (${(fs.statSync(binary).size / 1e6).toFixed(0)} MB)`);
}
