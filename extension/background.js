// Bridges the popup and keyboard commands to the native host. The open native port
// also keeps this service worker alive, so other profiles can ask us to focus a window.
import { inactiveForMs, selectTabsToDiscard } from './discard.js';

const HOST_NAME = 'com.profile_switcher.host';
const INACTIVITY_ALARM = 'inactivity-check';
const REQUEST_TIMEOUT_MS = 8000;
const MAX_RECONNECT_DELAY_MS = 60_000;

let port = null;
let ready = null;
let seq = 0;
let reconnectDelay = 1000;
let reconnectTimer = null;
const pending = new Map();

async function getToken() {
  const { profileToken } = await chrome.storage.local.get('profileToken');
  if (profileToken) return profileToken;
  const token = `cps-${crypto.randomUUID()}`;
  await chrome.storage.local.set({ profileToken: token });
  return token;
}

function connect() {
  clearTimeout(reconnectTimer);
  port = chrome.runtime.connectNative(HOST_NAME);
  port.onMessage.addListener(onHostMessage);
  port.onDisconnect.addListener(() => {
    const error = chrome.runtime.lastError?.message || 'Native host disconnected';
    console.warn('[profile-switcher]', error);
    port = null;
    ready = null;
    for (const { reject } of pending.values()) reject(new Error(error));
    pending.clear();
    reconnectTimer = setTimeout(connect, reconnectDelay);
    reconnectDelay = Math.min(reconnectDelay * 2, MAX_RECONNECT_DELAY_MS);
  });
  ready = getToken()
    .then((token) => send('hello', { token }))
    .then((reply) => {
      reconnectDelay = 1000;
      return reply;
    });
  ready.catch(() => {});
}

function send(type, payload = {}) {
  if (!port) connect();
  return new Promise((resolve, reject) => {
    const id = ++seq;
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error(`Native host did not answer "${type}"`));
    }, REQUEST_TIMEOUT_MS);
    pending.set(id, {
      resolve: (value) => (clearTimeout(timer), resolve(value)),
      reject: (err) => (clearTimeout(timer), reject(err)),
    });
    port.postMessage({ id, type, ...payload });
  });
}

/** Sends a request once the host has identified this profile. */
async function call(type, payload) {
  if (!port || !ready) connect();
  await ready;
  return send(type, payload);
}

function onHostMessage(msg) {
  if (msg.replyTo !== undefined) {
    pending.get(msg.replyTo)?.resolve(msg);
    pending.delete(msg.replyTo);
    return;
  }
  if (msg.type === 'focus') {
    focusOwnWindow().then(
      () => port?.postMessage({ type: 'focusResult', id: msg.id, ok: true }),
      (err) => port?.postMessage({ type: 'focusResult', id: msg.id, ok: false, error: err.message }),
    );
  }
}

async function focusOwnWindow() {
  let win = await chrome.windows.getLastFocused({ windowTypes: ['normal'] }).catch(() => null);
  if (!win) [win] = await chrome.windows.getAll({ windowTypes: ['normal'] });
  if (!win) {
    await chrome.windows.create({ focused: true });
    return;
  }
  if (win.state === 'minimized') await chrome.windows.update(win.id, { state: 'normal' });
  await chrome.windows.update(win.id, { focused: true });
}

async function runCommand(command) {
  const request =
    command === 'next-profile'
      ? call('cycle', { direction: 1 })
      : command === 'previous-profile'
        ? call('cycle', { direction: -1 })
        : command === 'last-used-profile'
          ? call('switchRecent')
          : null;
  if (!request) return;
  const reply = await request;
  // Nothing to jump to: show the switcher instead.
  if (!reply.ok && reply.reason) await chrome.action.openPopup().catch(() => {});
}

chrome.commands.onCommand.addListener((command) => {
  runCommand(command).catch((err) => console.warn('[profile-switcher]', err));
});

let activatedTimer = null;
chrome.windows.onFocusChanged.addListener((windowId) => {
  if (windowId === chrome.windows.WINDOW_ID_NONE) return;
  chrome.storage.session.remove('blurredAt');
  clearTimeout(activatedTimer);
  activatedTimer = setTimeout(() => call('activated').catch(() => {}), 300);
});

// --- unloading tabs of inactive profiles -------------------------------------

/** Runs every minute: unloads this profile's tabs once it has been inactive long enough. */
async function checkInactivity() {
  const windows = await chrome.windows.getAll();
  if (windows.length === 0) return;
  if (windows.some((w) => w.focused)) {
    await chrome.storage.session.remove('blurredAt');
    return;
  }
  const now = Date.now();
  let { blurredAt } = await chrome.storage.session.get('blurredAt');
  if (!blurredAt) {
    blurredAt = now;
    await chrome.storage.session.set({ blurredAt });
  }

  const info = await call('discardInfo');
  if (!info.ok) return;
  const inactive = inactiveForMs({ now, blurredAt, ...info });
  if (inactive < info.settings.discardAfterMinutes * 60_000) return;

  const tabs = selectTabsToDiscard(await chrome.tabs.query({}), info.settings.excludedSites);
  for (const tab of tabs) await chrome.tabs.discard(tab.id).catch(() => {});
}

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === INACTIVITY_ALARM) checkInactivity().catch((err) => console.warn('[profile-switcher]', err));
});
chrome.alarms.get(INACTIVITY_ALARM).then((alarm) => {
  if (!alarm) chrome.alarms.create(INACTIVITY_ALARM, { periodInMinutes: 1 });
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type !== 'host') return false;
  const payload = { ...msg.payload };
  const run = msg.call === 'setProfile' ? getToken().then((token) => send('setProfile', { ...payload, token })) : call(msg.call, payload);
  run.then(sendResponse, (err) => sendResponse({ ok: false, error: err.message }));
  return true;
});

// Wake-up hooks; connecting happens at top level on every service worker start.
chrome.runtime.onStartup.addListener(() => {});
chrome.runtime.onInstalled.addListener(() => {});

connect();
