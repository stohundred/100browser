"""Pixel evidence from real Electron frames 1.3 vs visible-motion candidate."""
from pathlib import Path
from PIL import Image, ImageDraw
import json, numpy as np, sys
root=Path(sys.argv[1]); ids=['aurora','mesh','grid','particles','waves','solid','winter','starfield','liquid','dawn','dots','ribbons']
changed={'aurora','mesh','waves','winter','starfield','liquid','dawn','dots','ribbons'}
final_three={'starfield','dawn','dots'}
checks={run:json.loads((root/run/'checks.json').read_text()) for run in ['before','after','after-final']}
def crop(run,prefix,id,label):
    tag=f'{prefix}-{id}'; m=checks[run][tag][label];v=m['view'];r=m['scene']['rect'];dpr=v['dpr']
    a=np.array(Image.open(root/run/f'{tag}-{label}.png').convert('RGB')).astype('int16')
    x=round((v['x']+r['x'])*dpr);y=round((v['y']+r['y'])*dpr)
    w=round(r['width']*dpr);h=round(r['height']*dpr)
    return a[y+2:y+h-2,x+2:x+w-2]
def metrics(run,prefix,id):
    a=crop(run,prefix,id,'a');z=crop(run,prefix,id,'c')
    h,w=min(a.shape[0],z.shape[0]),min(a.shape[1],z.shape[1]);a=a[:h,:w];z=z[:h,:w]
    delta=np.abs(a-z)
    if prefix in ['newtab','static']:
        # Exclude the independent animated wordmark and bottom-right customize
        # control. Other (static) controls do not create motion by themselves.
        mask=np.ones((h,w),bool);mask[int(.22*h):int(.41*h),int(.35*w):int(.66*w)]=False;mask[-55:,-190:]=False
        delta=delta[mask]
    else:delta=delta.reshape(-1,3)
    return {'mean':round(float(delta.mean()),3),'gt3_pct':round(float((delta.max(1)>3).mean()*100),3),'gt8_pct':round(float((delta.max(1)>8).mean()*100),3),'pixels':int(delta.shape[0])}
results={}
for prefix in ['newtab','preview']:
    print(prefix.upper())
    for id in ids:
        if prefix=='preview' and id=='solid':continue
        run='after-final' if id in final_three else 'after'
        old=metrics('before',prefix,id);new=metrics(run,prefix,id)
        results[f'{prefix}-{id}']={'baseline':old,'candidate':new}
        print(f'{id:10} mean {old["mean"]:6.3f} → {new["mean"]:6.3f}; >3 RGB {old["gt3_pct"]:6.2f}% → {new["gt3_pct"]:6.2f}%; >8 {old["gt8_pct"]:6.2f}% → {new["gt8_pct"]:6.2f}%')
        if id in changed:
            assert new['mean']>old['mean']*2,(prefix,id,old,new)
            assert new['gt3_pct']>max(old['gt3_pct'],.5),(prefix,id,old,new)
        if id=='solid':assert new['mean']==0
# Static screenshot check excludes old animated logo.
st=metrics('after-final','static','waves')
print('STATIC',st)
assert st['gt3_pct']<.01
(root/'motion-metrics.json').write_text(json.dumps(results,indent=2))
print('BACKGROUND_MOTION_PIXELS_PASS')
