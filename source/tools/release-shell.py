"""Update the public HTML/JS/CSS shell on top of a verified built docs tree.
Leaves the published asset allowlist byte-identical; does not publish.
"""
import base64,hashlib,json,re,shutil
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2]
SOURCE=ROOT/'source'; DOCS=ROOT/'docs'
CACHE_SUFFIX={'.mjs','.js','.css','.html','.webmanifest','.png','.glb','.wasm','.pmx','.vmd','.zip','.txt','.json','.bvh','.webp'}
SHELL_MODULES=('audition.mjs','glb.mjs','main.mjs','idol-turn.mjs','parts-rig.mjs','puppet.mjs','stage.mjs','style.css')
# Do not copy unrelated source variants (e.g. local retarget adapters).
for name in SHELL_MODULES:
    shutil.copyfile(SOURCE/'app'/name,DOCS/'app'/name)
# Allowlist only generated transparent runtime assets, never copy the source original.
puppet=DOCS/'puppet-art/qingyuan'
puppet.mkdir(parents=True,exist_ok=True)
for n in ('head','torso','left-upper','left-fore','left-hand','right-upper','right-fore','right-hand','rest'):
    shutil.copyfile(SOURCE/'puppet-art/qingyuan'/f'{n}.webp',puppet/f'{n}.webp')
puppet=DOCS/'puppet-art/northbound'
puppet.mkdir(parents=True,exist_ok=True)
for n in ('head','chest','pelvis','upper-arm','forearm','hand','thigh','shin','boot'):
    shutil.copyfile(SOURCE/'puppet-art/northbound'/f'{n}.webp',puppet/f'{n}.webp')
puppet=DOCS/'puppet-art/aster'
puppet.mkdir(parents=True,exist_ok=True)
for n in ('body','turn-atlas'):
    shutil.copyfile(SOURCE/'puppet-art/aster'/f'{n}.webp',puppet/f'{n}.webp')
for n in ['manifest.webmanifest','refresh.html']:
    shutil.copyfile(SOURCE/n,DOCS/n)
html=(SOURCE/'index.html').read_text()
inline=re.search(r'<script type="importmap">([^<]+)</script>',html).group(1).encode()
hashmark=base64.b64encode(hashlib.sha256(inline).digest()).decode()
csp=("default-src 'none'; base-uri 'none'; object-src 'none'; form-action 'none'; "
     f"script-src 'self' 'sha256-{hashmark}' 'wasm-unsafe-eval'; worker-src 'self' blob:; "
     "connect-src 'self' blob: data:; img-src 'self' blob: data:; style-src 'self'; manifest-src 'self'")
(DOCS/'index.html').write_text(html.replace('__CSP__',csp))
assets=sorted(p.relative_to(DOCS).as_posix() for p in DOCS.rglob('*') if p.is_file() and p.name not in ('refresh.html','refresh.mjs') and p.suffix in CACHE_SUFFIX)
h=hashlib.sha256((SOURCE/'sw-template.js').read_bytes())
for rel in [*assets,'refresh.html','app/refresh.mjs']:
    h.update(rel.encode()); h.update((DOCS/rel).read_bytes())
release=h.hexdigest()[:20]
for name in ('index.html','refresh.html'):
    f=DOCS/name; f.write_text(f.read_text().replace('__RELEASE__',release))
(DOCS/'sw.js').write_text((SOURCE/'sw-template.js').read_text().replace('__STAMP__',release).replace('__ASSETS__',json.dumps(['./'+p for p in assets],separators=(',',':'))))
print(f'{len(assets)} assets, {release}')
