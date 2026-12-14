"""Original Studio A full-body model, skeleton, and speech morphs. Run in Blender 4.5."""
import argparse
import bpy
import math
import sys
from pathlib import Path
from mathutils import Vector
from mathutils.bvhtree import BVHTree

p=argparse.ArgumentParser()
p.add_argument("--out", type=Path, required=True)
p.add_argument("--render", action="store_true")
a=p.parse_args(sys.argv[sys.argv.index("--")+1:])
out=a.out.resolve(); out.mkdir(parents=True,exist_ok=True)
bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
TAU=math.tau
parts=[]; rig=None
def material(name,col,rough=.8,metal=0):
 m=bpy.data.materials.new(name);m.diffuse_color=(*col,1);m.use_nodes=True
 b=m.node_tree.nodes.get('Principled BSDF');b.inputs['Base Color'].default_value=(*col,1)
 b.inputs['Roughness'].default_value=rough;b.inputs['Metallic'].default_value=metal
 return m

skin=material('Peach matte skin',(.70,.43,.30),.86)
earshade=material('Ear inner',(.46,.198,.104))
haircap=material('Ink blue · hair base',(.014,.016,.024),.78)
ha=[material('Hair strand %d'%i,(.016+k,.017+k,.030+k),.85) for i,k in enumerate([0,.002,.004,.007,.009])]
navy=material('Workwear navy',(.017,.029,.065)); navyEdge=material('Lapels',(.034,.052,.097))
indigo=material('Stitch',(.034,.050,.096))
cream=material('Cotton ecru',(.82,.72,.52)); teal=material('Subtle teal',(.035,.26,.23))
edge=material('Graphite frame',(.022,.024,.031),.35)
eyes=material('Sclera',(.87,.83,.77),.85)
iris=material('Iris amber',(.105,.040,.014),.38)
pupil=material('Pupil',(.012,.009,.007),.35)
spark=material('Catchlight',(.94,.91,.82),.26)
brow=material('Eyebrow',(.030,.017,.017))
for eye_mat in (iris,pupil,eyes):
  eye_bsdf=eye_mat.node_tree.nodes.get('Principled BSDF')
  eye_bsdf.inputs['Specular IOR Level'].default_value=.055
  eye_bsdf.inputs['Roughness'].default_value=.88
lip=material('Lips',(.48,.212,.137));mouth=material('Mouth interior',(.134,.042,.038))
teeth=material('Teeth',(.93,.82,.65)); button=material('Brushed nickel',(.47,.48,.45),.39,.35)
pin=material('Ivory insignia',(.89,.88,.77),.45)

def mesh(name,verts,faces,mat,bone='head',smooth=True):
 data=bpy.data.meshes.new(name);data.from_pydata(verts,[],faces);data.update()
 o=bpy.data.objects.new(name,data);bpy.context.collection.objects.link(o);o.data.materials.append(mat)
 if smooth:
  for f in data.polygons:f.use_smooth=True
 if bone:parts.append((o,bone))
 return o

def uv(name,pos,r,mat,bone='head'):
 bpy.ops.mesh.primitive_uv_sphere_add(segments=32,ring_count=16,location=pos)
 o=bpy.context.object;o.name=name;o.scale=r
 bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
 for f in o.data.polygons:f.use_smooth=True
 o.data.materials.append(mat)
 if bone:parts.append((o,bone))
 return o

def loft(name,rings,n,mat,bone='head',power=1.,sculpt=None):
 # ring: z, radius-x, radius-front, radius-back, center-y
 vs=[]
 for z,rx,fr,br,cy in rings:
  for i in range(n):
   t=TAU*i/n; sn,cs=math.sin(t),math.cos(t)
   x=rx*sn; y=cy-math.copysign(abs(cs)**power,cs)*(fr if cs>=0 else br)
   if sculpt:y+=sculpt(x,y,z,cs)
   vs.append((x,y,z))
 fs=[]
 for j in range(len(rings)-1):
  for i in range(n):fs.append((j*n+i,(j+1)*n+i,(j+1)*n+(i+1)%n,j*n+(i+1)%n))
 fs.extend([tuple(range(n)),tuple(reversed(range((len(rings)-1)*n,len(rings)*n)))])
 return mesh(name,vs,[f[::-1] for f in fs],mat,bone)

def curve(name,coords,r,mat,bone='head',cyclic=False):
 data=bpy.data.curves.new(name,'CURVE');data.dimensions='3D';data.resolution_u=20
 data.bevel_depth=r;data.bevel_resolution=3;data.use_fill_caps=True
 s=data.splines.new('BEZIER');s.bezier_points.add(len(coords)-1)
 for k,p in enumerate(coords):
  bp=s.bezier_points[k];bp.co=p[:3];bp.handle_left_type='AUTO';bp.handle_right_type='AUTO'
  if len(p)>3:bp.radius=float(p[3])
 s.use_cyclic_u=cyclic
 o=bpy.data.objects.new(name,data);bpy.context.collection.objects.link(o);o.data.materials.append(mat)
 # Mesh conversion keeps glTF deterministic and allows armature deformation.
 bpy.ops.object.select_all(action='DESELECT');o.select_set(True);bpy.context.view_layer.objects.active=o
 bpy.ops.object.convert(target='MESH');o=bpy.context.object
 if bone:parts.append((o,bone))
 return o

def bevel(o,w=.002,segs=2):
 mod=o.modifiers.new('Rounded edge','BEVEL');mod.width=w;mod.segments=segs
 return o

def patch(name,points,mat,bone='chest'):
 o=mesh(name,points,[tuple(range(len(points)))],mat,bone)
 m=o.modifiers.new('Fabric thickness','SOLIDIFY');m.thickness=.002
 bevel(o,.003,3)
 # Apply modifiers before attaching armature.
 bpy.context.view_layer.objects.active=o
 for v in list(o.modifiers):bpy.ops.object.modifier_apply(modifier=v.name)
 return o

def interpolate(rings, subdivisions=4):
 # Catmull-Rom ring interpolation, preserving positive widths.
 out=[]
 for i in range(len(rings)-1):
  p0,p1,p2,p3=[rings[min(len(rings)-1,max(0,j))] for j in (i-1,i,i+1,i+2)]
  for k in range(subdivisions):
   t=k/subdivisions
   row=[(2*y+(-x+z)*t+(2*x-5*y+4*z-w)*t*t+(-x+3*y-3*z+w)*t*t*t)*.5 for x,y,z,w in zip(p0,p1,p2,p3)]
   row[1:4]=[max(.001,v) for v in row[1:4]];out.append(tuple(row))
 return out+[rings[-1]]

def facemod(x,y,z,cs):
 if cs<=0:return 0.
 def bump(a,b,wx,wz):return math.exp(-((abs(x)-a)/wx)**2-((z-b)/wz)**2)*cs**2
 return .004*bump(.041,1.710,.027,.021)-.003*bump(.058,1.665,.024,.032)-.002*bump(.0,1.613,.045,.023)

def morphs(o,functions):
 o.shape_key_add(name='Basis')
 for name,f in functions.items():
  k=o.shape_key_add(name=name)
  for i,v in enumerate(o.data.vertices):k.data[i].co=f(*v.co)

BONES={
'hips':((0,0,.95),(0,0,1.05),None),'spine':((0,0,1.05),(0,0,1.23),'hips'),
'chest':((0,0,1.23),(0,0,1.47),'spine'),'upperChest':((0,0,1.47),(0,0,1.52),'chest'),
'neck':((0,.009,1.52),(0,.006,1.582),'upperChest'),'head':((0,.006,1.582),(0,.005,1.842),'neck'),
'jaw':((0,.023,1.644),(0,-.051,1.585),'head'),
'leftEye':((.039,-.068,1.708),(.039,-.101,1.708),'head'),
'rightEye':((-.039,-.068,1.708),(-.039,-.101,1.708),'head')}
for side,k in (('left',1),('right',-1)):
 BONES.update({
 side+'Shoulder':((k*.03,0,1.467),(k*.225,0,1.442),'upperChest'),
 side+'UpperArm':((k*.225,0,1.442),(k*.44,0,1.442),side+'Shoulder'),
 side+'LowerArm':((k*.44,0,1.442),(k*.668,0,1.442),side+'UpperArm'),
 side+'Hand':((k*.668,0,1.442),(k*.765,0,1.442),side+'LowerArm'),
 side+'UpperLeg':((k*.084,0,.955),(k*.087,.009,.54),'hips'),
 side+'LowerLeg':((k*.087,.009,.54),(k*.093,0,.12),side+'UpperLeg'),
 side+'Foot':((k*.093,0,.12),(k*.093,-.15,.045),side+'LowerLeg')})

def make_rig():
 arm=bpy.data.armatures.new('Studio A rig')
 o=bpy.data.objects.new('Studio A Armature',arm);bpy.context.collection.objects.link(o)
 bpy.context.view_layer.objects.active=o;o.select_set(True);bpy.ops.object.mode_set(mode='EDIT')
 for n,(h,t,par) in BONES.items():
  b=arm.edit_bones.new(n);b.head=h;b.tail=t
  if par:b.parent=arm.edit_bones[par]
 bpy.ops.object.mode_set(mode='OBJECT')
 return o

head=loft('Face · continuous geometry',interpolate([
 (1.572,.008,.037,.031,.003),(1.579,.030,.055,.044,.004),(1.592,.047,.068,.055,.005),(1.607,.060,.076,.066,.006),
 (1.625,.068,.080,.072,.007),(1.651,.085,.084,.075,.007),(1.677,.087,.085,.084,.004),
 (1.706,.087,.083,.082,.002),(1.730,.084,.088,.086,.002),(1.760,.084,.084,.086,.005),
 (1.795,.077,.074,.075,.009),(1.820,.056,.056,.055,.009),(1.838,.013,.020,.024,.007),
 (1.840,.002,.003,.003,.006)]),96,skin,power=.65,sculpt=facemod)
morphs(head,{n:(lambda x,y,z,k=k:(x,y,z-k*math.exp(-((z-1.599)/.028)**2-((x)/.068)**2)*max(0,min(1,(-y-.008)/.05)))) for n,k in [('aa',.007),('ih',.002),('ou',.004),('ee',.002),('oh',.005)]})
neck=loft('Neck · skinning gradient',interpolate([
 (1.416,.066,.057,.051,.015),(1.454,.059,.051,.046,.012),(1.497,.051,.046,.042,.014),
 (1.535,.044,.047,.043,.015),(1.568,.042,.051,.047,.010),(1.615,.050,.047,.048,.013)]),48,skin,'neck',.9)
for k,label in ((-1,'R'),(1,'L')):
 e=uv('Ear '+label,(k*.083,.001,1.665),(.016,.018,.031),skin)
 e.rotation_euler[1]=k*-.21
 uv('Ear inner '+label,(k*.093,-.018,1.671),(.0095,.005,.019),earshade)
 curve('Ear rim '+label,[(k*.083,-.017,1.644),(k*.098,-.021,1.659),(k*.099,-.020,1.681),(k*.088,-.019,1.691)],.0028,skin)

# Nose is an explicit 3D bridge and tip rather than a painted line; merge at the base.
nose=loft('Nose · bridge and tip',interpolate([
 (1.648,.006,.012,.008,-.075),(1.655,.018,.017,.012,-.075),(1.662,.015,.032,.014,-.071),
 (1.671,.012,.033,.016,-.068),(1.684,.009,.026,.016,-.064),(1.703,.008,.017,.013,-.067),
 (1.721,.008,.009,.009,-.071),(1.733,.004,.005,.006,-.073)]),40,skin,'head',.8)

# Conform the soft eye geometry to the face to avoid floating, bulging lenses.
face_bvh=BVHTree.FromPolygons([v.co for v in head.data.vertices],[list(f.vertices) for f in head.data.polygons])
def face_y(x,z):
 hit,*_=face_bvh.ray_cast(Vector((x,-.3,z)),Vector((0,1,0)),.45)
 return hit.y if hit is not None else -.073
for k,label,eye_bone in ((-1,'R','rightEye'),(1,'L','leftEye')):
 cx=k*.044;cz=1.694
 blink='blink'+('Left' if k==1 else 'Right')
 def dish(name,cx,cz,rx,rz,lift,material,bone='head',tilt=0,blink_shift=0):
  # Evaluate the neutral eye at its final height so its border follows the cheeks exactly.
  dz=.031/1.30
  verts=[(cx,face_y(cx,cz-dz)-lift,cz)];faces=[]
  arcs=48;ns=6
  for j in range(1,ns+1):
   rr=j/ns
   for i in range(arcs):
    t=TAU*i/arcs;dx=rx*rr*math.cos(t);x=cx+dx
    z=cz+rz*rr*math.sin(t)+tilt*dx
    verts.append((x,face_y(x,z-dz)-lift,z))
  faces.extend((0,i+1,(i+1)%arcs+1) for i in range(arcs))
  for j in range(ns-1):
   v=1+j*arcs;u=v+arcs
   faces.extend((v+i,u+i,u+(i+1)%arcs,v+(i+1)%arcs) for i in range(arcs))
  o=mesh(name,verts,faces,material,bone)
  def close(x,y,z,center=1.694,sign=k,aim=k*.044):
   z1=center-.002+sign*.065*(x-aim)+(z-center)*.025
   return (x,face_y(x,z1-dz)-(lift-blink_shift),z1)
  morphs(o,{blink:close})
  return o
 dish('Eye white '+label,cx,cz,.034,.0238,.0025,eyes,tilt=k*.065,blink_shift=.004)
 dish('Iris '+label,cx,cz+.0008,.0225,.0220,.0042,iris,eye_bone,blink_shift=.0045)
 dish('Pupil '+label,cx,cz+.0010,.0127,.0153,.0055,pupil,eye_bone,blink_shift=.006)
 dish('Eye glint '+label,cx-.007,cz+.008,.0044,.0040,.0065,spark,eye_bone,blink_shift=.007)
 dish('Eye glint small '+label,cx+.007,cz-.009,.0018,.0018,.0065,spark,eye_bone,blink_shift=.007)
 for hi,name in ((True,'upper'),(False,'lower')):
  pts=[]
  for i in range(13):
   u=-1+2*i/12;x=cx+.034*u
   z=cz+k*.065*(x-cx)+math.sqrt(max(0,1-u*u))*(.0238 if hi else -.0238)
   pts.append((x,face_y(x,z-.031/1.30)-.0030,z,.25 if i in (0,12) else (.75 if i in (1,11) else 1.)))
  lid=curve('Lid '+name+' '+label,pts,.00185 if hi else .0009,brow if hi else earshade)
  def shut(x,y,z,k=k,cx=cx,cz=cz):
   z1=cz-.002+k*.065*(x-cx)+(z-cz)*.049
   return (x,face_y(x,z1-.031/1.30)-.0037,z1)
  morphs(lid,{blink:shut})
 curve('Brow '+label,[(cx-k*.022,-.087,1.744,.85),(cx-k*.011,-.092,1.752,1.2),(cx+k*.002,-.093,1.755,1.3),(cx+k*.016,-.086,1.753,.9),(cx+k*.028,-.074,1.743,.25)],.0037,brow)
# Lip contour has real opening geometry via morph-weighted inner volume.
mouth_z=1.620
def mouth_disk(name,mat,scale=1.):
 verts=[(0,-.077,mouth_z)]
 for i in range(64):
  t=TAU*i/64;x=.0188*scale*math.cos(t)
  verts.append((x,-.077+.10*abs(x),mouth_z+math.sin(t)*.0014*scale+.006*(abs(x)/.0188)**2))
 return mesh(name,verts,[(0,i+1,(i+1)%64+1) for i in range(64)],mat)
m=mouth_disk('Mouth outline',lip)
n=mouth_disk('Oral opening',mouth,.88);n.location.y-=.00045
for o in (m,n):
 morphs(o,{name:(lambda x,y,z,w=w,h=h,k=k:(x*w,y-k*(1-(min(1,abs(x)/.025))**2),mouth_z+(z-mouth_z)*h-(h-1)*.0006)) for name,w,h,k in [
 ('aa',1.02,6.9,.002),('ih',1.07,2.75,.001),('ou',.54,5.9,.004),('ee',1.17,2.1,.001),('oh',.69,6.8,.003),('happy',1.13,1.55,0)]})
# Contoured rectangular frames with continuous glasses temples.
for k,label in ((-1,'R'),(1,'L')):
 cx=k*.045
 pts=[(cx+dx,-.097+.23*abs(cx+dx),1.694+dz) for dx,dz in
 [(-.039,.015),(-.033,.028),(.020,.029),(.037,.023),(.040,.014),(.036,-.014),(.025,-.028),(-.020,-.029),(-.034,-.018),(-.039,-.004)]]
 curve('Glasses rim '+label,pts,.0027,edge,cyclic=True)
 curve('Glasses arm '+label,[(k*.084,-.077,1.704),(k*.091,-.046,1.708),(k*.097,-.015,1.703),(k*.098,.009,1.691)],.0027,edge)
curve('Glasses bridge',[(-.009,-.101,1.700),(0,-.103,1.704),(.009,-.101,1.700)],.0022,edge)

# Sculpted hair shell with a high, asymmetric hairline and distinct locks.
verts=[];faces=[];N=80;R=24
for j in range(R+1):
 v=j/R
 for i in range(N):
  t=TAU*i/N;front=max(0,math.cos(t)); phi=v*(2.12-.95*front)
  x=.097*math.sin(phi)*math.sin(t)
  y=.014-.104*math.sin(phi)*math.cos(t)
  z=1.765+.088*math.cos(phi)-(.012+.009*math.sin(7*t)**2)*(1-front)*v**2
  verts.append((x,y,z))
for j in range(R):
 for i in range(N): faces.append((j*N+i,(j+1)*N+i,(j+1)*N+(i+1)%N,j*N+(i+1)%N))
faces.append(tuple(reversed(range(R*N,(R+1)*N))))
mesh('Hair cap',verts,faces,haircap)

def lock(name,coords,widths,mat):
 centers=list(map(Vector,coords)); pts=[]
 for j in range(len(centers)-1):
  aa,bb,cc,dd=[centers[max(0,min(len(centers)-1,k))] for k in (j-1,j,j+1,j+2)]
  for i in range(7):
   t=i/7;x=.5*((2*bb)+(-aa+cc)*t+(2*aa-5*bb+4*cc-dd)*t*t+(-aa+3*bb-3*cc+dd)*t*t*t)
   pts.append((x,(1-t)*widths[j]+t*widths[j+1]))
 pts.append((centers[-1],widths[-1]))
 vs=[];fs=[];nk=14
 for i,(x,w) in enumerate(pts):
  t=(pts[min(i+1,len(pts)-1)][0]-pts[max(0,i-1)][0]).normalized()
  normal=Vector((x.x,x.y-.015,(x.z-1.765)*.8)).normalized()
  side=t.cross(normal).normalized()
  if side.length<.1: side=Vector((1,0,0))
  normal=side.cross(t).normalized()
  for j in range(nk):
   u=TAU*j/nk;vs.append(tuple(x+side*(w*math.cos(u))+normal*(w*.43*math.sin(u))))
 for i in range(len(pts)-1):
  for j in range(nk):fs.append((i*nk+j,i*nk+(j+1)%nk,(i+1)*nk+(j+1)%nk,(i+1)*nk+j))
 fs.extend([tuple(reversed(range(nk))),tuple(range((len(pts)-1)*nk,len(pts)*nk))])
 return mesh(name,vs,fs,mat)

# The face-side fringe is deliberately asymmetric, the silhouette independent of the face.
fringe=[
 ([(.034,-.040,1.836),(.011,-.073,1.838),(-.033,-.095,1.805),(-.062,-.097,1.755),(-.066,-.094,1.724)],[.012,.023,.022,.014,.001]),
 ([(.028,-.048,1.836),(.018,-.072,1.829),(-.002,-.100,1.793),(-.025,-.105,1.744),(-.018,-.106,1.722)],[.010,.021,.019,.013,.001]),
 ([(.059,-.023,1.827),(.032,-.067,1.828),(.024,-.093,1.804),(.025,-.095,1.768),(.034,-.093,1.754)],[.009,.018,.015,.011,.001]),
 ([(.040,-.041,1.835),(.074,-.054,1.808),(.090,-.061,1.766),(.078,-.063,1.704)],[.009,.020,.018,.001]),
 ([(-.012,-.062,1.826),(-.052,-.067,1.805),(-.083,-.075,1.761),(-.089,-.054,1.706)],[.009,.019,.017,.001]),
 ([(.032,.023,1.839),(.009,-.025,1.858),(-.033,-.046,1.850),(-.067,-.053,1.827),(-.103,-.036,1.796)],[.009,.018,.018,.017,.001]),
 ([(.035,.028,1.852),(.011,-.010,1.878),(-.023,-.025,1.873),(-.067,-.025,1.844)],[.007,.015,.015,.001]),
]
for i,(ps,ws) in enumerate(fringe):lock(f'Fringe {i+1:02}',ps,ws,ha[i%len(ha)])
for i in range(14):
 t=math.radians(51+i*20)
 # The side/back taper exposes ears rather than covering them with a flat cap.
 rad=lambda q,z:(q*math.sin(t),.014-q*math.cos(t),z)
 ps=[rad(.039,1.835+(i%3)*.004),rad(.078,1.817),rad(.099,1.775),(rad(.100,1.735+(i%3)*.008)[0],rad(.100,1.735+(i%3)*.008)[1]+.016,1.735+(i%3)*.008),rad(.096-.003*(i%2),1.693+(.024 if i in (0,1,11,12,13) else (i%4)*.009)-(.020 if i in (5,7,8) else 0))]
 lock(f'Hair side {i+1:02}',ps,[.009,.020,.020,.013,.0012],ha[(i+1)%len(ha)])

# Original portrait geometry and jacket, retained for this full-body variant.
body=loft('Workwear torso',interpolate([
 (1.225,.151,.077,.064,.017),(1.239,.163,.083,.070,.016),(1.255,.176,.088,.076,.016),(1.310,.197,.093,.086,.018),
 (1.377,.216,.081,.086,.019),(1.424,.221,.070,.078,.018),(1.464,.196,.061,.070,.017),
 (1.484,.126,.054,.063,.016),(1.497,.067,.053,.057,.016)]),72,navy,'chest',.68)
tree=BVHTree.FromPolygons([v.co for v in body.data.vertices],[list(f.vertices) for f in body.data.polygons])
def sewn(x,y,z,space=.003):
 hit,_,_,_=tree.ray_cast(Vector((x,-.30,z)),Vector((0,1,0)),.5)
 return (x,hit.y-space,z) if hit is not None else (x,y,z)
shirt=[];COLS=28;ROWS=42
for j in range(ROWS+1):
 t=j/ROWS
 for i in range(COLS+1):
  u=i/COLS*2-1
  x=u*(.047+.017*t)
  z=1.228+t*(.263-.014*(1-u*u)*t**4)
  shirt.append(sewn(x,-.068,z,.0018))
skirt=[(j*(COLS+1)+i,j*(COLS+1)+i+1,(j+1)*(COLS+1)+i+1,(j+1)*(COLS+1)+i)
  for j in range(ROWS) for i in range(COLS)]
mesh('Ecru shirt panel',shirt,skirt,cream,'chest')
curve('Collar of undershirt',[sewn(x,-.065,z,.0034) for x,z in [(-.063,1.49),(-.035,1.480),(0,1.477),(.035,1.480),(.063,1.49)]],.0024,cream,'chest')
for k,label in ((-1,'R'),(1,'L')):
 patch('Open collar '+label,[sewn(k*x,y,z,.0045) for x,y,z in [(.042,-.036,1.505),(.069,-.053,1.491),(.100,-.063,1.465),(.117,-.059,1.420),(.077,-.083,1.415),(.057,-.087,1.438),(.054,-.067,1.472)]],navyEdge)
 curve('Workwear placket '+label,[sewn(k*x,-.086,z,.004) for x,z in [(.074,1.420),(.061,1.373),(.055,1.314),(.050,1.230)]],.0018,indigo,'chest')
 curve('Shoulder stitch '+label,[sewn(k*x,-.033,z,.0012) for x,z in [(.106,1.474),(.160,1.453),(.207,1.423)]],.001,indigo,'chest')
patch('Teal inner tab',[sewn(x,-.087,z,.006) for x,z in [(-.075,1.450),(-.065,1.458),(-.062,1.425),(-.069,1.415)]],teal)
for z in (1.38,1.32,1.26):uv('Matte snap',sewn(-.069,-.089,z,.0045),(.006,.0025,.006),button,'chest')
for ps in [[(.098,1.364),(.126,1.364),(.151,1.364)],[(.099,1.362),(.102,1.315),(.105,1.309)],[(.152,1.362),(.153,1.317),(.149,1.309)],[(.105,1.309),(.127,1.309),(.149,1.309)]]:
 curve('Pocket seam',[sewn(x,-.07,z,.0015) for x,z in ps],.0012,indigo,'chest')
# Glyph, not lettering; view direction is front down -Y.
px,py,pz=sewn(.124,-.078,1.394,.004)
def mark(ps,r=.00115):return curve('Sprout insignia',[(px+x,py+y,pz+z) for x,y,z in ps],r,pin,'chest')
mark([(-.012,0,.004),(0,-.002,.010),(.012,0,.004),(0,-.004,-.002),(-.012,0,.004)])
mark([(-.012,0,.004),(-.012,0,-.011),(0,-.004,-.017),(.012,0,-.011),(.012,0,.004)])
mark([(0,-.004,-.017),(0,-.004,-.002)])
mark([(0,-.001,.008),(0,-.001,.024),(-.013,-.001,.032),(-.010,-.001,.025),(0,-.001,.023),(.013,-.001,.033),(.009,-.001,.026),(0,-.001,.023)])
for o,b in parts:
 if b in ('head','leftEye','rightEye','jaw'):o.location.z-=.019
for b in ('head','leftEye','rightEye','jaw'):
 h,t,parent=BONES[b]
 BONES[b]=((h[0],h[1],h[2]-.019),(t[0],t[1],t[2]-.019),parent)
h,t,parent=BONES['neck']
BONES['neck']=(h,(t[0],t[1],t[2]-.019),parent)
# A proportion variant of our original hand-built rig, not derived from a generated mesh.
def remap(p,bone):
 x,y,z=p
 if bone in ('head','leftEye','rightEye','jaw'):
  # Full cheeks and a shorter lower face; preserve exact eye/frame registration.
  a=max(0.,min(1.,(z-1.55)/.105))
  width=1.64+.095*math.sin(math.pi*a)
  return Vector((x*width,y*1.31,1.479+(z-1.554)*1.30))
 if bone=='neck':
  return Vector((x*.82,y*.80,1.456+(z-1.416)*.32))
 return Vector((x*.49,y*.66,1.469+(z-1.497)*.64))
for ob,bone in parts:
 M=ob.matrix_basis.copy();inv=M.inverted()
 mapper=lambda co:inv@remap(M@co,bone)
 if ob.data.shape_keys:
  for block in ob.data.shape_keys.key_blocks:
   for q in block.data:q.co=mapper(q.co)
 else:
  for v in ob.data.vertices:v.co=mapper(v.co)
 ob.data.update()
 # Reduce chin-level cheek depth and the oversized bridge without changing mouth keys.
 if ob==nose:
  for v in ob.data.vertices:
   v.co.x*=.63
   v.co.y=-.094+(v.co.y+.094)*.44
 if ob.name.startswith(('Fringe','Hair side','Hair cap')):
  for v in ob.data.vertices:
   v.co.x*=1.12
   top=max(0.,min(1.,(v.co.z-1.73)/.14))
   v.co.x-=.023*top**2
   rear=max(0.,min(1.,(v.co.y+.02)/.12))
   if ob.name.startswith('Hair side'):
    v.co.z-=rear*.026*max(0.,min(1.,(1.83-v.co.z)/.12))
for name,(h,t,par) in list(BONES.items()):
 category=name if name in ('head','leftEye','rightEye','jaw','neck') else 'chest'
 BONES[name]=(remap(h,category),remap(t,category),par)
 if name in ('leftEye','rightEye'):
  m,n,par=BONES[name];delta=Vector((0,0,.031));BONES[name]=(m-delta,n-delta,par)
armweights={}
def limb(name,rings,mat,bone,weights=None,N=32):
 verts=[];faces=[]
 for (c,rx,ry,d) in rings:
  q=d.cross(Vector((0,1,0))).normalized();r=q.cross(d).normalized()
  for i in range(N):verts.append(c+q*rx*math.cos(i*TAU/N)+r*ry*math.sin(i*TAU/N))
 for j in range(len(rings)-1):
  for i in range(N):faces.append((j*N+i,j*N+(i+1)%N,(j+1)*N+(i+1)%N,(j+1)*N+i))
 faces += [tuple(reversed(range(N))),tuple(range((len(rings)-1)*N,len(rings)*N))]
 ob=mesh(name,verts,faces,mat,bone)
 if weights:armweights[ob]=[w for w in weights for i in range(N)]
 return ob
for side,k in [('left',1),('right',-1)]:
 sh=side+'Shoulder';up=side+'UpperArm';lo=side+'LowerArm';wh=side+'Hand'
 A=Vector((k*.093,.013,1.435));B=Vector((k*.121,.004,1.357));C=Vector((k*.130,-.009,1.307))
 d=(C-B).normalized()
 BONES[sh]=((k*.023,.012,1.440),A,'upperChest')
 BONES[up]=(A,B,sh);BONES[lo]=(B,C,up);BONES[wh]=(C,C+d*.047,lo)
 rings=[];ws=[]
 for u,v,t,rx,ry,sw,uw in [(A,B,-.35,.019,.034,.92,.08),(A,B,-.24,.035,.045,.80,.20),(A,B,-.05,.044,.050,.58,.42),(A,B,.21,.046,.050,.25,.75),(A,B,.57,.041,.044,0,1),(A,B,.84,.036,.039,0,.84),(A,B,1,.034,.036,0,.51),(B,C,.24,.032,.034,0,.12),(B,C,.58,.027,.031,0,0),(B,C,.82,.026,.028,0,0),(B,C,1,.023,.024,0,0)]:
  rings.append((u.lerp(v,t),rx*.69,ry*.75,(v-u).normalized()));ws.append({sh:sw,up:uw,lo:1-sw-uw})
 limb('Rounded sleeve '+side,rings,navy,up,ws)
 limb('Turned cuff '+side,[(C+d*t,r*.74,r*.77,d) for t,r in [(-.022,.025),(-.016,.026),(-.003,.026),(.003,.023)]],navyEdge,lo)
 c=C+d*.018
 palm=uv('Hand palm '+side,c,(.019,.013,.023),skin,wh)
 # A rounded grouped hand silhouette with a distinct thumb, no splayed realistic fingers.
 for j,(x,L) in enumerate([(-.016,.012),(-.005,.018),(.006,.019),(.016,.014)]):
  c1=C+d*.031+Vector((k*x*.76,-.002,0))
  o=uv('Rounded digit '+side+str(j),c1,(.0065,.0105,L*.70),skin,wh)
 thumb=uv('Rounded thumb '+side,C+d*.016+Vector((-k*.015,-.003,.001)),(.009,.012,.013),skin,wh)
 thumb.rotation_euler[1]=k*-.39

# Extend the original studio character, rather than adding unweighted legs to a bust.
# The broad jacket hem overlaps the top of the trousers in the rest pose.
trousers=material('Ink twill',(.025,.041,.069),.86)
shoe_mat=material('Slate sneaker upper',(.041,.074,.110),.68)
sole_mat=material('Chalk rubber sole',(.68,.75,.73),.86)
lace_mat=material('Shoe laces',(.42,.65,.61),.78)
BONES['hips']=((0,.013,1.227),(0,.013,1.286),None)
BONES['spine']=((0,.013,1.286),(0,.013,1.355),'hips')
BONES['chest']=((0,.013,1.355),(0,.013,1.445),'spine')
BONES['upperChest']=((0,.013,1.445),(0,.012,1.475),'chest')
loft('Trousers waist',[(1.167,.054,.035,.040,.012),(1.200,.073,.045,.052,.012),
 (1.235,.078,.043,.052,.012),(1.285,.075,.041,.048,.012),(1.306,.073,.039,.044,.012)],48,trousers,'hips')
for side,k in [('left',1),('right',-1)]:
 thigh=side+'UpperLeg';shin=side+'LowerLeg';foot=side+'Foot';toe=side+'Toes'
 hip=Vector((k*.048,.016,1.230)); knee=Vector((k*.063,-.004,1.024)); ankle=Vector((k*.066,.011,.831))
 ball=Vector((k*.067,-.067,.787)); end=Vector((k*.067,-.108,.785))
 BONES[thigh]=(hip,knee,'hips'); BONES[shin]=(knee,ankle,thigh)
 BONES[foot]=(ankle,ball,shin); BONES[toe]=(ball,end,foot)
 rings=[]; weights=[]
 for h,t,f,rx,ry,values in [
  (hip,knee,-.22,.036,.045,{'hips':.83,thigh:.17}),
  (hip,knee,-.02,.043,.047,{'hips':.35,thigh:.65}),
  (hip,knee,.24,.046,.045,{thigh:1.}),(hip,knee,.57,.041,.040,{thigh:1.}),
  (hip,knee,.83,.035,.035,{thigh:.85,shin:.15}),(hip,knee,1,.035,.034,{thigh:.48,shin:.52}),
  (knee,ankle,.16,.033,.034,{thigh:.14,shin:.86}),(knee,ankle,.41,.031,.033,{shin:1.}),
  (knee,ankle,.72,.028,.027,{shin:1.}),(knee,ankle,.97,.026,.025,{shin:.95,foot:.05})]:
  rings.append((h.lerp(t,f),rx,ry,(t-h).normalized()))
  weights.append(values)
 # The binder takes its group names from the first ring.
 weights[0].update({shin:0.,foot:0.})
 limb('Twill trouser '+side,rings,trousers,thigh,weights)
 uv('Sneaker '+side,(k*.066,-.026,.798),(.038,.078,.038),shoe_mat,foot)
 uv('Rubber sole '+side,(k*.066,-.029,.775),(.039,.080,.013),sole_mat,foot)
 for i in range(3):
  y=-.045+i*.012
  curve('Lace '+side+str(i),[(k*.066-.018,y,.824+i*.001),(k*.066,y-.002,.835),(k*.066+.018,y,.824+i*.001)],.0024,lace_mat,foot)
rig=make_rig()
for o,bone in parts:
 o.parent=rig
 mod=o.modifiers.new('Studio A skin','ARMATURE');mod.object=rig
 if o in armweights:
  weights=armweights[o];groups={n:o.vertex_groups.new(name=n) for n in weights[0]}
  for vid,ds in enumerate(weights):
   for n,w in ds.items():
    if w>1e-5:groups[n].add([vid],w,'REPLACE')
 elif o==neck:
  groups={n:o.vertex_groups.new(name=n) for n in ('upperChest','neck','head')}
  for v in o.data.vertices:
   z=v.co.z;low=max(0,min(1,(1.479-z)/.037));hi=max(0,min(1,(z-1.501)/.030))
   for n,w in [('upperChest',low),('head',hi),('neck',1-low-hi)]:
    if w>1e-5:groups[n].add([v.index],w,'REPLACE')
 else:o.vertex_groups.new(name=bone).add(range(len(o.data.vertices)),1.,'REPLACE')
# Save studio scene with a neutral camera. Export only avatar meshes + rig.
def track(o,p):o.rotation_euler=(Vector(p)-o.location).to_track_quat('-Z','Y').to_euler()
bpy.ops.object.camera_add(location=(0,-2.12,1.54));cam=bpy.context.object;track(cam,(0,0,1.596))
cam.data.type='ORTHO';cam.data.ortho_scale=.75;bpy.context.scene.camera=cam
def area(name,xyz,w,color,size):
 bpy.ops.object.light_add(type='AREA',location=xyz);o=bpy.context.object;o.name=name;o.data.energy=w;o.data.color=color;o.data.shape='DISK';o.data.size=size;track(o,(0,0,1.54))
area('Warm key',(-.62,-1.3,2.30),33,(1,.86,.75),.9)
area('Cool fill',(.56,-.75,1.64),20,(.86,.91,1),1.2)
area('Soft side fill',(.85,.07,1.7),14,(.91,.94,1),1.0)
area('Rim',(.40,.47,1.96),17,(.77,.85,1),.60)
sc=bpy.context.scene
sc.render.engine='BLENDER_EEVEE_NEXT';sc.render.resolution_x=640;sc.render.resolution_y=640;sc.render.resolution_percentage=100
sc.render.film_transparent=True
sc.eevee.taa_render_samples=64
sc.world.color=(.10,.10,.10)
sc.view_settings.view_transform='AgX'
bpy.ops.object.select_all(action='DESELECT')
for o,_ in parts:o.select_set(True)
rig.select_set(True);bpy.context.view_layer.objects.active=rig
bpy.ops.export_scene.gltf(filepath=str(out/'Studio-A-Dance.glb'),export_format='GLB',use_selection=True,
 export_yup=True,export_animations=False,export_skins=True,export_morph=True,export_all_influences=False,
 export_def_bones=False)
if a.render:
 for name,theta in (('front',0),('turn',-33),('profile',-90)):
  v=math.radians(theta);cam.location=(math.sin(v)*2.12,-math.cos(v)*2.12,1.54);track(cam,(0,0,1.596))
  sc.render.filepath=str(out/(name+'.png'));bpy.ops.render.render(write_still=True)
print('Bound body meshes:',len(parts),'bones:',len(BONES),flush=True)
