# 100 Browser backgrounds and guest isolation

Starting from exact 1.2.0 source. All 12 existing background IDs, saved settings, theme and localization labels are retained. Original vector art created for this change.
- One shared SVG scene renderer for New Tab and Settings thumbnails: identical geometry, theme colors, gradients and layering (16:9 canonical canvas, preserved aspect/center crop). Aurora curtains, soft gradient, genuine perspective grid, constellation particles, curving waves, solid, layered winter, starfield, glossy liquid shapes, dawn, dot field, curved ribbons. Solid deliberately remains static.
- Compositor-friendly transform/opacity animation, at most three layers and at most two animated layers per scene. No animated blur, per-frame canvas, pair loop or recurring JS animation work. Settings renders all previews as static artwork; only the visible hovered or keyboard-focused card animates. Hidden tab/document or motion-disabled state removes background animations instead of retaining offscreen effects. OS prefers-reduced-motion is honored with CSS.
- New Tab artwork is not mounted in normal pages, browser host, Settings or other internal tabs; the Settings art is clipped within each card. Browser viewport is opaque, explicitly isolated above body; chrome grain is positioned relative to chrome, not fixed over the full window. Only active guest is visible, immediately, avoiding transition blending with other tabs. Chrome controls and menus remain independent.
- Optional snowfall/garland are preserved. Hidden snowfall animation also stops entirely.

## Verified exact actual app runtime
Electron 45.8.3 from the known 1.2 packaged runtime, isolated hardlinked executable/runtime resources, copied modified source and read-only dependency link; fresh disposable profile. Headless Cage/Pixman, Chromium software (--disable-gpu), no active browser/profile access. No hardware FPS claim. `BACKGROUND_SCENES_SMOKE_PASS`.
- 12 real New Tab styles played animation (except Solid); CSS animation current time advanced, static toggle retained the same artwork with zero animated layers and zero canvas. The normalized SVG markup in 12 Settings cards matched exact New Tab source.
- Visible hover animates only one preview; moving away removes animation. UI scale .8 and 1.25 retained 12 usable preview cards. Reduced motion and tab hiding remove motion; switching back restores it. All 12 scenes captured at scale 1 (Violet Mint) and 1.25 (Mono); Porcelain light-theme Ribbons verified visually.
- A local real HTTP fixture with three exact flat colors was visited in a separate guest. With all 12 background settings at scale 1 and 1.25, pixel-exact crops in 24 actual screenshots (1276×628 and 1276×606 pixels) had **zero RGB difference across backgrounds**. Each screenshot also retained exact fixture RGB at three reference positions. No artwork DOM on host or external site. Hidden New Tab had zero active scene animations.
- This is not an RTX benchmark. Hardware composition, ultrawide and every external site not tested; known source of background bleed removed structurally and exact flat-page pixel regression tested at two zoom levels.

Run from a separate fresh test profile, using the packaged executable's own app resources:
```
node tests/background-scenes-smoke.mjs /path/to/packaged/electron /path/to/packaged/resources/app /path/to/fresh-output
python tests/background-scenes-pixels.py /path/to/fresh-output
```
The first script launches only an isolated headless app using port 19438 and the local fixture. The second uses Pillow and NumPy on the resulting screenshots.
