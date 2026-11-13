#!/usr/bin/env node
// Generates a new manifest "key" so the unpacked extension has the same ID in every profile.
// Usage: node scripts/gen-key.js [--write]
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { extensionIdFromKey } from './extension-id.js';

const { publicKey } = crypto.generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'der' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});
const key = publicKey.toString('base64');
console.log(`key: ${key}\nid:  ${extensionIdFromKey(key)}`);

if (process.argv.includes('--write')) {
  const file = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'extension', 'manifest.json');
  const manifest = JSON.parse(fs.readFileSync(file, 'utf8'));
  manifest.key = key;
  fs.writeFileSync(file, `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(`updated ${file}`);
}
