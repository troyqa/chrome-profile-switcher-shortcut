const form = document.getElementById('form');
const minutesInput = document.getElementById('minutes');
const sitesInput = document.getElementById('sites');
const statusEl = document.getElementById('status');

function callHost(call, payload = {}) {
  return chrome.runtime.sendMessage({ type: 'host', call, payload });
}

function setStatus(text, isError = false) {
  statusEl.textContent = text;
  statusEl.classList.toggle('error', isError);
}

function show(settings) {
  minutesInput.value = settings.discardAfterMinutes;
  sitesInput.value = settings.excludedSites.join('\n');
}

async function load() {
  const reply = await callHost('getSettings').catch((err) => ({ ok: false, error: err.message }));
  if (!reply?.ok) return setStatus(`Can't load settings: ${reply?.error ?? 'helper not available'}`, true);
  show(reply.settings);
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const settings = {
    discardAfterMinutes: Number(minutesInput.value),
    excludedSites: sitesInput.value.split('\n').filter((line) => line.trim()),
  };
  const reply = await callHost('setSettings', { settings }).catch((err) => ({ ok: false, error: err.message }));
  if (!reply?.ok) return setStatus(`Not saved: ${reply?.error ?? 'helper not available'}`, true);
  // Show the cleaned-up values (e.g. "https://www.slack.com/x" → "slack.com").
  show(reply.settings);
  const skipped = settings.excludedSites.length - reply.settings.excludedSites.length;
  setStatus(skipped > 0 ? `Saved. Ignored ${skipped} invalid or duplicate line(s).` : 'Saved.');
});

load();
