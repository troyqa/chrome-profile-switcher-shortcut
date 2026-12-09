import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pickCycleTarget, pickRecentTarget, pushRecent, rankRecent } from '../host/lib/selection.js';

test('pickCycleTarget wraps in both directions', () => {
  const open = ['A', 'B', 'C'];
  assert.equal(pickCycleTarget(open, 'C', 1), 'A');
  assert.equal(pickCycleTarget(open, 'A', -1), 'C');
  assert.equal(pickCycleTarget(['A'], 'A', 1), null);
});

test('MRU helpers pick the most recent other profile', () => {
  let mru = [];
  mru = pushRecent(mru, { browserId: 'chrome', dir: 'A' });
  mru = pushRecent(mru, { browserId: 'chromium', dir: 'X' });
  mru = pushRecent(mru, { browserId: 'chrome', dir: 'B' });
  mru = pushRecent(mru, { browserId: 'chrome', dir: 'A' });
  const ranked = rankRecent(mru, 'chrome');
  assert.deepEqual(ranked, ['A', 'B']);
  assert.equal(pickRecentTarget(ranked, 'A', new Set(['A', 'B'])), 'B');
  assert.equal(pickRecentTarget(ranked, 'A', new Set(['A'])), null);
});
