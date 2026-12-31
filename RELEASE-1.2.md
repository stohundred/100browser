# 100 Browser 1.2.0 — December 31, 2026

The existing Electron 45.8.3 / Chromium 156.0.8078.159 application, not a native Chromium fork.
The desktop identity remains `100browser.desktop`, Name=`100browser`, with the user's approved original orbit SVG and rendered PNG window icon.

## Browser workspace
- Pinned tabs live at the left, with icon-only treatment and pin/unpin action; their URL, order and mute state persist independently per profile, even with Home startup.
- Right-click a tab for pin/unpin, mute/unmute, reopen and close. The recently closed button displays up to 30 tabs per profile, including across a restart; Ctrl+Shift+T reopens the most recent. Ordinary shutdown doesn't create recent records. Clearing history also clears that profile's recent list.
- Real raster favicons fetched in the tab's own session, anonymously, only from the same origin that declared the icon; inline bounded raster icons also work. SVG/cross-origin icons fall back to a neutral glyph. Audio indicator and real guest mute state.
- Existing tabs/bookmarks/history/downloads/popup handling and all 1.1 safeguards retained.

## Appearance
Choose four independent browser visual presets: Glass, Minimal, Retro, Winter. These change actual tab shape, toolbar dimensions, address bar form, menus, internal page geometry and settings density; color themes are separate.
30 palettes including Custom (six independently editable colors), 12 distinct backgrounds, several new hand-coded vector backgrounds, and optional holiday snow/garland. New Tab can use centered, compact or left layout and pills or tiles for quick links. Customize directly on the New Tab or in Settings. Existing defaults/selected theme/profile are not reset on upgrade.

Unmodified Inter Regular/Medium/SemiBold bundled with SIL OFL 1.1 (Latin and Cyrillic); no remote fonts or changes to websites' text fonts. The application icon is the approved original vector artwork in `assets/100browser.svg`.

Motion controls: reduced motion respects both explicit setting and operating-system preference; disabled background animation leaves static artwork; inactive internal tabs and hidden app suspend motion. Host chrome backdrop is static while site content is displayed. Tabs and popups have brief transitions; geometry changes avoid temporary content clipping.

## Site appearance and filtering
A separate Website dark mode toggle, with exact-host exceptions and a moon button beside the address controls. Uses Chromium's native auto-dark compositor via the guest's local debugger API; no CSS inversion, no extra dependency, no remote script injection. Controls update the current tab live and do not rewrite website content. Exact fixture checks cover light surfaces, existing dark surfaces, iframe, photograph and video colors, SPA, DevTools, profile isolation and restart.

YouTube improvement: local, narrowly scoped HTTPS document-start metadata pruning for ad-only fields in known player response structures, plus specific sponsored-card native CSS, retaining ordinary streaming/media URLs, controls and recommendations. The underlying maintained EasyList/EasyPrivacy network and cosmetic filters still apply. No remote executable scriptlets or arbitrary extension scripts are fetched. Avoid claiming all YouTube ads are blocked: same-stream/server-inserted advertising cannot always be safely separated, and the live anonymous probe validated a playable response, not removal of an offered real ad. The deterministic HTTPS fixture played a real silent local media clip.

## Migration
The store schema adds optional per-tab metadata (pinned/muted/title), recentlyClosed, appearance and website dark settings. Old 1.1 string URL arrays, active indices, existing profiles, data directory, bookmarks, history, downloads, and settings are preserved; old installed internal file paths map only to known current built-in pages. The migration is covered by unit tests. The existing profile is never part of QA.

Do not run old and new instances concurrently. Back up the existing application/profile before upgrade; close the old browser gracefully. Install the verified candidate folder and update the user-level launcher, not the system-wide defaults or keybindings. New and old Chromium engine versions are the same for 1.1→1.2.

## Test entry points
```bash
npm ci
npm test
npm run package -- /absolute/new/app-dir
node tests/smoke.mjs /absolute/new/app-dir/100-browser /absolute/fresh-output
node tests/smoke-tabs.mjs /absolute/new/app-dir/100-browser /absolute/fresh-output-tabs
node tests/website-dark-smoke.mjs /absolute/new/app-dir/100-browser /absolute/fresh-output-dark -
# YouTube HTTPS fixture: create a disposable local TLS cert and SPKI + silent main.webm
# in the output directory per tests/youtube-smoke.mjs, then:
node tests/youtube-smoke.mjs /absolute/new/app-dir/100-browser /absolute/fresh-output-youtube
```

All tests launch a headless isolated Cage software compositor and disposable browser data; tests do not inspect or replace the user's personal browser profile.

Known limitations: not all external favicon formats/CDN icons; screen-sharing, DRM, real authenticated accounts, GPU/performance benchmark, Windows/macOS and every site were not tested. Website dark compositor behavior depends on Chromium's heuristics; per-site disable restores original render. YouTube filtering not guaranteed for all ad delivery. Existing scriptlet/extended-filter generic support intentionally limited.

## Exact integrated candidate status
All 14 unit cases passed. Real headless packaged executable passed the full previous 1.1 smoke suite, new tab/style/profile/restart smoke including Ctrl+Shift+T and native guest mute, all native website dark tests, and all HTTPS YouTube fixture tests. The dark fixture verified the actual address-bar moon button and checks after returning from detached DevTools (headless compositor may suspend an occluded guest). Four measured chrome viewport offsets agree with preset heights: Glass 88 px, Minimal 76 px, Retro 98 px, Winter 106 px. Verified approved icon at 16/32/64 and 256 pixels; actual source SVG matches the approved concept byte-for-byte.
