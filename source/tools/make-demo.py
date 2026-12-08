"""Authored demonstration character, unrelated to any private model or source photo."""
import math,sys
from pathlib import Path
import bpy
from mathutils import Euler,Vector

ember="--ember" in sys.argv
out=Path(sys.argv[-1]);out.parent.mkdir(parents=True,exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
sc=bpy.context.scene
sc.render.fps=30
rig=bpy.data.objects.new('Demo humanoid',bpy.data.armatures.new('Demo humanoid'))
bpy.context.collection.objects.link(rig);bpy.context.view_layer.objects.active=rig
bpy.ops.object.mode_set(mode='EDIT')
spec={
 'hips':((0,0,.62),(0,0,.75),None),'spine':((0,0,.75),(0,0,1.05),'hips'),
 'head':((0,0,1.06),(0,0,1.45),'spine')
}
for s,k in [(1,'L'),(-1,'R')]:
 spec.update({
 'upperArm'+k:((s*.255,0,1.00),(s*.39,0,.81),'spine'),
 'lowerArm'+k:((s*.39,0,.81),(s*.49,-.015,.66),'upperArm'+k),
 'hand'+k:((s*.49,-.015,.66),(s*.54,-.025,.58),'lowerArm'+k),
 'thigh'+k:((s*.105,0,.65),(s*.124,0,.34),'hips'),
 'shin'+k:((s*.124,0,.34),(s*.131,0,.11),'thigh'+k),
 'foot'+k:((s*.131,0,.11),(s*.131,-.12,.07),'shin'+k)})
for name,(from_,to,parent) in spec.items():
 b=rig.data.edit_bones.new(name);b.head=from_;b.tail=to
 if parent:b.parent=rig.data.edit_bones[parent]
bpy.ops.object.mode_set(mode='OBJECT')
def mat(n,c,rough=.6,glow=0):
 m=bpy.data.materials.new(n);m.use_nodes=True;b=m.node_tree.nodes.get('Principled BSDF')
 b.inputs['Base Color'].default_value=(*c,1);b.inputs['Roughness'].default_value=rough
 b.inputs['Emission Color'].default_value=(*c,1);b.inputs['Emission Strength'].default_value=glow
 return m
teal=mat('Lagoon',(.045,.52,.45));ink=mat('Ink',(.018,.042,.087))
yellow=mat('Apricot',(.98,.41,.115));white=mat('Porcelain',(.83,.91,.84))
cyan=mat('Indicator',(.3,.94,.89),.52,.5)
if ember:
 teal=mat('Ember coral',(.82,.21,.07));yellow=mat('Warm gold',(1,.62,.11));cyan=mat('Warm eyes',(1,.8,.32),.52,.5)
def add(name,p,scale,m,bone,rot=None,style='sphere'):
 if style=='box':
  bpy.ops.mesh.primitive_cube_add(size=2,location=p);o=bpy.context.object;o.scale=scale
  bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
  bevel=o.modifiers.new('Rounded corners','BEVEL');bevel.width=min(scale)*.55;bevel.segments=4
  bpy.ops.object.modifier_apply(modifier=bevel.name)
 else:
  bpy.ops.mesh.primitive_uv_sphere_add(segments=28,ring_count=16,location=p);o=bpy.context.object;o.scale=scale
 if rot is not None:o.rotation_mode='QUATERNION';o.rotation_quaternion=rot
 o.name=name;o.data.materials.append(m)
 for poly in o.data.polygons:poly.use_smooth=True
 bpy.context.view_layer.update()

 w=o.matrix_world.copy();o.parent=rig;o.matrix_world=w
 g=o.vertex_groups.new(name=bone);g.add(list(range(len(o.data.vertices))),1,'REPLACE')
 o.modifiers.new('Demo skin','ARMATURE').object=rig
 return o
def limb(b,r,m):
 a,z,p=spec[b];a,z=Vector(a),Vector(z); v=z-a
 add(b,(a+z)/2,(r,r,v.length*.56),m,b,v.to_track_quat('Z','Y'))
add('Torso',(0,0,.85),(.249,.164,.255),teal,'spine',style='box')
add('Screen',(0,-.158,.862),(.138,.018,.116),ink,'spine',style='box')
add('Lamp',(0,-.176,.87),(.051,.013,.051),yellow,'spine')
add('Head case',(0,0,1.30),(.319,.241,.253),teal,'head',style='sphere' if ember else 'box')
add('Face glass',(0,-.229,1.288),(.235,.027,.148),ink,'head',style='box')
for s,k in [(1,'L'),(-1,'R')]:
 add('Eye '+k,(s*.105,-.253,1.316),(.037,.014,.052),cyan,'head')
 add('Earpiece '+k,(s*.317,0,1.30),(.048,.105,.099),yellow,'head')
 for b,r,m in [('upperArm',.077,teal),('lowerArm',.065,teal),('hand',.054,white),('thigh',.082,ink),('shin',.069,teal)]:
  limb(b+k,r,m)
 for b,m,rad in [('upperArm',ink,.069),('lowerArm',yellow,.064),('hand',ink,.046),('shin',yellow,.066)]:
  add(b+' joint '+k,spec[b+k][0],(rad,rad,rad),m,b+k)
 add('Shoe '+k,(s*.13,-.064,.065),(.083,.133,.062),white,'foot'+k,style='box')
add('Smile',(0,-.256,1.233),(.051,.009,.009),cyan,'head',style='box')
for x in ((-.14,.14) if ember else (0,)):
 add('Antenna '+str(x),(x,.02,1.553 if ember else 1.583),(.024,.024,.086),ink,'head')
 add('Antenna light '+str(x),(x,.02,1.625 if ember else 1.652),(.048,.048,.048),yellow,'head')
keys={
'轻微待机':(91,[(19,{'spine':(2,0,-2),'head':(-4,1,3)}),(52,{'spine':(-1,0,1),'head':(2,-2,-2)}),(76,{'head':(-1,0,2)})]),
'挥手问好':(85,[(20,{'upperArmL':(6,-48,3),'lowerArmL':(-8,-75,10),'head':(0,3,5)}),(34,{'upperArmL':(6,-48,3),'lowerArmL':(-8,-66,10),'handL':(0,17,7)}),(48,{'upperArmL':(6,-48,3),'lowerArmL':(-8,-76,10),'handL':(0,-16,0)}),(63,{'upperArmL':(6,-48,3),'lowerArmL':(-8,-67,10)})]),
'点头':(58,[(17,{'head':(17,0,0),'spine':(4,0,0)}),(35,{'head':(-6,0,0)})]),
'摇头':(64,[(15,{'head':(0,0,-19)}),(31,{'head':(0,0,19)}),(47,{'head':(0,0,-12)})]),
'左右看':(129,[(26,{'spine':(0,0,-12),'head':(0,-3,-30)}),(57,{'spine':(0,0,-12),'head':(0,-3,-30)}),(86,{'spine':(0,0,11),'head':(0,3,29)})]),
'双手展开':(105,[(30,{'upperArmL':(0,-56,0),'upperArmR':(0,56,0),'lowerArmL':(0,-14,0),'lowerArmR':(0,14,0),'head':(-6,0,0)}),(71,{'upperArmL':(0,-56,0),'upperArmR':(0,56,0),'lowerArmL':(0,-14,0),'lowerArmR':(0,14,0),'head':(-6,0,0)})]),
'鞠躬':(86,[(24,{'spine':(-27,0,0),'head':(-6,0,0)}),(51,{'spine':(-27,0,0),'head':(-9,0,0)})]),
'右手指路':(84,[(22,{'upperArmR':(-10,54,-15),'lowerArmR':(6,19,-5),'spine':(0,0,-9),'head':(-3,0,-18)}),(54,{'upperArmR':(-10,54,-15),'lowerArmR':(6,19,-5),'spine':(0,0,-9),'head':(-3,0,-18)})]),
'伸懒腰':(105,[(38,{'upperArmL':(8,-100,9),'upperArmR':(8,100,-9),'lowerArmL':(-5,-23,0),'lowerArmR':(-5,23,0),'head':(-13,0,0)}),(63,{'upperArmL':(8,-100,9),'upperArmR':(8,100,-9),'lowerArmL':(-5,-23,0),'lowerArmR':(-5,23,0),'head':(-13,0,0)})]),
'屈肘检查':(81,[(26,{'upperArmL':(5,-19,0),'upperArmR':(5,19,0),'lowerArmL':(-69,0,0),'lowerArmR':(-69,0,0)}),(54,{'upperArmL':(5,-19,0),'upperArmR':(5,19,0),'lowerArmL':(-69,0,0),'lowerArmR':(-69,0,0)})]),
}
rig.animation_data_create()
for name,(end,motions) in keys.items():
 a=bpy.data.actions.new(name);rig.animation_data.action=a
 for f,values in [(1,{}),*motions,(end,{})]:
  for b in rig.pose.bones:
   b.rotation_mode='QUATERNION'
   q=Euler(tuple(math.radians(x) for x in values.get(b.name,(0,0,0))),'XYZ').to_quaternion()
   rest=b.bone.matrix_local.to_quaternion();b.rotation_quaternion=rest.inverted()@q@rest
   b.keyframe_insert(data_path='rotation_quaternion',frame=f,group=b.name)
 slot=rig.animation_data.action_slot;rig.animation_data.action=None
 track=rig.animation_data.nla_tracks.new();track.name=name
 strip=track.strips.new(name,1,a);strip.action_slot=slot;track.mute=True
for b in rig.pose.bones:b.rotation_quaternion=(1,0,0,0)
sc.frame_set(1)
bpy.ops.export_scene.gltf(filepath=str(out.resolve()),export_format='GLB',export_animation_mode='NLA_TRACKS',export_frame_range=False,export_force_sampling=True)


if "--mmd" in sys.argv:
 import importlib.util
 module=importlib.util.spec_from_file_location("demo_mmd",Path(__file__).with_name("demo_mmd.py"))
 helper=importlib.util.module_from_spec(module);module.loader.exec_module(helper)
 helper.write_models(out.parent,rig,spec,keys, "ember" if ember else "lagoon",ember)
