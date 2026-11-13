import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { extensionIdFromKey } from '../scripts/extension-id.js';

test('manifest key produces a valid extension id', () => {
  const manifest = JSON.parse(fs.readFileSync(new URL('../extension/manifest.json', import.meta.url), 'utf8'));
  assert.match(extensionIdFromKey(manifest.key), /^[a-p]{32}$/);
});
