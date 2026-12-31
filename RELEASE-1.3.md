# 100 Browser 1.3.0

Based on the tested 1.2.0 desktop app, on the same Electron 45.8.3 / Chromium 156.0.8078.159 runtime. No Chromium fork, account sync, or dependency upgrade needed. Existing browser data stays in the same per-profile store/partition paths.

## Search

Settings → Search & startup has Google (unchanged default), DuckDuckGo, Bing, Brave Search, Startpage, Ecosia and a custom HTTP(S) template. A custom URL must include `%s` in its path/query/fragment, not in its authority; existing legitimate append-query templates migrate by adding `%s`. The URL resolver is shared by the address bar and new tab. Selecting text in a website uses the same configured search provider, not hard-coded Google. Query text is encoded; direct HTTP(S), bare hosts, localhost, IPv4 and bracketed IPv6 retain URL navigation behavior. Unknown schemes are searched as text rather than executed.

## Adblock lists

Settings → Privacy → EasyList + EasyPrivacy → Refresh. Shows both source version timestamps, whether bundled/downloaded, checked time/status; manual refresh does not reset the site's shield preferences. The engine stays active while it checks the official two exact HTTPS endpoints; no redirect, cookies, referrer, credentials, executable list includes or arbitrary CSS/scriptlet execution. UTF-8 and size/type/title/version constraints, compiled filter quantity and simple real blocking/allow checks gate the update. Compilation runs in a worker. Both raw lists (unmodified original source) live in one atomically replaced userData cache; the engine is switched only after the cache commit succeeds. A failed/malformed/downgraded fetch retains the previous pair, corrupt or older cached pair falls back to bundled lists on startup. Existing site exceptions/YouTube augmentation remain separate and active. Basic selectors only; no remote style bodies or scriptlets executed. Original source licensing is documented under `filters/NOTICE.txt`.

Optional daily automatic refresh is **off** by default; active-profile setting only, checked while browser is running and persisted across restarts. Lists themselves are shared across profiles; browsing history, website preferences and shields remain profile-specific. No startup update request unless the active profile opts in. Manual updates can always be retried.

## Downloads

Downloads page (toolbar or Ctrl+J) now supports actual live pause/resume, cancel, transfer progress and measured bytes/sec, active-only filter and filename search. A terminal interrupted download cannot necessarily be resumed; live Chromium resumability determines the button. Confirm cancellation because Chromium can remove its incompletely downloaded file. Clear finished records or remove individual records with confirmation; neither action deletes the completed file. Active/paused transfers are preserved by clear; live controls are gated to owner profile. A transfer can continue if the active profile changes. On a full application quit, old in-flight records are marked interrupted on next launch (no automatic resume is claimed).

## New-tab backgrounds and tab isolation

All 12 backgrounds share one original SVG artwork renderer and the same artwork inside the settings previews. Animation uses small transform/opacity layers, not a full-window canvas or always-running timer. Hover/focus preview motion is limited to the viewed card. Reduced motion, disabled animation and inactive tabs pause the scene. Wallpaper exists only inside the New Tab (and artwork in the settings cards), never on top of chrome or a webpage. The viewport and guest surfaces have separate clipping and opaque backgrounds.

## Website color modes

Settings → Appearance → Website theme supports Original, Dark, Light. Choosing a site icon beside the address bar opens a site-specific menu (inherit, original, dark or light), with independently persisted exact-host overrides. Old forced-dark preferences and exceptions migrate to equivalent modes. Native Chromium prefers-color-scheme and automatic dark rendering are set appropriately per guest; a bounded, first-party isolated renderer transforms computed authored background/text/border/gradient colors only where the site doesn't implement the requested native scheme. The live original mode removes these styles without reloading. Images/video/canvas/SVG and URL-backed pixels are intentionally preserved. Specialized cross-origin opaque iframes, closed shadow roots and author inline !important can limit the transformation; no universal pixel-perfect guarantee.

## Validation

- All automated JavaScript tests run against source with `npm test`.
- Existing `tests/smoke.mjs` and `tests/smoke-tabs.mjs` exercise the packaged Linux executable against local deterministic sites.
- New `tests/smoke-1.3.mjs` uses an isolated Cage/Wayland/software profile, verifies actual HTTPS list pair update, new-tab/address search and custom template validation, a throttled 5 MiB range-capable binary download pause (byte count freeze), exact resumed bytes, cancellation confirmation, record cleanup without deleting file, profile switch during transfer, and restart cache/session persistence.
- Deterministic tests intentionally don't claim every private website, DRM session or server-side video ad is supported.

### Exact packaged candidate QA (31 Dec 2026, headless Linux Wayland)

- 19/19 unit tests passed.
- 1.3 core: all 6 groups passed. Official EasyList and EasyPrivacy versions both 202612311357 fetched during test; cache survives restart and actual network/cosmetic rules and shield exceptions worked after update.
- Original browser regression: all 9 stages passed; 1.2 tabs/style regression: all 6 stages passed.
- Website color modes: all 5 groups passed, plus legacy dark smoke 6 groups (photo/video pixels, iframe, DevTools, SPA, exact site, profile and restart).
- Background scenes: all 12 actual live/static artworks and previews, hovered-preview lifecycle, 0.8/1.25 scale; **24 actual opaque external-site RGB captures identical pixel for pixel** (all 12 styles at 1.0 and 1.25).
- YouTube: all 4 deterministic HTTPS player/SPA/network/cosmetic exception groups passed, ordinary fixture video genuinely played. No guarantee for every live ad variant or the user's signed-in YouTube session.

No real personal browser profile or installed executable was used or changed during QA. Tests use the same packaged Chromium runtime, software headless rendering, not an RTX benchmark.
