# Chrome Profile Switcher

Switch between Chrome profiles from the keyboard: a quick-switcher popup plus shortcuts to jump to the next, previous or last used profile. If the target profile already has a window open, that window is focused instead of opening a new one.

Works on macOS, Windows and Linux (Google Chrome and Chromium).

## How it works

Extensions can't see or control other profiles, so a small Node.js helper (a [native messaging host](https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging)) does the cross-profile work:

```
Profile A: shortcut → extension A ──▶ helper A ─┐
                                                │ local socket / named pipe
Profile B: extension B ◀── helper B ◀───────────┘
           └─ focuses its last used window
```

- Chrome starts one helper per profile where the extension runs; helpers find each other through per-profile sockets.
- If the target profile has no live helper (no windows open, or the extension isn't installed there), the helper launches Chrome with `--profile-directory=…`, which opens a new window in that profile.
- Profiles are listed from Chrome's `Local State` file. Each extension identifies its own profile by a random token it stores in `chrome.storage.local`; if detection fails, the popup asks once.

## Install

Requires Node.js 18+ to build (Node 24 recommended).

1. Build and register the helper:

   ```sh
   npm install
   npm run install-host
   ```

   This builds a standalone executable and installs it outside the project, so it keeps working after Node upgrades:
   - macOS: `~/Library/Application Support/chrome-profile-switcher/bin/`
   - Windows: `%APPDATA%\chrome-profile-switcher\bin\`
   - Linux: `~/.config/chrome-profile-switcher/bin/`

   **macOS 27+:** macOS blocks other apps from reading Chrome's data, so the helper needs **Full Disk Access**: System Settings → Privacy & Security → Full Disk Access → **+** → ⌘⇧G → `~/Library/Application Support/chrome-profile-switcher/bin/profile-switcher-host`. The grant is tied to the build, so repeat it after each `npm run install-host`.

2. In **every profile** you want to switch from or to: open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and select the `extension/` folder. The manifest pins the extension ID, so it is the same in every profile. Keep the project folder in place: Chrome loads the extension from it.

3. Optionally change shortcuts at `chrome://extensions/shortcuts`.

After changing helper code, run `npm run install-host` again and click **Reload** on the extension. To remove everything: `npm run uninstall-host`.

## Commands

| Command | Default (Mac / Win, Linux) | Behaviour |
|---|---|---|
| Open the profile switcher | `⌥A` / `Alt+A` | Popup: `1`–`9` to jump, ↑/↓ + Enter, type to filter. Preselects the last used profile. |
| Switch to the last used profile | `⌥S` / `Alt+S` | Toggles between the two most recent profiles. |
| Switch to the next / previous open profile | unset | Cycles through profiles that have windows open. |

Defaults are chosen to be reachable with one hand. Chrome skips a default that another extension already uses; check `chrome://extensions/shortcuts`.

If there's nothing to jump to, the last three commands open the popup instead.

## Unloading tabs of inactive profiles

A profile becomes inactive when you switch to another Chrome profile (switching to another app doesn't count). After it has been inactive for 15 minutes, its tabs are unloaded: they stay in the tab strip and reload when opened, but stop using memory.

Never unloaded: the active tab of each window, pinned tabs, tabs playing audio, and non-web pages.

Settings (popup → **Settings**, shared by all profiles): the delay, and sites that should never be unloaded (e.g. `slack.com`, which also covers its subdomains).

## Development

```sh
npm test                                      # unit + two-profile end-to-end test
npm run install-host:dev                      # run the helper from source instead of a binary
HOST_BIN=dist/profile-switcher-host npm test  # e2e test against a built binary
```

Helper logs and state live in `~/Library/Application Support/chrome-profile-switcher/` (macOS), `%APPDATA%\chrome-profile-switcher\` (Windows) or `~/.config/chrome-profile-switcher/` (Linux).
