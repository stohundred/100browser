# 100 Browser 1.1.0 (Linux)

This upgrade retains the existing Electron application, not an independent Chromium fork.
Electron 45.8.3 embeds Chromium 156.0.8078.159 (official stable release 2026-12-29).

## Start from desktop
The directory produced by `npm run package -- /absolute/new/app-directory` is self-contained.
Launch `/absolute/new/app-directory/100-browser`; no Node.js or npm at runtime.
The app's productName and name are unchanged, retaining its existing Electron userData
location. Close the old app normally before running the update to avoid concurrent
writers. Keep the previous app and source backup; do not copy or replace personal
profile data. Do not downgrade a Chromium profile after accessing it with a newer
engine without a profile backup.

Install its `100browser.desktop` as a user desktop entry, replace Exec with the absolute
launcher path plus %U (quote a path with spaces), copy `100browser.svg` as
`~/.local/share/icons/hicolor/scalable/apps/100browser.svg`. The desktop Name is
`100browser` and the application desktop ID is `100browser.desktop`.

## Privacy and usability
- Ghostery 2.20.7 filter engine plus unmodified EasyList/EasyPrivacy snapshots dated 31 Dec 2026.
- Correct host boundaries, request types, source/third-party conditions, exceptions,
  basic CSS and DOM-derived cosmetics. Click the address-bar shield to pause or
  resume blocking for the current site; the active page reloads. The privacy
  tab manages global enable and site exceptions.
- No remote fonts or startup filter downloads; filters are local. Scriptlets and
  extended CSS selectors are intentionally not executed; server-side ads and
  video ads that cannot be distinguished by the covered rules may still appear.
  Lists require a trusted project update when refreshing the snapshot.
- Isolated profiles; file-origin/main-frame-checked IPC; sandboxed guest; third-party
  page never receives the browser API, even when its path ends in settings.html.
- Host/guest shortcuts: Ctrl+T/W/L/R, Ctrl+Shift+T, Ctrl+Tab and Ctrl+Shift+Tab,
  Ctrl+1–9, Ctrl+D/H/J, Alt+Left/Right, F5 and F11. Middle-click closes a tab.
- Settings: consistent six-section navigation, accessible focus, preserved themes,
  customization and profile controls. All new icon artwork is source SVG.
- Download collision avoidance; profile-specific records; active session tab restored.
- Privacy permission requests are denied by default, with user prompts for common
  top-level website permissions. Popups with HTTP(S) URLs open in new tabs.

## Development, tests
```bash
npm ci
npm start
npm test
npm run package -- /absolute/new/app-directory
node tests/smoke.mjs /absolute/new/app-directory/100-browser /absolute/new/qa-output
```
The smoke fixture uses an isolated temporary profile and a local HTTP server mapped
to qa.test; it never connects to personal sessions. It launches Cage's headless
software compositor without touching the user's desktop. This test requires Cage
and an available local CDP port 19397. Prefer an unused output profile for each run.

**Verified release:** packaged app-candidate5. All four unit suites and nine real
packaged smoke stages passed: trusted startup, settings, actual network + cosmetic
filtering and external same-name origin isolation, per-site pause/resume, popup and
bookmark, unique downloads, history/bookmarks, separate profile state and session
restoration, full exit/relaunch. Tested both npm start (first development launch)
and standalone entry point (final). No real-account login, DRM, streaming,
screen-share, Windows/macOS, GPU, or every site tested. This does not make this
custom browser a peer of mainstream browsers in security coverage.
