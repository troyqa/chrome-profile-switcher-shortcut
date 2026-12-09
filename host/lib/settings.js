export const DEFAULT_SETTINGS = Object.freeze({ discardAfterMinutes: 15, excludedSites: [] });

const MIN_MINUTES = 1;
const MAX_MINUTES = 24 * 60;
const MAX_SITES = 500;

/** "https://www.Slack.com/foo" → "slack.com"; null if it isn't a hostname. */
export function normalizeSite(input) {
  let text = String(input ?? '').trim().toLowerCase().replace(/^\*\./, '');
  if (!text) return null;
  if (!/^[a-z][a-z0-9+.-]*:\/\//.test(text)) text = `http://${text}`;
  let host;
  try {
    host = new URL(text).hostname;
  } catch {
    return null;
  }
  host = host.replace(/^www\./, '').replace(/\.$/, '');
  return /^[a-z0-9-]+(\.[a-z0-9-]+)*$/.test(host) ? host : null;
}

/** Validated copy of `input`, falling back to defaults for anything invalid. */
export function normalizeSettings(input = {}) {
  const minutes = Math.round(Number(input.discardAfterMinutes));
  const sites = Array.isArray(input.excludedSites) ? input.excludedSites : [];
  return {
    discardAfterMinutes: Number.isFinite(minutes)
      ? Math.min(MAX_MINUTES, Math.max(MIN_MINUTES, minutes))
      : DEFAULT_SETTINGS.discardAfterMinutes,
    excludedSites: [...new Set(sites.map(normalizeSite).filter(Boolean))].slice(0, MAX_SITES),
  };
}
