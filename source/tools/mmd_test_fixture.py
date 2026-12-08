"""Generate authored binary test fixtures, not third-party character assets."""
from pathlib import Path
import struct
import sys
import zlib

def pack(fmt, *args):
    return struct.pack('<' + fmt, *args)

def txt(s):
    raw = s.encode('utf-8' if '--utf8' in sys.argv else 'utf-16le')
    return pack('i', len(raw)) + raw

def chunk(id, data):
    return struct.pack('>I', len(data)) + id + data + struct.pack('>I', zlib.crc32(id + data))

root = Path(sys.argv[1])
(root/'贴图').mkdir(parents=True, exist_ok=True)
png = b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB',2,2,8,2,0,0,0))
png += chunk(b'IDAT', zlib.compress((b'\0' + bytes([20,140,245,80,220,220]))*2)) + chunk(b'IEND',b'')
(root/'贴图'/'Blue Ink.png').write_bytes(png)
model = b'PMX ' + pack('f9B',2.0,8,int('--utf8' in sys.argv),0,1,1,1,1,1,1)
model += b''.join(map(txt, ('测试角色','Fixture','','')))
verts = [(-2,0,0,0,1),(2,0,0,1,1),(2,7,0,1,0),(-2,7,0,0,0)]
model += pack('i',len(verts))
for x,y,z,u,v in verts:
    model += pack('8fBBf',x,y,z,0,0,-1,u,v,0,int(y>0),1)
model += pack('i6B',6,0,3,2,0,2,1)
model += pack('i',1) + txt('贴图\\Blue Ink.png')
model += pack('i',1) + txt('材质') + txt('Ink')
model += pack('11fB5fbbBBb', 1,1,1,1,0,0,0,1,.4,.4,.4,1,0,0,0,0,0,0,-1,0,1,0)
model += txt('') + pack('i',6)
model += pack('i',2)
for name, y, parent in [('root',0,-1),('arm',3,0)]:
    model += txt(name) + txt(name) + pack('3fbIH3f',0,y,0,parent,0,0,0,1,0)
model += pack('i',1) + txt('smile') + txt('smile') + pack('BBiB3f',1,1,1,2,0,.9,0)
model += pack('iii',0,0,0)
(root/'fixture.pmx').write_bytes(model)
def named(name, n):
    return name.encode().ljust(n,b'\0')
def vmd(bone, morph):
    out = named('Vocaloid Motion Data 0002',30) + named('Fixture',20) + pack('I',3)
    for frame,x in [(0,0),(30,2),(60,0)]:
        out += named(bone,15) + pack('I7f',frame,x,0,0,0,0,0,1) + bytes([20]*8+[107]*8+[0]*48)
    out += pack('I',3)
    for frame,weight in [(0,0),(30,1),(60,0)]:
        out += named(morph,15) + pack('If',frame,weight)
    return out + pack('IIII',0,0,0,0)
(root/'motion.vmd').write_bytes(vmd('arm','smile'))
(root/'no-match.vmd').write_bytes(vmd('other','other'))

if '--pmd' in sys.argv:
    (root/'fixture.pmx').unlink()
    (root/'ink.png').write_bytes(png)
    model = b'Pmd' + pack('f',1.0) + named('Fixture',20) + named('',256)
    model += pack('i',len(verts))
    for x,y,z,u,v in verts:
        model += pack('8fHHBB',x,y,z,0,0,-1,u,v,int(y>0),0,100,0)
    model += pack('i6H',6,0,3,2,0,2,1)
    model += pack('i11fbBi',1,1,1,1,1,1,0,0,0,.4,.4,.4,-1,0,6) + named('ink.png',20)
    model += pack('H',2)
    for bone,y,parent,tail in [('root',0,-1,1),('arm',3,0,-1)]:
        model += named(bone,20) + pack('hhBh3f',parent,tail,0,0,0,y,0)
    model += pack('HH',0,2)
    model += named('base',20) + pack('IBI3f',1,0,2,2,7,0)
    model += named('smile',20) + pack('IBI3f',1,1,0,0,.9,0)
    model += pack('BBIB',0,0,0,0) + b''.join(named(f'toon{i:02d}.bmp',100) for i in range(1,11))
    model += pack('ii',0,0)
    (root/'fixture.pmd').write_bytes(model)
