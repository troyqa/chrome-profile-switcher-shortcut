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

Requires Node.js 18+.

1. Register the helper with Chrome:

   ```sh
   npm run install-host            # or: node scripts/install.js --browser chrome
   ```

2. In **every profile** you want to switch from or to: open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and select the `extension/` folder. The manifest pins the extension ID, so it is the same in every profile.

3. Optionally change shortcuts at `chrome://extensions/shortcuts`.

Re-run step 1 after moving the project folder or switching Node versions. To remove: `npm run uninstall-host`.

## Commands

| Command | Default (Mac / Win, Linux) | Behaviour |
|---|---|---|
| Open the profile switcher | `⌥A` / `Alt+A` | Popup: `1`–`9` to jump, ↑/↓ + Enter, type to filter. Preselects the last used profile. |
| Switch to the last used profile | `⌥S` / `Alt+S` | Toggles between the two most recent profiles. |
| Switch to the next / previous open profile | unset | Cycles through profiles that have windows open. |

Defaults are chosen to be reachable with one hand. Chrome skips a default that another extension already uses; check `chrome://extensions/shortcuts`.

If there's nothing to jump to, the last three commands open the popup instead.

## Development

```sh
npm test
```

Helper logs and state live in `~/Library/Application Support/chrome-profile-switcher/` (macOS), `%APPDATA%\chrome-profile-switcher\` (Windows) or `~/.config/chrome-profile-switcher/` (Linux).
