import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** Chromium-based browsers the helper knows how to find, per platform. */
export function browsersForPlatform(platform = process.platform, env = process.env, home = os.homedir()) {
  const localAppData = env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
  const programDirs = [env.PROGRAMFILES, env['PROGRAMFILES(X86)'], localAppData].filter(Boolean);
  const xdgConfig = env.XDG_CONFIG_HOME || path.join(home, '.config');
  const macSupport = path.join(home, 'Library', 'Application Support');

  const defs = [
    {
      id: 'chrome',
      name: 'Google Chrome',
      userDataDir: {
        darwin: path.join(macSupport, 'Google', 'Chrome'),
        win32: path.join(localAppData, 'Google', 'Chrome', 'User Data'),
        linux: path.join(xdgConfig, 'google-chrome'),
      },
      registryKey: 'HKCU\\Software\\Google\\Chrome\\NativeMessagingHosts',
      executables: {
        darwin: [
          '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
          path.join(home, 'Applications', 'Google Chrome.app', 'Contents', 'MacOS', 'Google Chrome'),
        ],
        win32: programDirs.map((dir) => path.join(dir, 'Google', 'Chrome', 'Application', 'chrome.exe')),
        linux: ['google-chrome', 'google-chrome-stable'],
      },
    },
    {
      id: 'chromium',
      name: 'Chromium',
      userDataDir: {
        darwin: path.join(macSupport, 'Chromium'),
        win32: path.join(localAppData, 'Chromium', 'User Data'),
        linux: path.join(xdgConfig, 'chromium'),
      },
      registryKey: 'HKCU\\Software\\Chromium\\NativeMessagingHosts',
      executables: {
        darwin: [
          '/Applications/Chromium.app/Contents/MacOS/Chromium',
          path.join(home, 'Applications', 'Chromium.app', 'Contents', 'MacOS', 'Chromium'),
        ],
        win32: programDirs.map((dir) => path.join(dir, 'Chromium', 'Application', 'chrome.exe')),
        linux: ['chromium', 'chromium-browser'],
      },
    },
  ];

  const key = platform === 'darwin' || platform === 'win32' ? platform : 'linux';
  return defs.map((d) => ({
    id: d.id,
    name: d.name,
    userDataDir: d.userDataDir[key],
    // Ignored on Windows, where hosts are registered in the registry instead.
    nativeHostsDir: path.join(d.userDataDir[key], 'NativeMessagingHosts'),
    registryKey: d.registryKey,
    executables: d.executables[key],
  }));
}

/** Browsers that have a user data dir on this machine. */
export function availableBrowsers() {
  return browsersForPlatform().filter((b) => fs.existsSync(path.join(b.userDataDir, 'Local State')));
}

export function findBrowser(id) {
  return browsersForPlatform().find((b) => b.id === id) ?? null;
}
