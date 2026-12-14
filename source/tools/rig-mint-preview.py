"""Rig the exact CC0 Mint Cartoon Character in T-Pose static mesh.

blender -b --python source/tools/rig-mint-preview.py -- input.glb output.glb
All points below were measured on front/side orthographic views of this mesh.
This asset has wrist motion; the source fingers are fused and not independently rigged.
"""
import hashlib
import sys
from pathlib import Path

import bpy

source, output = map(Path, sys.argv[sys.argv.index("--") + 1:])
source_sha = '8acc9ef3a101f8a845a1fa87e736ecf2a2c4be506352b48efb294bb9fb54b2a7'
if hashlib.sha256(source.read_bytes()).hexdigest() != source_sha:
    raise ValueError("Expected the exact reviewed Mint GLB")
if output.exists():
    raise FileExistsError(output)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(source.resolve()))
mesh, = [o for o in bpy.context.scene.objects if o.type == 'MESH']
bpy.context.view_layer.objects.active = mesh
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

armature = bpy.data.armatures.new("Mint humanoid")
rig = bpy.data.objects.new("Mint humanoid", armature)
bpy.context.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode='EDIT')
def bone(name, a, b, parent=None):
    e = armature.edit_bones.new(name)
    e.head = a
    e.tail = b
    if parent:
        e.parent = armature.edit_bones[parent]

pelvis=(0,.042,-.26)
waist=(0,.030,-.12)
chest=(0,.015,.15)
neck=(0,.022,.335)
bone('Pelvis', pelvis, waist)
bone('Spine', waist, chest, 'Pelvis')
bone('Chest', chest, neck, 'Spine')
bone('Head', neck, (0,.02,.80), 'Chest')
for sign, side in [(1,'L'),(-1,'R')]:
    shoulder=(sign*.23,.035,.247)
    elbow=(sign*.51,.060,.222)
    wrist=(sign*.737,.040,.211)
    finger=(sign*.886,.024,.205)
    hip=(sign*.124,.051,-.32)
    knee=(sign*.128,.038,-.555)
    ankle=(sign*.133,.035,-.805)
    toe=(sign*.150,-.206,-.892)
    bone('Clavicle'+side,chest,shoulder,'Chest')
    bone('UpperArm'+side,shoulder,elbow,'Clavicle'+side)
    bone('Forearm'+side,elbow,wrist,'UpperArm'+side)
    bone('Hand'+side,wrist,finger,'Forearm'+side)
    bone('Thigh'+side,hip,knee,'Pelvis')
    bone('Shin'+side,knee,ankle,'Thigh'+side)
    bone('Foot'+side,ankle,toe,'Shin'+side)
bpy.ops.object.mode_set(mode='OBJECT')

# Anatomical zones keep the shorts, head and opposite limb out of arm weights.
mesh.parent = rig
mod = mesh.modifiers.new('Full-body skin', 'ARMATURE')
mod.object = rig
names={b.name:mesh.vertex_groups.new(name=b.name) for b in armature.bones}
def s(a,b,t):
    x=max(0.,min(1.,(t-a)/(b-a)))
    return x*x*(3.-2.*x)

influenced={k:0 for k in names}
for v in mesh.data.vertices:
    x,y,z = v.co
    side='L' if x>0 else 'R'
    near=abs(x)
    head=s(.322,.390,z)
    arm=s(.233,.36,near)*s(.09,.163,z)*(1-head)
    elbow=s(.44,.565,near)
    hand=s(.689,.771,near)
    leg=(1-head-arm)*(1-s(-.415,-.255,z))
    knee=1-s(-.605,-.495,z)
    foot=1-s(-.845,-.751,z)
    core=1-head-arm-leg
    upper=s(-.05,.165,z)
    mid=s(-.225,-.015,z)
    w={'Head':head,'Chest':core*upper,'Spine':core*(1-upper)*mid,
       'Pelvis':core*(1-upper)*(1-mid),
       'UpperArm'+side:arm*(1-elbow),'Forearm'+side:arm*elbow*(1-hand),
       'Hand'+side:arm*elbow*hand,
       'Thigh'+side:leg*(1-knee),'Shin'+side:leg*knee*(1-foot),
       'Foot'+side:leg*knee*foot}
    keep=sorted(((value,key) for key,value in w.items() if value>1e-6),reverse=True)[:4]
    total=sum(value for value,_ in keep)
    for value,key in keep:
        names[key].add([v.index],value/total,'REPLACE')
        influenced[key]+=1
assert all(influenced['Hand'+s]>10 and influenced['Foot'+s]>10 for s in 'LR'),influenced
print('rigged skin vertices',len(mesh.data.vertices),'supported per bone',influenced)
bpy.ops.export_scene.gltf(filepath=str(output.resolve()),export_format='GLB',export_animations=False)
