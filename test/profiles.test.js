import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { argbToCss, findProfileByToken, listProfiles } from '../host/lib/profiles.js';

function makeUserDataDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cps-test-'));
  fs.writeFileSync(
    path.join(dir, 'Local State'),
    JSON.stringify({
      profile: {
        profiles_order: ['Profile 2', 'Default'],
        info_cache: {
          Default: { name: 'Work', user_name: 'me@work.example', profile_highlight_color: -14737376 },
          'Profile 2': { name: 'Personal', default_avatar_fill_color: -1, gaia_picture_file_name: 'pic.png' },
          'Profile 3': { gaia_name: 'Unordered' },
        },
      },
    }),
  );
  return dir;
}

test('argbToCss converts signed ARGB ints', () => {
  assert.equal(argbToCss(-14737376), '#1f2020');
  assert.equal(argbToCss(-1), '#ffffff');
  assert.equal(argbToCss(undefined), null);
});

test('listProfiles follows profiles_order and appends the rest', () => {
  const udd = makeUserDataDir();
  const profiles = listProfiles(udd);
  assert.deepEqual(
    profiles.map((p) => [p.dir, p.name]),
    [
      ['Profile 2', 'Personal'],
      ['Default', 'Work'],
      ['Profile 3', 'Unordered'],
    ],
  );
  assert.equal(profiles[0].avatarPath, path.join(udd, 'Profile 2', 'pic.png'));
  assert.equal(profiles[1].account, 'me@work.example');
});

test('findProfileByToken locates the token in extension storage files', () => {
  const udd = makeUserDataDir();
  const extId = 'a'.repeat(32);
  const store = path.join(udd, 'Profile 2', 'Local Extension Settings', extId);
  fs.mkdirSync(store, { recursive: true });
  fs.writeFileSync(path.join(store, '000003.log'), Buffer.concat([Buffer.from([0, 1, 2]), Buffer.from('"cps-123"')]));
  fs.writeFileSync(path.join(store, 'LOCK'), 'cps-999');

  assert.equal(findProfileByToken(udd, ['Default', 'Profile 2'], extId, 'cps-123'), 'Profile 2');
  assert.equal(findProfileByToken(udd, ['Default', 'Profile 2'], extId, 'cps-999'), null);
});
