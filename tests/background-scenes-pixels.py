"""Verify the real guest screenshot crop is byte-identical for every wallpaper."""
from pathlib import Path
from PIL import Image
import numpy as np
import json, sys
root=Path(sys.argv[1]); checks=json.loads((root/'checks.json').read_text())
styles=['aurora','mesh','grid','particles','waves','solid','winter','starfield','liquid','dawn','dots','ribbons']
for scale in [1,1.25]:
    label=str(scale).replace('.','')
    baseline=None
    for style in styles:
        meta=checks[f'site-{scale:g}-{style}'];a=np.array(Image.open(root/f'website-{label}-{style}.png').convert('RGB'))
        r=meta['dpr'];x=round(meta['x']*r);y=round(meta['y']*r);w=round(meta['width']*r);h=round(meta['height']*r)
        # Exclude antialiased viewport edge, not a decorative region inside the guest.
        a=a[y+2:y+h-2,x+2:x+w-2]
        if baseline is None:baseline=a.copy()
        assert np.array_equal(a,baseline),(scale,style,'unexpected wallpaper pixels in normal site')
        samples=[a[a.shape[0]//2,a.shape[1]//5].tolist(),a[a.shape[0]//2,a.shape[1]*4//5].tolist(),a[a.shape[0]//2,a.shape[1]//2].tolist()]
        assert samples==[[36,173,108],[203,57,125],[22,123,208]],(scale,style,samples)
    print(f'PIXEL_EXACT {scale:g}: {len(styles)} styles; {baseline.shape[1]}×{baseline.shape[0]} guest RGB identical')
