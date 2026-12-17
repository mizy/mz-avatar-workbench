"""Extract clean transparent pieces from the single generated 1254² original.
Coordinates are registered in source pixels; we keep each layer at full canvas
size so all anchor positions and layer origins survive independently.
"""
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import binary_fill_holes, binary_erosion, label

project=Path(__file__).resolve().parents[1]
src=project/'puppet-art/qingyuan/original.png'
out=project/'puppet-art/qingyuan'
u=np.asarray(Image.open(src).convert('RGB'),dtype=np.float32)
h,w=u.shape[:2]
assert (h,w)==(1254,1254)
y,x=np.indices((h,w))
r,g,b=np.moveaxis(u,-1,0)
dominance=g-np.maximum(r,b)
green=np.clip((dominance-23)/130,0,1)*np.clip((g-91)/84,0,1)
alpha=1-green
# Remove a green chroma fringe only along the keyed contour, not from emerald eyes.
fg=(alpha>.6)
edge=(fg & ~binary_erosion(fg,iterations=3)) | ((alpha>.01)&(alpha<.99))
u[:,:,1]=np.where(edge,np.minimum(g,np.maximum(r,b)+14),g)
alpha[alpha<.035]=0
a=np.concatenate([u,np.round(alpha*255)[...,None]],axis=2).clip(0,255).astype(np.uint8)
roles=np.full((h,w),1)
head_line=563-20*np.clip(1-abs(x-627)/150,0,1)
roles[y<head_line]=0
sleeve_x=np.interp(y,[582,640,790,860,970,1030],[426,432,443,451,459,379])
for offset,xx in [(2,x),(5,w-1-x)]:
 arm=(xx<sleeve_x)&(y>=580)
 # Painted hands lie above the cuffs, with the cuff diagonal tracked in pixels.
 wrist_end=792-.76*(xx-182)
 hand=arm&(xx<245)&(y<wrist_end)
 fore=arm&((.91*(xx-347)+.36*(y-899))<0)&((y>817)|(xx<309))
 roles[arm]=offset
 roles[fore]=offset+1
 roles[hand]=offset+2
names=('head','torso','left-upper','left-fore','left-hand','right-upper','right-fore','right-hand')
check=np.zeros_like(a)
for i,n in enumerate(names):
 pick=(roles==i)&(a[:,:,3]>0)
 assert pick.sum()>1000,n
 part=np.where(pick[...,None],a,0)
 check[pick]=part[pick]
 Image.fromarray(part).save(out/f'{n}.webp',lossless=True,method=6)
assert np.array_equal(check[a[:,:,3]>0],a[a[:,:,3]>0])
Image.fromarray(check).save(out/'rest.webp',lossless=True,method=6)
