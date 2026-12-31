"""Verify unchanged opaque guest rendering at equal page zoom after UI/style toggles."""
import json
import sys
from pathlib import Path
import numpy as np
from PIL import Image

root = Path(sys.argv[1])
checks = json.loads((root / "isolation.json").read_text())
for scale in (1, 1.25):
    frames = {}
    for info in (x for x in checks if x["scale"] == scale):
        rgba = np.asarray(Image.open(root / (info["name"] + ".png")).convert("RGB"))
        x, y, w, h = [round(v * info["dpr"]) for v in info["guest"][:4]]
        # Exclude the glass viewport's curved corner antialias and native scrollbar.
        # Interior (including all visible site content) must be bit-identical.
        frames[info["tag"]] = rgba[y+6:y+h-6, x+2:x+w-18]
    assert set(frames) == {"dark", "light", "glass"}
    h = min(x.shape[0] for x in frames.values())
    w = min(x.shape[1] for x in frames.values())
    expected = frames["dark"][:h, :w]
    assert expected[10, 400].tolist() == [22, 124, 138]
    assert expected[-30, 400].tolist() == [250, 250, 250]
    for tag, frame in frames.items():
        assert np.array_equal(frame[:h, :w], expected), (scale, tag)
    print(f"CLASSIC_GUEST_PIXEL_EXACT {scale:g}: {w}x{h}; dark/light/glass identical RGB")
