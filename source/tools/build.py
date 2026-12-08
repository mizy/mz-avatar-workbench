"""Build only the public static allowlist. No paths from the private avatar catalog."""
import argparse,base64,hashlib,json,re,shutil
from pathlib import Path
from PIL import Image,ImageDraw

p=argparse.ArgumentParser()
p.add_argument('--viewer',type=Path,required=True,help='mz-3d-viewer dist-lib directory')
p.add_argument('--three',type=Path,required=True,help='Three.js distribution root')
p.add_argument('--viewer-license',type=Path,required=True)
p.add_argument('--mmd-vendor',type=Path,required=True)
p.add_argument('--demo',type=Path,required=True,help='Authored demo GLB made by make-demo.py')
p.add_argument('--out',type=Path,required=True)
a=p.parse_args()
base=Path(__file__).resolve().parents[1]
if a.out.exists():raise SystemExit('Use a new output directory.')
if not a.demo.is_file() or a.demo.stat().st_size>3*1024*1024:raise SystemExit('Wrong public demo artifact.')
out=a.out.resolve();out.mkdir(parents=True)
def add(src,dst):
 dst=out/dst;dst.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(src,dst)

for f in [base/'manifest.webmanifest',*sorted((base/'app').glob('*'))]:
 if f.suffix in ('.js','.mjs','.css','.webmanifest'):add(f,f.relative_to(base))
for name in ['loader.mjs','LICENSE-three-mmd','LICENSE-mmd-parser','THIRD_PARTY_NOTICES.md']:
 add(a.mmd_vendor/name,Path('app/vendor/mmd')/name)
add(a.viewer_license,'viewer/LICENSE-mz-3d-viewer.txt')
add(a.three/'LICENSE','viewer/three/LICENSE.txt')
for f in sorted(a.viewer.glob('*.js')):add(f,Path('viewer')/f.name)
for f in sorted((a.viewer/'licenses').glob('*.txt')):add(f,Path('viewer/licenses')/f.name)
for f in sorted((a.viewer/'assets').glob('*.js')):add(f,Path('viewer/assets')/f.name)
# Resolve the public viewer's Three.js import graph; CAD workers and full example
# assets aren't needed for this application, so they aren't shipped.
pattern=re.compile(r'''(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s*)["']([^"']+)["']''')
bare={'three':'build/three.module.js','three/webgpu':'build/three.webgpu.js','three/tsl':'build/three.tsl.js'}
def resolve(s):
 if s in bare:return a.three/bare[s]
 if s.startswith('three/addons/'):return a.three/'examples/jsm'/s.removeprefix('three/addons/')
seen=set()
def recurse(f):
 f=f.resolve()
 if f in seen:return
 assert f.is_relative_to(a.three.resolve()),f
 seen.add(f)
 add(f,Path('viewer/three')/f.relative_to(a.three.resolve()))
 for s in pattern.findall(f.read_text()):
  n=resolve(s)
  if n is None and s.startswith('.') and s.endswith('.js'):n=f.parent/s
  if n is not None and n.is_file():recurse(n)
for f in [*a.viewer.glob('*.js'),*list((base/'app').glob('*.mjs')),a.mmd_vendor/'loader.mjs']:
 for s in pattern.findall(f.read_text()):
  n=resolve(s)
  if n:recurse(n)
recurse(a.three/'examples/jsm/libs/fflate.module.js')
for f in sorted((a.three/'examples/jsm/libs/draco/gltf').iterdir()):
 if f.suffix in ('.js','.wasm','.txt'):add(f,Path('viewer/three/examples/jsm/libs/draco/gltf')/f.name)
add(a.demo,'assets/lagoon.glb')
for k in [192,512]:
 im=Image.new('RGB',(k,k),'#111b20')
 g=ImageDraw.Draw(im); s=k/512
 def bb(c):return tuple(round(v*s) for v in c)
 g.rounded_rectangle(bb((105,132,407,394)),radius=round(88*s),fill='#77cbae')
 g.rounded_rectangle(bb((141,174,371,338)),radius=round(60*s),fill='#192d34')
 for x in [207,305]:g.ellipse(bb((x-21,224,x+21,269)),fill='#d4ffed')
 g.rounded_rectangle(bb((229,285,283,298)),radius=round(7*s),fill='#c8fbe7')
 g.rounded_rectangle(bb((245,90,267,144)),radius=round(9*s),fill='#77cbae')
 g.ellipse(bb((231,76,281,126)),fill='#ecc180')
 im.save(out/'assets'/f'icon-{k}.png',optimize=True)
html=(base/'index.html').read_text()
inline=re.search(r'<script type="importmap">([^<]+)</script>',html).group(1).encode()
hashmark=base64.b64encode(hashlib.sha256(inline).digest()).decode()
csp=(f"default-src 'none'; base-uri 'none'; object-src 'none'; form-action 'none'; "
     f"script-src 'self' 'sha256-{hashmark}' 'wasm-unsafe-eval'; worker-src 'self' blob:; "
     f"connect-src 'self' blob: data:; img-src 'self' blob: data:; style-src 'self'; manifest-src 'self'")
(out/'index.html').write_text(html.replace('__CSP__',csp))
(out/'notices.txt').write_text('公开示例：原创几何与动画。此网站不包含外部角色文件。\n\n'+
 'mz-3d-viewer：viewer/LICENSE-mz-3d-viewer.txt\nThree.js：viewer/three/LICENSE.txt\n'+
 'MMD：app/vendor/mmd/LICENSE-three-mmd，LICENSE-mmd-parser，THIRD_PARTY_NOTICES.md\n\n'+
 '\n'.join(p.read_text() for p in [a.viewer_license,a.three/'LICENSE',a.mmd_vendor/'THIRD_PARTY_NOTICES.md']))
(out/'.nojekyll').touch()
assets=sorted(p.relative_to(out).as_posix() for p in out.rglob('*') if p.is_file() and p.suffix in ('.mjs','.js','.css','.html','.webmanifest','.png','.glb','.wasm'))
h=hashlib.sha256((base/'sw-template.js').read_bytes())
for rel in assets:h.update(rel.encode());h.update((out/rel).read_bytes())
sw=(base/'sw-template.js').read_text().replace('__STAMP__',h.hexdigest()[:20]).replace('__ASSETS__',json.dumps(['./'+p for p in assets],separators=(',',':')))
(out/'sw.js').write_text(sw)
print(f'{len(assets)} cacheable assets; {sum((out/x).stat().st_size for x in assets)/1024**2:.1f} MiB; release {h.hexdigest()[:20]}')
