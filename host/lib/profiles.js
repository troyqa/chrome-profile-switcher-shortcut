import fs from 'node:fs';
import path from 'node:path';

const MAX_AVATAR_BYTES = 200 * 1024;

/** Converts Chrome's signed ARGB int (e.g. profile_highlight_color) to "#rrggbb". */
export function argbToCss(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return `#${((value >>> 0) & 0xffffff).toString(16).padStart(6, '0')}`;
}

/** Profiles from "Local State", in Chrome's own menu order. */
export function listProfiles(userDataDir) {
  const localState = JSON.parse(fs.readFileSync(path.join(userDataDir, 'Local State'), 'utf8'));
  const cache = localState.profile?.info_cache ?? {};
  const order = (localState.profile?.profiles_order ?? []).filter((dir) => dir in cache);
  const dirs = [...order, ...Object.keys(cache).filter((dir) => !order.includes(dir))];
  return dirs.map((dir) => {
    const info = cache[dir];
    return {
      dir,
      name: info.name || info.gaia_name || dir,
      account: info.user_name || '',
      color: argbToCss(info.profile_highlight_color ?? info.default_avatar_fill_color),
      avatarPath: info.gaia_picture_file_name ? path.join(userDataDir, dir, info.gaia_picture_file_name) : null,
    };
  });
}

export function readAvatar(avatarPath) {
  if (!avatarPath) return null;
  try {
    const data = fs.readFileSync(avatarPath);
    if (data.length > MAX_AVATAR_BYTES) return null;
    return `data:image/png;base64,${data.toString('base64')}`;
  } catch {
    return null;
  }
}

/**
 * Finds which profile the calling extension runs in. The extension stores a random
 * token in chrome.storage.local, which Chrome persists as plain bytes in the profile's
 * LevelDB files for that extension.
 */
export function findProfileByToken(userDataDir, profileDirs, extensionId, token) {
  const needle = Buffer.from(token, 'utf8');
  for (const dir of profileDirs) {
    const storeDir = path.join(userDataDir, dir, 'Local Extension Settings', extensionId);
    let files;
    try {
      files = fs.readdirSync(storeDir);
    } catch {
      continue;
    }
    for (const file of files) {
      if (!/\.(log|ldb)$/.test(file)) continue;
      try {
        if (fs.readFileSync(path.join(storeDir, file)).includes(needle)) return dir;
      } catch {}
    }
  }
  return null;
}
