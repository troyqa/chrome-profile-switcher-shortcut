#!/usr/bin/env node
// Native messaging host. Chrome starts one instance per connected profile; instances
// talk to each other over per-profile sockets so one profile can focus another's window.
import { availableBrowsers, findBrowser } from './lib/browsers.js';
import { closeServer, endpointFor, request, serve } from './lib/ipc.js';
import { launchProfile } from './lib/launch.js';
import { log } from './lib/log.js';
import { createNativeChannel } from './lib/native-messaging.js';
import { findProfileByToken, listProfiles, readAvatar } from './lib/profiles.js';
import { pickCycleTarget, pickRecentTarget, pushRecent, rankRecent } from './lib/selection.js';
import { DEFAULT_SETTINGS, normalizeSettings } from './lib/settings.js';
import { loadState, updateState } from './lib/state.js';

const PROBE_TIMEOUT_MS = 300;
const FOCUS_TIMEOUT_MS = 1500;
const REMOTE_FOCUS_TIMEOUT_MS = 2500;
const IDENTIFY_ATTEMPTS = 4;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const extensionId = parseExtensionId(process.argv);
const channel = createNativeChannel();

/** @type {{ browser: ReturnType<typeof findBrowser>, dir: string } | null} */
let self = null;
let server = null;
let serverEndpoint = null;
let focusSeq = 0;
let chromeDataBlocked = false;
const pendingFocus = new Map();

log('started', { extensionId, argv: process.argv.slice(2) });

channel.on('message', (msg) => {
  if (msg?.type === 'focusResult') {
    pendingFocus.get(msg.id)?.(msg);
    pendingFocus.delete(msg.id);
    return;
  }
  handle(msg).then(
    (result) => channel.send({ ok: true, ...result, replyTo: msg.id }),
    (err) => {
      log('request failed', msg?.type, err);
      channel.send({ ok: false, error: err.message, replyTo: msg.id });
    },
  );
});
channel.on('error', (err) => log('bad message', err));
channel.on('end', shutdown);
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

async function handle(msg) {
  switch (msg?.type) {
    case 'hello':
      return hello(msg.token);
    case 'setProfile':
      return setProfile(msg.token, msg.browserId, msg.dir);
    case 'list':
      return list();
    case 'switch':
      return switchTo(msg.dir);
    case 'cycle':
      return cycle(msg.direction === -1 ? -1 : 1);
    case 'switchRecent':
      return switchRecent();
    case 'activated':
      if (self) recordActivation(self);
      return {};
    case 'discardInfo':
      return discardInfo();
    case 'getSettings':
      return { settings: normalizeSettings(loadState().settings ?? DEFAULT_SETTINGS) };
    case 'setSettings': {
      const settings = normalizeSettings(msg.settings);
      updateState((s) => (s.settings = settings));
      return { settings };
    }
    default:
      throw new Error(`Unknown message type: ${msg?.type}`);
  }
}

// --- identity ---------------------------------------------------------------

async function hello(token) {
  if (!token) throw new Error('Missing profile token');
  const identity = await identify(token);
  if (identity) await become(identity);
  return { profile: describeSelf(), needsSetup: !self };
}

async function setProfile(token, browserId, dir) {
  const browser = findBrowser(browserId);
  if (!token || !browser || !profileExists(browser, dir)) throw new Error('Unknown profile');
  rememberToken(token, browser, dir);
  await become({ browser, dir });
  return { profile: describeSelf() };
}

async function identify(token) {
  const cached = loadState().tokens[token];
  if (cached) {
    const browser = findBrowser(cached.browserId);
    if (browser && profileExists(browser, cached.dir)) return { browser, dir: cached.dir };
  }
  if (!extensionId) return null;
  // The token may have been written moments ago, so give LevelDB a little time.
  for (let attempt = 0; attempt < IDENTIFY_ATTEMPTS; attempt++) {
    for (const browser of availableBrowsers()) {
      const dirs = safeListProfiles(browser).map((p) => p.dir);
      const dir = findProfileByToken(browser.userDataDir, dirs, extensionId, token);
      if (dir) {
        rememberToken(token, browser, dir);
        return { browser, dir };
      }
    }
    await sleep(500);
  }
  log('could not identify profile for token');
  return null;
}

function rememberToken(token, browser, dir) {
  updateState((s) => (s.tokens[token] = { browserId: browser.id, dir }));
}

async function become(identity) {
  if (self && server && self.browser.id === identity.browser.id && self.dir === identity.dir) return;
  await closeServer(server, serverEndpoint);
  self = identity;
  serverEndpoint = endpointFor(identity.browser.userDataDir, identity.dir);
  try {
    server = await serve(serverEndpoint, onPeerRequest);
    log('listening', { browser: identity.browser.id, dir: identity.dir });
  } catch (err) {
    server = null;
    log('listen failed', err);
  }
}

function describeSelf() {
  if (!self) return null;
  const profile = safeListProfiles(self.browser).find((p) => p.dir === self.dir);
  return { browserId: self.browser.id, browserName: self.browser.name, dir: self.dir, name: profile?.name ?? self.dir };
}

function requireSelf() {
  if (!self) throw new Error('This profile has not been identified yet');
  return self;
}

// --- peers ------------------------------------------------------------------

async function onPeerRequest(msg) {
  if (msg.type === 'ping') return { ok: true };
  if (msg.type === 'focus') return askExtensionToFocus();
  return { ok: false, error: `Unknown peer message: ${msg.type}` };
}

function askExtensionToFocus() {
  return new Promise((resolve) => {
    const id = ++focusSeq;
    const timer = setTimeout(() => {
      pendingFocus.delete(id);
      resolve({ ok: false, error: 'timeout' });
    }, FOCUS_TIMEOUT_MS);
    pendingFocus.set(id, (result) => {
      clearTimeout(timer);
      resolve({ ok: Boolean(result.ok), error: result.error });
    });
    channel.send({ type: 'focus', id });
  });
}

async function isOpen(browser, dir) {
  if (self && browser.id === self.browser.id && dir === self.dir) return true;
  const reply = await request(endpointFor(browser.userDataDir, dir), { type: 'ping' }, PROBE_TIMEOUT_MS);
  return Boolean(reply?.ok);
}

// --- commands ---------------------------------------------------------------

async function list() {
  if (!self) {
    const candidates = setupCandidates();
    if (candidates.length === 0 && chromeDataBlocked) throw new Error(`EPERM: macOS blocked access to browser data (${process.execPath})`);
    return { needsSetup: true, candidates };
  }
  const ranked = rankRecent(loadState().mru, self.browser.id);
  const profiles = await Promise.all(
    safeListProfiles(self.browser).map(async (p) => ({
      dir: p.dir,
      name: p.name,
      account: p.account,
      color: p.color,
      avatar: readAvatar(p.avatarPath),
      current: p.dir === self.dir,
      open: await isOpen(self.browser, p.dir),
      recentRank: ranked.indexOf(p.dir),
    })),
  );
  return { profiles, current: self.dir, browserName: self.browser.name };
}

function setupCandidates() {
  return availableBrowsers().flatMap((browser) =>
    safeListProfiles(browser).map((p) => ({
      browserId: browser.id,
      browserName: browser.name,
      dir: p.dir,
      name: p.name,
      account: p.account,
      color: p.color,
    })),
  );
}

async function switchTo(dir) {
  const me = requireSelf();
  if (dir === me.dir) return { method: 'noop' };
  if (!profileExists(me.browser, dir)) throw new Error(`Unknown profile: ${dir}`);
  const reply = await request(endpointFor(me.browser.userDataDir, dir), { type: 'focus' }, REMOTE_FOCUS_TIMEOUT_MS);
  if (reply?.ok) return { method: 'focused' };
  // No live extension in that profile (closed, or extension not installed there).
  launchProfile(me.browser, dir);
  return { method: 'launched' };
}

async function cycle(direction) {
  const me = requireSelf();
  const dirs = safeListProfiles(me.browser).map((p) => p.dir);
  const open = await Promise.all(dirs.map(async (dir) => ((await isOpen(me.browser, dir)) ? dir : null)));
  const target = pickCycleTarget(open.filter(Boolean), me.dir, direction);
  if (!target) return { ok: false, reason: 'no-other-open-profiles' };
  return switchTo(target);
}

async function switchRecent() {
  const me = requireSelf();
  const valid = new Set(safeListProfiles(me.browser).map((p) => p.dir));
  const target = pickRecentTarget(rankRecent(loadState().mru, me.browser.id), me.dir, valid);
  if (!target) return { ok: false, reason: 'no-recent-profile' };
  return switchTo(target);
}

function recordActivation(me) {
  updateState((s) => {
    const previous = rankRecent(s.mru, me.browser.id)[0];
    s.mru = pushRecent(s.mru, { browserId: me.browser.id, dir: me.dir });
    // When the active profile changes; tab unloading counts inactivity from here.
    if (previous !== me.dir) s.switchedAt = { ...s.switchedAt, [me.browser.id]: Date.now() };
  });
}

/** What the extension needs to decide whether to unload this profile's tabs. */
function discardInfo() {
  const me = requireSelf();
  const state = loadState();
  return {
    selfDir: me.dir,
    activeDir: rankRecent(state.mru, me.browser.id)[0] ?? null,
    switchedAt: state.switchedAt?.[me.browser.id] ?? 0,
    settings: normalizeSettings(state.settings ?? DEFAULT_SETTINGS),
  };
}

// --- helpers ----------------------------------------------------------------

function safeListProfiles(browser) {
  try {
    return listProfiles(browser.userDataDir);
  } catch (err) {
    log('cannot read profiles', browser.id, err.message);
    // macOS 27+ blocks other apps from reading browser data unless granted Full Disk Access.
    if (err.code === 'EPERM') chromeDataBlocked = true;
    return [];
  }
}

function profileExists(browser, dir) {
  return safeListProfiles(browser).some((p) => p.dir === dir);
}

function parseExtensionId(argv) {
  for (const arg of argv) {
    const match = /^chrome-extension:\/\/([a-p]{32})\/?$/.exec(arg);
    if (match) return match[1];
  }
  return null;
}

let shuttingDown = false;
async function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  log('exiting');
  await closeServer(server, serverEndpoint);
  process.exit(0);
}
