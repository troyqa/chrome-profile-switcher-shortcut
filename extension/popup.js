const filterInput = document.getElementById('filter');
const listEl = document.getElementById('list');
const messageEl = document.getElementById('message');

/** 'switch' lists this browser's profiles; 'setup' asks which profile this is. */
let mode = 'switch';
let items = [];
let visible = [];
let selected = 0;

function callHost(call, payload = {}) {
  return chrome.runtime.sendMessage({ type: 'host', call, payload });
}

async function load() {
  let reply;
  try {
    reply = await callHost('list');
  } catch (err) {
    reply = { ok: false, error: err.message };
  }
  if (!reply?.ok) return showError(reply?.error);

  messageEl.hidden = true;
  if (reply.needsSetup) {
    mode = 'setup';
    items = reply.candidates;
    showMessage('<h2>Which profile is this?</h2>Couldn’t detect it automatically. Pick it once and it will be remembered.');
    selected = 0;
  } else {
    mode = 'switch';
    items = reply.profiles;
    selected = -1;
  }
  render();
}

function render() {
  const query = filterInput.value.trim().toLowerCase();
  visible = items.filter((p) => !query || `${p.name} ${p.account}`.toLowerCase().includes(query));

  if (selected < 0) selected = defaultSelection();
  selected = Math.max(0, Math.min(selected, visible.length - 1));

  listEl.replaceChildren(...visible.map(renderItem));
  listEl.children[selected]?.scrollIntoView({ block: 'nearest' });
}

/** Most recently used other profile, so Enter jumps back and forth. */
function defaultSelection() {
  if (mode !== 'switch') return 0;
  const candidates = visible.map((p, i) => ({ p, i })).filter(({ p }) => !p.current);
  if (candidates.length === 0) return 0;
  const recent = candidates.filter(({ p }) => p.recentRank >= 0).sort((a, b) => a.p.recentRank - b.p.recentRank);
  return (recent[0] ?? candidates[0]).i;
}

function renderItem(profile, index) {
  const li = document.createElement('li');
  li.className = 'profile';
  li.setAttribute('role', 'option');
  li.classList.toggle('selected', index === selected);
  li.classList.toggle('current', Boolean(profile.current));

  const position = items.indexOf(profile) + 1;
  const key = document.createElement('span');
  key.className = 'key';
  key.textContent = mode === 'switch' && position <= 9 ? String(position) : '';

  let avatar;
  if (profile.avatar) {
    avatar = document.createElement('img');
    avatar.src = profile.avatar;
    avatar.alt = '';
  } else {
    avatar = document.createElement('span');
    avatar.textContent = (profile.name || '?').trim().charAt(0).toUpperCase();
    if (profile.color) avatar.style.background = profile.color;
  }
  avatar.className = 'avatar';

  const text = document.createElement('div');
  text.className = 'text';
  const name = document.createElement('div');
  name.className = 'name';
  name.textContent = profile.name;
  const account = document.createElement('div');
  account.className = 'account';
  account.textContent = mode === 'setup' ? `${profile.browserName} · ${profile.dir}` : profile.account || profile.dir;
  text.append(name, account);

  const status = document.createElement('span');
  status.className = 'status';
  if (mode === 'switch') {
    status.textContent = profile.current ? 'current' : profile.open ? 'open' : '';
    status.classList.toggle('open', Boolean(profile.open && !profile.current));
  }

  li.append(key, avatar, text, status);
  li.addEventListener('click', () => activate(profile));
  li.addEventListener('mousemove', () => {
    if (selected !== index) {
      selected = index;
      render();
    }
  });
  return li;
}

async function activate(profile) {
  if (!profile) return;
  if (mode === 'setup') {
    const reply = await callHost('setProfile', { browserId: profile.browserId, dir: profile.dir });
    if (!reply?.ok) return showError(reply?.error);
    filterInput.value = '';
    return load();
  }
  if (profile.current) return window.close();
  const reply = await callHost('switch', { dir: profile.dir });
  if (!reply?.ok) return showError(reply?.error);
  window.close();
}

function showMessage(html) {
  messageEl.innerHTML = html;
  messageEl.hidden = false;
}

function showError(error = 'Unknown error') {
  listEl.replaceChildren();
  if (/native messaging host not found|forbidden/i.test(error)) {
    showMessage(
      '<h2>Helper not installed</h2>Run <code>npm run install-host</code> in the project folder, then reload this extension.',
    );
  } else if (/EPERM/.test(error)) {
    const helperPath = /\((.+)\)$/.exec(error)?.[1] ?? 'the profile-switcher-host helper';
    showMessage(
      '<h2>macOS is blocking the helper</h2>macOS doesn’t let other apps read Chrome’s data without permission. ' +
        'Open <b>System Settings → Privacy &amp; Security → Full Disk Access</b>, click <b>+</b>, press <b>⌘⇧G</b> and paste:' +
        `<p><code>${escapeHtml(helperPath)}</code></p>Then reload this extension. Re-grant after every <code>npm run install-host</code>.`,
    );
  } else {
    showMessage(`<h2>Something went wrong</h2>${escapeHtml(error)}`);
  }
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

filterInput.addEventListener('input', () => {
  selected = filterInput.value.trim() ? 0 : -1;
  render();
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault();
    if (visible.length === 0) return;
    selected = (selected + (event.key === 'ArrowDown' ? 1 : -1) + visible.length) % visible.length;
    render();
  } else if (event.key === 'Enter') {
    event.preventDefault();
    activate(visible[selected]);
  } else if (event.key === 'Escape') {
    window.close();
  } else if (mode === 'switch' && /^[1-9]$/.test(event.key) && filterInput.value === '') {
    event.preventDefault();
    activate(items[Number(event.key) - 1]);
  }
});

document.getElementById('shortcuts').addEventListener('click', (event) => {
  event.preventDefault();
  chrome.tabs.create({ url: 'chrome://extensions/shortcuts' });
});

document.getElementById('settings').addEventListener('click', (event) => {
  event.preventDefault();
  chrome.runtime.openOptionsPage();
});

filterInput.focus();
load();
