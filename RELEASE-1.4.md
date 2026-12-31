# 100 Browser 1.4.0

The standalone Chromium/Electron 45.8.3 runtime stays unchanged. Profile storage remains compatible with 1.3; personal links, downloads, bookmarks, history, themes and shield exceptions are retained. Default new-tab links do not include Claude; no custom links are deleted or altered.

## Daily browsing
- **Find in page (Ctrl+F)**: native Chromium text find, real highlighted matches and current/total count; Enter / Shift+Enter, next/previous controls, Escape. Search state and its selection are cleared on navigation, tab switch and closure; no page script or persistent find history.
- **Page zoom**: Ctrl+plus/equal, Ctrl+minus and Ctrl+0. Page scale increments 50–200% with exact-host, per-profile persistence (including same-host tabs). A badge next to the address offers the same plus/minus/reset controls. Settings -> Search & startup can reset the saved site scales after confirmation. Internal/chrome scale is independent; Ctrl+zoom doesn't change the browser's UI scale on internal pages.
- **Local address suggestions**: matches from this profile's own history and bookmarks with deduplication and ranking; a typed search/direct navigation action appears first. Keyboard arrows, Enter, Escape and mouse selection work. No keystrokes, history records, thumbnails or suggestions sent to external services during typing. Settings -> Search & startup toggles local suggestions; clearing history removes history-based suggestions but keeps bookmarks. All displayed page titles/URLs are text, not markup; only safe HTTP(S) history/bookmark URLs promoted.
- Appearance sidebar uses the genuine Font Awesome 6 Free Solid palette glyph (U+F53F), from the locally available, unmodified OFL font, with its license in assets/fonts. Existing Orbit application icon unchanged.

## Visible background animation

Refined movement in Aurora, Gradient, Waves, Winter, Starfield, Liquid, Dawn, Dots and Ribbons. The actual scene now moves more visibly rather than only subtle gradients; Grid/Particles already moved and remain, Solid stays still. Preview uses same artwork. Disabled animation, native reduced-motion preference and hidden tabs remain static. Wallpaper remains isolated entirely from webpages and chrome. See BACKGROUND-MOTION-QA.md for measured actual rendered-frame comparisons against 1.3.

## QA
- Unit: `npm test`.
- New browsing smoke: `node tests/smoke-1.4.mjs /path/to/100-browser /path/to/fresh-output`.
- Existing 1.1/1.2/1.3 smoke, website colors/legacy dark, YouTube fixture, background scene/isolation and background-motion frame tests use software-only isolated Cage profiles and real packaged Chromium; no personal profile.

### Verified release candidate (31 Dec 2026)

- 22/22 unit tests. Full new browsing smoke on final installed-format executable: native 3-match find, advancing/reversing, no result, guest and chrome Escape, find on internal page, menu exclusivity, tab/navigation cleanup; real guest keyboard plus/equal/minus/reset, controls and zoom independent of UI scale, exact-host and profile/restart; local suggestions keyboard/mouse, no HTTP requests while typing, disable/clear-history preserving bookmarks; actual Font Awesome glyph loaded and aligned across all 4 styles.
- Final packaged regressions: original browser 9 groups, 1.2 tabs 6 groups, 1.3 core 6 groups, website colors 5 groups, legacy website dark 6 groups, YouTube fixture 4 groups. Real filter update verified EasyList/EasyPrivacy 202612311407, cache and shielding.
- Final site-background regression verified all 12 scenes + previews, hidden tabs, scale .8/1.25; 24 actual external page screenshots (12 backgrounds × 1.0/1.25) are RGB-identical.
- Separate real captured-frame comparison on the combined 1.4 pre-menu-lifecycle package: 9/9 changed styles in new-tab AND hover previews exceed 2x prior mean frame difference and >0.5% pixels changed by >3 RGB; static-off frame pair exactly identical (743754 tested pixels). Final candidate differs only in two host-chrome menu lifecycle JS files; all background renderer/style/theme files byte-identical, final full scene/isolation test rerun passed.
- No personal profile, installed application, system or GPU benchmarks changed/tested. Synthetic local websites/HTTPS player fixture and public official list endpoints only. No guarantee every individual website or live server-inserted ad variant can be transformed or blocked.
