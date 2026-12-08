"""Merge selected (non-combat) clips from KinemIQ's CC0 GLB release v1.0 on the exact same rig."""
import copy, hashlib, json, struct, sys, zipfile
from pathlib import Path

CLIPS={
 "Idle_arms_folded_waiting":"抱臂站姿",
 "Idle_sitting":"坐姿",
 "Action_interact":"伸手互动",
 "Action_sit_down":"坐下",
 "Walk_forwards":"向前走",
 "Action_dance":"舞步",
}

def read_glb(blob):
    assert blob[:12]==struct.pack('<4sII',b'glTF',2,len(blob))
    size,kind=struct.unpack_from('<I4s',blob,12)
    assert kind==b'JSON'
    doc=json.loads(blob[20:20+size])
    assert len(doc['buffers'])==1 and 'uri' not in doc['buffers'][0]
    start=20+size
    length,kind=struct.unpack_from('<I4s',blob,start)
    assert kind==b'BIN\0' and start+length+8==len(blob)
    return doc,blob[start+8:]

def add_animation(body,data,src,raw,label):
    assert len(data)%4==0
    assert len(src['animations'])==1
    name_map={n['name']:i for i,n in enumerate(body['nodes']) if 'name' in n}
    assert len(name_map)==sum('name'in n for n in body['nodes'])
    view0=len(body['bufferViews']);acc0=len(body['accessors'])
    for entry in src['bufferViews']:
        assert entry.get('buffer')==0 and not entry.get('extensions')
        body['bufferViews'].append({**entry,'byteOffset':entry.get('byteOffset',0)+len(data)})
    for entry in src['accessors']:
        assert 'sparse' not in entry and 'bufferView' in entry
        body['accessors'].append({**entry,'bufferView':entry['bufferView']+view0})
    anim=copy.deepcopy(src['animations'][0]);anim['name']=label
    for s in anim['samplers']:
        s['input']+=acc0;s['output']+=acc0
    animated={}
    for c in anim['channels']:
        animated.setdefault(c['target']['node'],set()).add(c['target']['path'])
    def parents(doc):
        return {i:n.get('name') for n in doc['nodes'] for i in n.get('children',[])}
    old_parent,new_parent=parents(src),parents(body)
    for c in anim['channels']:
        i=c['target']['node']
        old=src['nodes'][i]
        index=name_map[old['name']]
        new=body['nodes'][index]
        assert old_parent.get(i)==new_parent.get(index),(old['name'],'parent')
        # The action file may contain frame 0 values; animated channels replace them.
        for k, default in {'rotation':[0,0,0,1],'scale':[1,1,1],'translation':[0,0,0]}.items():
            if k in animated[i]: continue
            a,b=old.get(k,default),new.get(k,default)
            assert len(a)==len(b) and all(abs(x-y)<1e-4 for x,y in zip(a,b)),(old['name'],k)
        c['target']['node']=index
    body['animations'].append(anim)
    data.extend(raw)

archive=Path(sys.argv[1]); output=Path(sys.argv[2])
with zipfile.ZipFile(archive) as z:
    body,raw=read_glb(z.read('KinemIQ_Mannequin.glb'))
    body['animations'][0]['name']='自然待机'
    data=bytearray(raw)
    for key,label in CLIPS.items():
        src,bin=read_glb(z.read('GLB/'+key+'.glb'))
        add_animation(body,data,src,bin,label)
    body['buffers'][0]['byteLength']=len(data)
    doc=json.dumps(body,separators=(',',':'),ensure_ascii=False).encode()
    doc+=b' '*(-len(doc)%4)
    output.write_bytes(struct.pack('<4sII',b'glTF',2,28+len(doc)+len(data))+
                       struct.pack('<I4s',len(doc),b'JSON')+doc+
                       struct.pack('<I4s',len(data),b'BIN\0')+data)
    print('archive SHA256:',hashlib.sha256(archive.read_bytes()).hexdigest())
    print('built',output.name,'with',len(body['animations']),'clips')
