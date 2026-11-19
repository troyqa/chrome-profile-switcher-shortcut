import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inactiveForMs, isExcluded, selectTabsToDiscard } from '../extension/discard.js';
import { normalizeSettings, normalizeSite } from '../host/lib/settings.js';

test('normalizeSite reduces input to a bare hostname', () => {
  assert.equal(normalizeSite('https://www.Slack.com/client/T1'), 'slack.com');
  assert.equal(normalizeSite('*.google.com'), 'google.com');
  assert.equal(normalizeSite('  mail.google.com  '), 'mail.google.com');
  assert.equal(normalizeSite('not a site'), null);
  assert.equal(normalizeSite(''), null);
});

test('normalizeSettings clamps minutes and dedupes sites', () => {
  assert.deepEqual(normalizeSettings({ discardAfterMinutes: '0', excludedSites: ['slack.com', 'www.slack.com', '??'] }), {
    discardAfterMinutes: 1,
    excludedSites: ['slack.com'],
  });
  assert.equal(normalizeSettings({ discardAfterMinutes: 99999 }).discardAfterMinutes, 1440);
  assert.equal(normalizeSettings({}).discardAfterMinutes, 15);
});

test('isExcluded matches the site and its subdomains only', () => {
  assert.equal(isExcluded('https://app.slack.com/x', ['slack.com']), true);
  assert.equal(isExcluded('https://www.slack.com/', ['slack.com']), true);
  assert.equal(isExcluded('https://notslack.com/', ['slack.com']), false);
});

test('selectTabsToDiscard applies the fixed rules and exclusions', () => {
  const tab = (id, extra = {}) => ({ id, url: `https://site${id}.com/`, active: false, pinned: false, audible: false, ...extra });
  const tabs = [
    tab(1),
    tab(2, { active: true }),
    tab(3, { pinned: true }),
    tab(4, { audible: true }),
    tab(5, { discarded: true }),
    tab(6, { autoDiscardable: false }),
    tab(7, { url: 'chrome://settings/' }),
    tab(8, { url: 'https://app.slack.com/' }),
    tab(9),
  ];
  assert.deepEqual(selectTabsToDiscard(tabs, ['slack.com']).map((t) => t.id), [1, 9]);
});

test('inactivity counts only after another profile became active', () => {
  const base = { now: 100_000, blurredAt: 10_000, selfDir: 'A', switchedAt: 40_000 };
  // Focus moved to another app, A is still the profile in use.
  assert.equal(inactiveForMs({ ...base, activeDir: 'A' }), 0);
  // Switched to B after A had already lost focus: count from the switch.
  assert.equal(inactiveForMs({ ...base, activeDir: 'B' }), 60_000);
  // A lost focus after the last switch: count from losing focus.
  assert.equal(inactiveForMs({ ...base, activeDir: 'B', blurredAt: 70_000 }), 30_000);
  // A window of A is focused.
  assert.equal(inactiveForMs({ ...base, activeDir: 'B', blurredAt: undefined }), 0);
});
