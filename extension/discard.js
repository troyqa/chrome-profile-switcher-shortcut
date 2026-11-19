/** True if `url`'s host is one of `sites` or a subdomain of one (sites are normalized hostnames). */
export function isExcluded(url, sites) {
  let host;
  try {
    host = new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return false;
  }
  return sites.some((site) => host === site || host.endsWith(`.${site}`));
}

/**
 * Tabs that can be unloaded. Fixed rules: never the active tab of a window, pinned or
 * audible tabs, tabs Chrome marks non-discardable, or non-web pages.
 */
export function selectTabsToDiscard(tabs, excludedSites) {
  return tabs.filter(
    (tab) =>
      !tab.active &&
      !tab.pinned &&
      !tab.audible &&
      !tab.discarded &&
      tab.autoDiscardable !== false &&
      /^https?:\/\//.test(tab.url ?? '') &&
      !isExcluded(tab.url, excludedSites),
  );
}

/** How long this profile has been inactive, or 0 if it is still the profile in use. */
export function inactiveForMs({ now, blurredAt, selfDir, activeDir, switchedAt }) {
  // Losing focus to another app doesn't count: the profile is inactive only once
  // another profile became the active one.
  if (!blurredAt || !selfDir || !activeDir || activeDir === selfDir) return 0;
  return Math.max(0, now - Math.max(blurredAt, switchedAt ?? 0));
}
