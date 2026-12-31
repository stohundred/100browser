# Visible wallpaper animation correction, exact 100 Browser 1.3 baseline

Issue reproduced in real frames, not merely animation state: old 12–37s ease-in-out animations of several styles changed almost no visible pixels over the first two seconds. New motion uses shorter, phase-offset, smooth alternating transforms/opacity with more travel. Only nine styles changed; Grid, Particles and Solid remain verbatim. Winter mist moves visibly in front of actual mountain faces (no automatic snowfall); Starfield's nebula follows the far stars with nearer stars moving independently; Dawn's glow follows the sun; the Dots pattern actually moves with its light. At most 3 SVG layers and 2 animated layers. No canvas/RAF, new GPU pass, or offscreen looping.

## Real software Electron 45.8.3 test
Exact packaged 1.3 baseline and isolated candidate from exact source; headless Cage/Pixman + software Chromium, Mono, same viewport; no actual user profile or active GPU/desktop touched. Three screenshots per style record initial / ~1s / ~2s states. All 12 New Tab styles and 11 actual hovered/settings preview styles tested. The three final art refinements (Starfield/Dawn/Dots) rerun on exact final CSS/JS; other nine styles are byte-identical to the first improved candidate capture. See motion-metrics.log.

Percent of actual New Tab guest pixels with max RGB channel change >3 during about 2s, excluding independent animated logo and customize control:

| Style | 1.3 | Fixed |
|---|---:|---:|
|Aurora|11.13%|64.81%|
|Gradient|0.00%|78.85%|
|Waves|4.33%|25.17%|
|Winter|0.00%|21.10%|
|Starfield|0.28%|31.04%|
|Liquid|2.55%|69.78%|
|Dawn|0.07%|12.37%|
|Dots|0.00%|47.98%|
|Ribbons|1.85%|29.99%|

Settings hover comparisons also passed in real pixels; per-card areas changed by 12.37–80.37% across those nine styles. Grid and Particles metrics remained effectively identical. Solid exact zero. Explicit animation OFF had 743,754 tested pixels with zero difference. OS prefers-reduced-motion was actually emulated via guest CDP; CSS animation objects disappeared, then returned on clearing OS setting. App's reduced-motion and background-off tested. Existing full background-scene regression passed all 12 previews, hide/resume, 0.8/1.25 scale, and both 12-style site pixel checks (24 real external website screenshots: no pixel differences at 1.0 or 1.25). No measured RTX FPS claim.

Reproduction (fresh disposable profile):

    node tests/background-motion-frames.mjs /packaged/electron /packaged/resources/app /fresh/root/before
    node tests/background-motion-frames.mjs /fixed/electron /fixed/resources/app /fresh/root/after
    ln -s after /fresh/root/after-final
    python tests/background-motion-pixels.py /fresh/root

Port 19444 for isolated local CDP. MOTION_STYLES=starfield,dawn,dots allows a targeted capture. motion-sampled-proof.gif is a contact sheet of three real sampled screenshots, not a continuous screen recording or generated animation.
