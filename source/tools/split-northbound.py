"""Crop nine pre-drawn northbound artwork tiles; no assembled image is drawn or cut."""
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import binary_erosion, label
out=Path(__file__).resolve().parents[1]/'puppet-art/northbound'
src=Image.open(out/'sprite-sheet-original.png').convert('RGB')
parts=('head','chest','pelvis','upper-arm','forearm','hand','thigh','shin','boot')
for i,p in enumerate(parts):
    x,y=i%3,i//3
    im=src.crop((src.width*x//3,src.height*y//3,src.width*(x+1)//3,src.height*(y+1)//3))
    a=np.asarray(im,dtype=np.float32);r,g,b=np.moveaxis(a,-1,0)
    matte=1-np.clip((g-np.maximum(r,b)-23)/130,0,1)*np.clip((g-91)/84,0,1)
    fg=matte>.6
    ids,count=label(fg)
    sz=np.bincount(ids.ravel(),minlength=count+1);sz[0]=0
    assert sz.max()>2000 and (sz>1200).sum()==1, (p,sz.max())
    edge=(fg&~binary_erosion(fg,iterations=3))|((matte>.01)&(matte<.99))
    a[:,:,1]=np.where(edge,np.minimum(g,np.maximum(r,b)+12),g)
    matte[matte<.04]=0
    assert not np.any((matte[[0,-1],:]>.5)) and not np.any((matte[:,[0,-1]]>.5)),p
    outim=Image.fromarray(np.dstack([a,matte*255]).clip(0,255).astype(np.uint8))
    outim=outim.crop(outim.getbbox())
    outim.save(out/(p+'.webp'),lossless=True,method=6)
    print(p, outim.size)
