// Runs two real host processes as two profiles of a fake Chrome install.
// Set HOST_BIN to test a built standalone binary instead of host/host.js.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { browsersForPlatform } from '../host/lib/browsers.js';
import { createDecoder, encodeMessage } from '../host/lib/native-messaging.js';

const EXT_ID = 'epmifmmbnihenpgdkhgbhphipbmilfab';
const HOST_SCRIPT = new URL('../host/host.js', import.meta.url).pathname;

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'cps-home-'));
const env = {
  ...process.env,
  HOME: home,
  USERPROFILE: home,
  XDG_CONFIG_HOME: path.join(home, '.config'),
  LOCALAPPDATA: path.join(home, 'AppData', 'Local'),
  APPDATA: path.join(home, 'AppData', 'Roaming'),
};
const chrome = browsersForPlatform(process.platform, env, home).find((b) => b.id === 'chrome');
const hosts = [];

function startHost() {
  const [cmd, args] = process.env.HOST_BIN ? [process.env.HOST_BIN, []] : [process.execPath, [HOST_SCRIPT]];
  const child = spawn(cmd, [...args, `chrome-extension://${EXT_ID}/`], { env });
  const waiting = new Map();
  const host = { child, focusRequests: 0, seq: 0 };
  child.stdout.on(
    'data',
    createDecoder((msg) => {
      if (msg.type === 'focus') {
        host.focusRequests++;
        child.stdin.write(encodeMessage({ type: 'focusResult', id: msg.id, ok: true }));
      } else {
        waiting.get(msg.replyTo)?.(msg);
      }
    }),
  );
  host.call = (type, extra = {}) =>
    new Promise((resolve) => {
      const id = ++host.seq;
      waiting.set(id, resolve);
      child.stdin.write(encodeMessage({ id, type, ...extra }));
    });
  host.stop = () => new Promise((resolve) => (child.once('exit', resolve), child.stdin.end()));
  hosts.push(host);
  return host;
}

const status = (reply) => reply.profiles.map((p) => `${p.name}:${p.current ? 'current' : p.open ? 'open' : 'closed'}`);

before(() => {
  fs.mkdirSync(chrome.userDataDir, { recursive: true });
  fs.writeFileSync(
    path.join(chrome.userDataDir, 'Local State'),
    JSON.stringify({
      profile: {
        profiles_order: ['Default', 'Profile 1'],
        info_cache: { Default: { name: 'Work' }, 'Profile 1': { name: 'Personal' } },
      },
    }),
  );
  // Profile 1's token is discoverable on disk; Default's is not, forcing manual setup.
  const store = path.join(chrome.userDataDir, 'Profile 1', 'Local Extension Settings', EXT_ID);
  fs.mkdirSync(store, { recursive: true });
  fs.writeFileSync(path.join(store, '000003.log'), 'xx"cps-B"xx');
});

after(async () => {
  await Promise.all(hosts.map((h) => h.child.exitCode === null && h.stop()));
  fs.rmSync(home, { recursive: true, force: true });
});

test('two profiles identify, focus each other and notice when one closes', async () => {
  const a = startHost();
  const b = startHost();

  assert.equal((await a.call('hello', { token: 'cps-A' })).needsSetup, true);
  assert.equal((await b.call('hello', { token: 'cps-B' })).profile.dir, 'Profile 1');
  assert.equal((await a.call('setProfile', { token: 'cps-A', browserId: 'chrome', dir: 'Default' })).ok, true);

  assert.deepEqual(status(await a.call('list')), ['Work:current', 'Personal:open']);

  assert.equal((await a.call('switch', { dir: 'Profile 1' })).method, 'focused');
  await b.call('activated');
  assert.equal((await a.call('cycle', { direction: 1 })).method, 'focused');
  assert.equal((await a.call('switchRecent')).method, 'focused');
  assert.equal(b.focusRequests, 3);

  // B became the active profile, so A is the one whose tabs may be unloaded.
  const infoA = await a.call('discardInfo');
  assert.equal(infoA.selfDir, 'Default');
  assert.equal(infoA.activeDir, 'Profile 1');
  assert.ok(infoA.switchedAt > 0);
  assert.deepEqual(infoA.settings, { discardAfterMinutes: 15, excludedSites: [] });

  // Settings are validated and shared between profiles.
  const saved = await a.call('setSettings', { settings: { discardAfterMinutes: 30, excludedSites: ['https://www.slack.com/x'] } });
  assert.deepEqual(saved.settings, { discardAfterMinutes: 30, excludedSites: ['slack.com'] });
  assert.deepEqual((await b.call('getSettings')).settings, saved.settings);

  await b.stop();
  assert.deepEqual(status(await a.call('list')), ['Work:current', 'Personal:closed']);
  assert.equal((await a.call('cycle', { direction: 1 })).reason, 'no-other-open-profiles');
});
