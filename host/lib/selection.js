/** Next/previous entry in `openDirs` (wrapping), or null if there is nowhere to go. */
export function pickCycleTarget(openDirs, currentDir, direction) {
  if (openDirs.length < 2) return null;
  const index = openDirs.indexOf(currentDir);
  if (index === -1) return openDirs[0];
  return openDirs[(index + direction + openDirs.length) % openDirs.length];
}

/** Profile dirs for one browser, most recently activated first. */
export function rankRecent(mru = [], browserId) {
  return mru.filter((entry) => entry.browserId === browserId).map((entry) => entry.dir);
}

export function pickRecentTarget(rankedDirs, currentDir, validDirs) {
  return rankedDirs.find((dir) => dir !== currentDir && validDirs.has(dir)) ?? null;
}

/** Moves `entry` to the front of the MRU list. */
export function pushRecent(mru = [], entry, limit = 32) {
  const rest = mru.filter((e) => !(e.browserId === entry.browserId && e.dir === entry.dir));
  return [{ ...entry, at: Date.now() }, ...rest].slice(0, limit);
}
