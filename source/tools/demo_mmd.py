"""Write original robot skin and motion into PMX 2.0 and VMD 0002 for public use."""
from collections import defaultdict
from struct import pack
from mathutils import Euler, Matrix, Vector
import math

def p(fmt,*values):return pack('<'+fmt,*values)
def string(value):
    b=value.encode('utf-8')
    return p('i',len(b))+b
def fixed(value,n):return value.encode('shift_jis').ljust(n,b'\0')
def xyz(v):return (v.x,v.z,v.y)
def write_models(out,rig,spec,keys,name,only_model):
    by_material=defaultdict(list)
    vertices=[]
    names=list(spec)
    for obj in rig.children:
        mesh=obj.data
        mesh.calc_loop_triangles()
        matrix=obj.matrix_world
        normal=matrix.to_3x3().inverted().transposed()
        start=len(vertices)
        bone=names.index(obj.vertex_groups[0].name)
        for v in mesh.vertices:
            pos=tuple(10*e for e in xyz(matrix@v.co))
            n=xyz((normal@v.normal).normalized())
            vertices.append(p('8fBBf',*pos,*n,0.,0.,0,bone,1.))
        for tri in mesh.loop_triangles:
            a,b,c=tri.vertices
            by_material[mesh.materials[tri.material_index]].extend((start+a,start+c,start+b))
    body=b'PMX '+p('f9B',2.,8,1,0,4,1,1,1,1,1)
    title="余烬机器人" if name=="ember" else "潮汐机器人"
    body+=b''.join(map(string,(title,name,"Original demo model — CC0 1.0","CC0 1.0")))
    body+=p('i',len(vertices))+b''.join(vertices)
    grouped=[p('i'*len(ids),*ids) for ids in by_material.values()]
    body+=p('i',sum(map(len,by_material.values())))+b''.join(grouped)+p('i',0)+p('i',len(by_material))
    for m,ids in by_material.items():
        rgb=m.node_tree.nodes.get('Principled BSDF').inputs['Base Color'].default_value[:3]
        c=tuple(x**(1/2.2) for x in rgb)
        body+=string(m.name)*2
        body+=p('11fB5fbbBBb',*c,1.,.06,.06,.06,18.,*(x*.28 for x in c),1,0.,0.,0.,0.,0.,-1,-1,0,1,0)
        body+=string('')+p('i',len(ids))
    body+=p('i',len(names))
    for key,(start,end,parent) in spec.items():
        tail=(Vector(end)-Vector(start))*10
        body+=string(key)*2+p('3fbIH3f',*(10*e for e in xyz(Vector(start))),names.index(parent) if parent else -1,0,0x1a,*xyz(tail))
    body+=p('iiii',0,0,0,0)
    (out/f'{name}.pmx').write_bytes(body)
    if only_model:return
    motions={n:(length,sequence) for n,(length,sequence) in zip(('idle','wave','nod','no','look','open','bow','point','stretch','elbows'),keys.values())}
    # Original non-derivative loops for the two robot rigs, not named-song choreography.
    def step(side, tilt=18):
        return {'hips':(0,0,-side*8),'spine':(4,0,side*12),'head':(-4,0,-side*8),
                'upperArmL':(side*tilt,-13,9),'upperArmR':(-side*tilt,13,-9),
                'lowerArmL':(-27,0,side*18),'lowerArmR':(-27,0,side*18),
                'thighL':(side*20,0,0),'shinL':(-16 if side>0 else 0,0,0),
                'thighR':(-side*20,0,0),'shinR':(-16 if side<0 else 0,0,0)}
    motions.update({
        'dance-groove':(108,[(15,step(1)),(39,step(-1)),(65,step(1)),(91,step(-1))]),
        'dance-pop':(104,[(14,step(1,38)),(25,step(1,-21)),(42,step(-1,38)),(54,step(-1,-21)),
                           (72,{'spine':(-15,0,0),'upperArmL':(17,-57,4),'upperArmR':(17,57,4)}),
                           (87,{'head':(10,0,4),'lowerArmL':(-66,0,0),'lowerArmR':(-66,0,0)})]),
        'dance-sway':(122,[(20,{'spine':(0,19,-9),'upperArmL':(38,-32,0),'upperArmR':(-12,21,0)}),
                           (47,{'spine':(6,-12,0),'lowerArmL':(-56,0,12),'lowerArmR':(-51,0,-11)}),
                           (72,{'spine':(0,-19,9),'upperArmR':(38,32,0),'upperArmL':(-12,-21,0)}),
                           (100,{'spine':(6,12,0),'lowerArmR':(-56,0,-12),'lowerArmL':(-51,0,11)})]),
    })
    poses={
      'a-pose':{},
      't-pose':{'upperArmL':(0,-54,0),'upperArmR':(0,54,0)},
      'reach':{'upperArmL':(58,-23,-35),'upperArmR':(58,23,35),'lowerArmL':(27,-20,0),'lowerArmR':(27,20,0)},
      'greeting':{'upperArmL':(6,-48,3),'lowerArmL':(-8,-75,10),'head':(0,3,5)},
    }
    for key,pose in poses.items():motions[key]=(31,[(1,pose),(31,pose)])
    interp=bytes([20]*8+[107]*8+[0]*48)
    for key,(end,seq) in motions.items():
        frames=seq if key in poses else [(1,{}),*seq,(end,{})]
        payload=fixed('Vocaloid Motion Data 0002',30)+fixed('Robot',20)+p('I',len(frames)*len(names))
        for frame,angles in frames:
            for bone in names:
                q=Euler(tuple(math.radians(x) for x in angles.get(bone,(0,0,0))),'XYZ').to_quaternion()
                # MMD is left-handed and Y-up: rotate the axial quaternion vector, then reflect.
                payload+=fixed(bone,15)+p('I7f',frame-1,0.,0.,0.,-q.x,-q.z,-q.y,q.w)+interp
        (out/f'{key}.vmd').write_bytes(payload+p('IIIII',0,0,0,0,0))
