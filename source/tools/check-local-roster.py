"""Check visible skin weights, not just whether a GLB declares a bone by name."""
import argparse
import collections
import json
from pathlib import Path
import struct

def load(path):
    raw = path.read_bytes()
    magic, version, length, json_length, chunk = struct.unpack_from('<4sIII4s', raw)
    if magic != b'glTF' or version != 2 or length != len(raw) or chunk != b'JSON':
        raise ValueError(f'Invalid GLB: {path}')
    return json.loads(raw[20:20+json_length]), memoryview(raw)[28+json_length:]

def weighted(path):
    model, data = load(path)
    def vectors(i):
        a=model['accessors'][i];view=model['bufferViews'][a['bufferView']]
        kind, scale={5121:('B',255),5123:('H',65535),5126:('f',1)}[a['componentType']]
        assert a['type']=='VEC4' and 'sparse' not in a and view['buffer']==0
        fmt='<'+kind*4; stride=view.get('byteStride',struct.calcsize(fmt))
        start=view.get('byteOffset',0)+a.get('byteOffset',0)
        return (struct.unpack_from(fmt,data,start+i*stride) for i in range(a['count'])), scale
    tally=collections.Counter()
    for node in model['nodes']:
        if 'skin' not in node or 'mesh' not in node:continue
        names=[model['nodes'][j]['name'] for j in model['skins'][node['skin']]['joints']]
        for p in model['meshes'][node['mesh']]['primitives']:
            a=p['attributes'];joints,_=vectors(a['JOINTS_0']);weights,scale=vectors(a['WEIGHTS_0'])
            for js,ws in zip(joints,weights,strict=True):
                for j,w in zip(js,ws,strict=True):
                    if w/scale>.05:tally[names[j]]+=1
    return tally,[a['name'] for a in model.get('animations',[])]

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('private_roster',type=Path)
    a=p.parse_args()
    full={'Pelvis','Chest','Head',*[s+k for k in 'LR' for s in ('UpperArm','Forearm','Hand','Thigh','Shin','Foot')]}
    shared=['轻微待机','点头','抬手打招呼']
    for entry in json.loads((a.private_roster/'catalog.json').read_text()):
        folder=a.private_roster/entry['key']
        if entry['level']=='mmd':
            files=[folder/name for name in entry['files']]
            if len(files)<2 or not all(p.is_file() for p in files):raise ValueError('Missing local PMX data')
            with files[0].open('rb') as f:
                if f.read(4)!=b'PMX ':raise ValueError('Expected PMX')
            print(entry['key'],'PMX and',len(files)-1,'companion files')
            continue
        count,clips=weighted(folder/'model.glb')
        if entry['level']=='voxel':
            names={'hips','chest','head',*[f'{part}.{s}' for part in ('upper_arm','forearm','hand','thigh','shin','foot') for s in 'LR']}
            if min(count[n] for n in names)<40 or not {'Idle','Rig_Test'}.issubset(clips):
                raise ValueError(f"{entry['key']}: expected embedded body bones and original clips")
            print(entry['key'],'original voxel rig with',len(clips),'clips')
            continue
        if entry['level']=='full':
            missing=sorted(j for j in full if count[j]<100)
            if missing or sorted(clips)!=sorted(shared):
                raise ValueError(f"{entry['key']}: limb coverage or clip list mismatch {missing}, {clips}")
            if entry.get('digits'):
                digit_set={f'{digit}{i}{side}' for side in 'LR' for digit in ('Thumb','Index','Middle','Ring','Pinky') for i in (1,2,3)}
                if min(count[x] for x in digit_set)<18:
                    raise ValueError(f"{entry['key']}: finger weights do not meet the floor.")
            print(entry['key'],'full, minimum weights per required bone:',min(count[k] for k in full))
        else:
            if not any(v>=100 for k,v in count.items() if k.lower()=='head'):
                raise ValueError(f"{entry['key']}: no weighted visible head")
            print(entry['key'],'upper, validated head skin and',len(count),'weighted bones')

if __name__=='__main__':
    main()
