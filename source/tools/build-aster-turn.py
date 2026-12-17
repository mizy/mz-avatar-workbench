"""Convert Aster's three separately generated head views into a registered yaw atlas.
3 face-width stages: 0/45/90 degrees. Fixed collar and stage jacket from front.
Art is sampled, not drawn. Coordinates below register homologous facial/hair
features manually on the generated sheet; a mesh maps these into in-between views.
"""
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import binary_erosion, gaussian_filter, map_coordinates
from scipy.interpolate import RBFInterpolator

D=Path(__file__).resolve().parents[1]/'puppet-art/aster'
raw=np.asarray(Image.open(D/'views-original.png').convert('RGB'),dtype=np.float32)/255
assert raw.shape==(1024,1536,3),raw.shape
W,H=300,360; K=.435
O=[(0,502,265),(520,1018,260),(1038,1536,263)]
Y,X=np.mgrid[:H,:W].astype(np.float32)
def smooth(x,a,b):
 t=np.clip((x-a)/(b-a),0,1)
 return t*t*(3-2*t)
def tex(i):
 x0,x1,pivot=O[i]
 a=raw[:,x0:x1].copy()
 r,g,b=np.moveaxis(a,-1,0)
 alpha=1-smooth(g-np.maximum(r,b),.08,.65)*smooth(g,.33,.70)
 fg=alpha>.6
 edge=(fg&~binary_erosion(fg,iterations=3))|((alpha>.02)&(alpha<.99))
 a[:,:,1]=np.where(edge,np.minimum(g,np.maximum(r,b)+.04),g)
 alpha[alpha<.035]=0
 rgba=np.dstack([a*alpha[...,None],alpha])
 coords=[(Y-20)/K+99,(X-150)/K+pivot]
 q=np.stack([map_coordinates(rgba[:,:,c],coords,order=1,mode='constant',cval=0,prefilter=False) for c in range(4)],axis=-1)
 # Feather bottom and lateral crop to sit cleanly on the stage.
 q*=(1-smooth(Y,348,359))[...,None]
 return q
# source cell coordinates, left->right yaw: hair outline, ear, brows/eyes,
# bridge, nose tip, lip corners, chin, jaw and neck. The far eye moves into
# the bridge/profile contour, rather than leaving a duplicate visible eye.
points=[
 [(246,107),(272,109),(252,123)],
 [(120,174),(118,169),(101,163)],
 [(381,175),(391,168),(373,162)],
 [(73,263),(64,262),(55,264)],
 [(431,265),(430,265),(413,264)],
 [(55,404),(46,406),(14,400)],
 [(455,388),(455,385),(436,382)],
 [(34,558),(29,560),(8,561)],
 [(469,554),(458,558),(402,557)],
 [(118,264),(185,269),(284,274)],
 [(396,271),(424,272),(410,278)],
 [(142,315),(224,312),(316,315)],
 [(293,314),(347,312),(391,315)],
 [(148,345),(218,343),(312,348)],
 [(201,358),(274,359),(360,356)],
 [(236,347),(307,348),(382,352)],
 [(292,349),(352,345),(403,348)],
 [(325,359),(379,358),(409,356)],
 [(367,346),(408,344),(424,346)],
 [(123,381),(152,381),(220,387)],
 [(169,399),(235,395),(332,397)],
 [(266,390),(344,391),(401,386)],
 [(264,406),(365,410),(429,408)],
 [(264,429),(354,428),(415,429)],
 [(238,451),(306,452),(376,449)],
 [(265,455),(329,455),(401,454)],
 [(292,451),(353,450),(413,447)],
 [(266,475),(336,472),(395,472)],
 [(264,513),(329,514),(373,511)],
 [(181,458),(237,453),(287,450)],
 [(355,451),(381,453),(406,466)],
 [(208,523),(210,526),(211,542)],
 [(323,525),(318,535),(299,541)],
 [(263,565),(260,563),(264,565)],
 [(117,596),(111,596),(99,595)],
 [(386,593),(391,598),(390,599)],
 [(265,629),(260,629),(263,629)],
]
A=[]
for idx,(_,_,cx) in enumerate(O):
 q=np.array([x[idx] for x in points],float)
 q=(q-[cx,99])*K+[150,20]
 q=np.vstack([q,[[0,0],[150,0],[299,0],[0,100],[299,100],[0,240],[299,240],[0,359],[150,359],[299,359],[150,300]]])
 A.append(q)
textures=[tex(i) for i in range(3)]
rows=np.stack([X.ravel(),Y.ravel()],axis=1)
def sample(src,xy):
 return np.stack([map_coordinates(src[:,:,k],[xy[:,1],xy[:,0]],order=1,mode='nearest',prefilter=False) for k in range(4)],axis=1).reshape(H,W,4)
def between(k,t):
 if t<1e-8:return textures[k].copy()
 if t>1-1e-8:return textures[k+1].copy()
 a,b=A[k],A[k+1]; dst=a*(1-t)+b*t
 # Regularized thin plate spline avoids triangular tears at the nose,
 # where the far eye and multiple edge landmarks converge in profile.
 def warp(q):return rows+RBFInterpolator(dst,q-dst,smoothing=22,kernel='thin_plate_spline')(rows)
 u,v=sample(textures[k],warp(a)),sample(textures[k+1],warp(b))
 # Blend registered features, but let the newer view take over the occluding
 # silhouette earlier in the 45→90 interval.
 # Warp continuously, but limit source cross-fade to the narrow overlap
 # window; a wide dissolve visibly doubles eyelashes, lips and hair strands.
 w=smooth(t,.38,.49) if k==0 else smooth(t,.26,.37)
 z=u*(1-w)+v*w
 # Keep fine ink from fading into a cross-dissolve where two registered
 # surfaces are both present. Only opacity is adjusted at silhouette edges.
 opaque=(u[:,:,3]>.93)&(v[:,:,3]>.93)
 if np.any(opaque):
  iu=u[:,:,:3]-gaussian_filter(u[:,:,:3],(1.15,1.15,0))
  iv=v[:,:,:3]-gaussian_filter(v[:,:,:3],(1.15,1.15,0))
  fixed=gaussian_filter(opaque.astype(float),1)[:,:,None]*4*w*(1-w)
  z[:,:,:3]=np.clip(z[:,:,:3]+.62*(iu*(1-w)+iv*w)*fixed,0,1)
 old=z[:,:,3].copy();new=smooth(old,.07,.73)
 z*=np.divide(new,old,out=np.zeros_like(old),where=old>.0001)[...,None]
 return z
def rgba(a):
 alpha=a[:,:,3:4]
 colors=np.divide(a[:,:,:3],alpha,out=np.zeros_like(a[:,:,:3]),where=alpha>.001)
 return Image.fromarray(np.round(np.dstack([colors,alpha]).clip(0,1)*255).astype(np.uint8),'RGBA')
# Overlay only rotating illustration above the clasp; feather the overlap on
# matching collar/hair pixels. Torso and clasp below the transition never rotate.
# Keep all moving side hair; freeze only the symmetric center jacket and pin.
# Feather across both axes so the back-of-head contour never meets a flat cut.
collar=smooth(Y,216,250)*(1-smooth(np.abs(X-150),20,47))
head_weight=1-collar
body=textures[0].copy()
# Preserve the original alpha on recomposition at front in the blend strip:
# body alpha b satisfies output = a_head + b(1-a_head).
base_alpha=body[:,:,3].copy()
target=base_alpha*(1-head_weight)
a_head=base_alpha*head_weight
body_cov=np.divide(target,1-a_head,out=np.zeros_like(target),where=(1-a_head)>.0001)
body*=np.divide(body_cov,base_alpha,out=np.zeros_like(target),where=base_alpha>.0001)[...,None]
rgba(body).save(D/'body.webp',lossless=True,method=6)
atlas=Image.new('RGBA',(W*8,H*5))
for idx in range(33):
 k=min(1,idx//16);t=(idx-16*k)/16
 frame=rgba(between(k,t)*head_weight[...,None])
 atlas.paste(frame,((idx%8)*W,(idx//8)*H))
 if idx in (0,8,16,24,32):
  thumb=Image.alpha_composite(rgba(body),frame);thumb.save('/tmp/aster-angle-%02d.png'%idx)
atlas.save(D/'turn-atlas.webp',lossless=True,method=6)
print('33 yaw frames in two registered transitions; head and fixed body.')
