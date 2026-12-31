# 100browser 1.5.0 — Chrome Classic

- Added a fifth, independent appearance style inspired by the familiar Chromium interface. Native-like tab geometry, a 40 px tab strip, 47 px toolbar and 34 px address bar were measured against Chromium 159.
- Choose system, light, dark or custom theme palettes. Existing layouts, themes and settings remain intact.
- The classic menu provides real Home, History, Downloads, Bookmarks, Find and Settings actions. Ad blocking, per-site appearance and profile features remain available.
- Optional classic new-tab page has a 100browser wordmark, search field and round shortcuts. Switching off the classic page restores the saved background, animation, decorative settings, layout and shortcuts without overwriting them.

## Verification

- 22 unit tests passed.
- Packaged Electron 45.8.3 smoke tests passed, including all palettes, all five layouts, UI scaling at 80/100/125%, keyboard/menu actions, find, tab pinning, site zoom, shortcuts and settings persistence across restart.
- Pixel comparisons confirmed matching website interiors across Classic light, Classic dark and Glass, at two UI scales. All 12 backgrounds also passed the existing site-isolation checks.
- Tests used an isolated Linux Wayland Cage/pixman software-rendered profile; hardware FPS and other OS/DPI combinations were not measured.

100browser retains its own name, artwork and features. Chrome Classic does not impersonate Google Chrome, and unsupported Google services are not simulated.
