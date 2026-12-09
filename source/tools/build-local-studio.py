"""Build the private loopback overlay, outside the Git checkout; never publish it."""
import argparse
import array
import math
import wave
import hashlib
import json
from pathlib import Path
import re
import shutil

p = argparse.ArgumentParser(description=__doc__)
p.add_argument('--avatar', required=True, type=Path)
p.add_argument('--voice', required=True, type=Path)
p.add_argument('--navy', type=Path, help='Optional verified all-limb full-body Navy GLB.')
p.add_argument('--out', required=True, type=Path)
a = p.parse_args()
root = Path(__file__).resolve().parents[2]
local = (a.avatar / 'local').resolve()
voice = a.voice.resolve()
out = a.out.resolve()
if out.exists() or out.is_relative_to(root) or not out.is_relative_to(local):
    p.error('Choose a new path under the private avatar local/ directory.')
if not voice.is_relative_to(local) or voice.name != 'workbench-demo-20261209.wav':
    p.error('Pass the synthesized demo, not a reference recording.')
with voice.open('rb') as handle:
    if not handle.read(12).startswith(b'RIFF'):
        p.error('Missing synthesized WAV.')
shutil.copytree(root / 'docs', out)
out.chmod(0o700)
private = out / 'private-studio'
private.mkdir()
library = local / 'avatar-library'
catalog = json.loads((library / 'catalog.json').read_text())
approved = [{**e,'name':'深灰外套 Q 版'} for e in catalog if e['id'] == 'q-charcoal-jacket']
if a.navy:
    path = a.navy.resolve()
    if not path.is_relative_to(library / 'studio-navy') or path.suffix != '.glb':
        p.error('Navy model must be inside its private asset folder.')
    approved.append({'id':'studio-navy','name':'深蓝外套 Q 版','src':str(path.relative_to(library)),'rigged':True})
for entry in list(approved):
    entry['level'] = 'full'
for entry in catalog:
    if entry['id'] not in {'blue-poison','eyjafjalla-base-art-1m','eyjafjalla-early'}:
        continue
    bound = library / entry['id'] / 'rigged-hands-v3.glb'
    if not bound.is_file():
        bound = bound.with_name('rigged-hands-v2.glb')
    if not bound.is_file():
        raise FileNotFoundError(bound)
    approved.append({**entry,'src':str(bound.relative_to(library)),'rigged':True,'level':'full'})
# Recovered third-party downloads are a single local list with clear status.
third_party = {'mmd-eyjafjalla-indigo':'mmd','voxel-blue-poison':'voxel','voxel-eyjafjalla':'voxel'}
for entry in catalog:
    if entry['id'] in third_party:
        approved.append({**entry,'level':third_party[entry['id']]})
# Earlier distinct studio designs: use their actual visible body, not empty leg bones.
for key,label,path in (
    ('studio-hunyuan','深蓝工作室 · 混元上半身','sd-round/hunyuan-output/Studio-A-Voice.glb'),
    ('studio-voice','深蓝工作室 · 配音版','rig-review/Studio-A.glb'),
):
    approved.append({'id':key,'name':label,'src':path,'rigged':True,'level':'upper','studio':True})
items = []
for entry in approved:
    key = entry['id']
    if not re.fullmatch(r'[a-z0-9-]+', key):
        raise ValueError('Invalid local character ID.')
    src = local if entry.get('studio') else library
    target = private / key
    target.mkdir()
    names = entry['files'] if entry.get('kind') == 'mmd' else ['model.glb']
    for name in names:
        path = (src / (key if entry.get('kind') == 'mmd' else '') /
                (name if entry.get('kind') == 'mmd' else entry['src'])).resolve()
        dest = (target / name).resolve()
        if not path.is_relative_to(local) or not dest.is_relative_to(target):
            raise ValueError('Asset path must stay inside its allowlist root.')
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(path, dest)
    candidate = re.search(r'rigged-hands-v[234]\.glb$',entry.get('src') or '')
    repaired = (entry.get('src') or '').endswith(('rigged-hands-v3.glb','rigged-hands-v4.glb'))
    if repaired and key=='studio-navy':
        hand = '袖口随前臂、衣领随胸部；手腕和手指可分别检查。' if (entry.get('src') or '').endswith('-v4.glb') else '已去掉原网格的重复小指并重绑双手。'
    elif repaired:
        hand = '已修顺指根权重，实际手形与绑定强度仍依源网格。'
    elif candidate:
        hand = '双手有独立指骨；大幅握拳仍可能拉伸，供检查。'
    elif entry['level']=='mmd':
        hand = '下载的 MMD 原模 · 保留原骨骼与贴图，仅限本机预览。'
    elif entry['level']=='voxel':
        hand = '下载的体素对照 · 保留原版身体骨骼与动画，没有独立指骨。'
    elif key in {'q-charcoal-jacket','studio-hunyuan'}:
        hand = '只驱动手腕和手掌；原网格指缝连在一起，未假绑五指。'
    else:
        hand = '配音胸像；只有面部、头颈和胸部，没有手部网格。'
    items.append({'key':key, 'label':entry['name'], 'files':names, 'mmd':entry.get('kind') == 'mmd',
                  'rigged':bool(entry.get('rigged')), 'level':entry['level'], 'studio':key=='studio-hunyuan',
                  'digits':bool(candidate), 'handNote':hand})
shutil.copyfile(voice, private / 'narration.wav')
rms = []
with wave.open(str(voice), 'rb') as recording:
    rate = recording.getframerate()
    if recording.getnchannels() != 1 or recording.getsampwidth() != 2 or rate % 50:
        raise ValueError('Expected mono PCM with a 20 ms frame size.')
    while frame := recording.readframes(rate // 50):
        samples = array.array('h', frame)
        rms.append(math.sqrt(sum(x*x for x in samples) / len(samples)))
if not rms or (loud := sorted(rms)[int(len(rms)*.91)]) <= 50:
    raise ValueError('The synthesized audio appears silent.')
def mouth_level(i):
    span = rms[max(0,i-1):i+2]
    return round(max(0,min(1,(sum(span)/len(span)-60)/loud)),3)
(private / 'mouth.json').write_text(json.dumps([mouth_level(i) for i in range(len(rms))]))
(private / 'catalog.json').write_text(json.dumps(items, ensure_ascii=False))
html = (out / 'index.html').read_text()
html = html.replace("connect-src 'self' blob: data:;", "connect-src 'self' blob: data:; media-src 'self';")
html = re.sub(r'<section class="cast" aria-labelledby="asset-heading">.*?</section>', '', html, count=1, flags=re.S)
html = html.replace('主页导览员</h2>', '正在加载角色</h2>').replace('选角色，直接试播内置动作。','角色保留各自的骨骼能力，支持的动作可直接试播。')
html = html.replace('全部角色与动作均已内置','角色与配音仅在本机开放')
html = re.sub(r'<p>乌卡 · Uka：.*?</p>\s*<p>原创机器人.*?</p>', '', html, count=1, flags=re.S)
html = html.replace('<section class="pose-panel"', '''<section class="cast private-studio" aria-label="本机角色与配音">
<div class="section-label"><h2>角色</h2><span>仅本机</span></div>
<label for="private-cast">切换角色</label><select id="private-cast"><option value="">请选择</option></select>
<p id="private-hand-summary" class="hint"></p>
<div id="private-hand-views" hidden>
<button type="button" data-hand="L">左手特写</button>
<button type="button" data-hand="R">右手特写</button>
<button type="button" data-hand="reset">回到全身</button>
</div><div class="section-label"><h2>我的配音示范</h2></div>
<button id="private-speech" type="button">播放个人配音</button>
<audio id="private-audio" preload="none" controls hidden></audio>
<p class="hint" id="private-caption">按你的声纹合成的讲解，不是原弹唱录音。</p>
</section><section class="pose-panel"''')
app = out / 'app' / 'main.mjs'
s = app.read_text().replace("    showBuiltIn(demo?.key);", "    showBuiltIn(demo?.key);")
s = s.replace("    done(id,'内置示例，支持动作试播。');",
              "    done(id,demo?.private ? (clips.length ? '本机角色已打开，支持动作试播。' : '本机角色已打开，当前仅可旋转查看。') : '内置示例，支持动作试播。');")
s = s.replace("    setClipOptions([...clips,...dancesFor(demo?.key,m,abort.signal)]);",
              "    if(demo?.level==='upper' && !clips.length)setClipOptions(upperBodyActions(m.root));"
              "\n    if(demo?.level==='full'){const order=['轻微待机','点头','抬手打招呼'];"
              "clips=order.map(label=>clips.find(c=>c.label===label));"
              "if(clips.some(c=>!c))throw Error('缺少标准测试动作。');}"
              "\n    setClipOptions([...clips,...dancesFor(demo?.key,m,abort.signal),...fingerActions(m.root,demo?.key)]);")
s = s.replace('async function openMmd(id,file,files,builtin){','async function openMmd(id,file,files,builtin,localLabel){')
s = s.replace('mountModel(m,catalog[builtin].label);','mountModel(m,localLabel??catalog[builtin].label);')
s = s.replace("    drivers=builtin==='uka'?", "    drivers=localLabel?[]:builtin==='uka'?")
s = s.replace("dancesFor(builtin,m,abort.signal)", "dancesFor(localLabel?'mmd-eyjafjalla-indigo':builtin,m,abort.signal)")
s = s.replace("    else note('这份内置角色没有可播放动作。');", "    else note(localLabel?'模型与贴图已加载，这份本机素材没有配套舞蹈。':'这份内置角色没有可播放动作。');")
s = s.replace("      (builtin==='uka'?", "      (localLabel?'本机 MMD 角色已就绪。':builtin==='uka'?")
s = s.replace('function start(text){','function start(text){\n  stopPrivateSpeech();\n  $(\'private-cast\').value=\'\';')
s = s.removesuffix("loadDemo('guide');\n")
s += (Path(__file__).parent / 'local-studio-ui.mjs').read_text() + "\nlocalCastReady.then(()=>{if(privateItems?.length)loadPrivate(privateItems[0]);});\n"
app.write_text(s)
stage_path=out/'app/stage.mjs'
stage_source=stage_path.read_text().replace(
    "        layer(obj){ stage.scene.add(obj); stage.requestRender(); },",
    "        frameHand(box,dir){stage.setViewDirection(dir,false);stage.navigation.fitBounds(box,false);stage.requestRender();},\n"
    "        resetFrame(){stage.fitToActive(false);},\n"
    "        layer(obj){ stage.scene.add(obj); stage.requestRender(); },").replace(
    "    view,\n    layer(obj)", "    view,\n"
    "    frameHand(box,dir){box.getCenter(controls.target);h=Math.max(.001,box.getBoundingSphere(new THREE.Sphere()).radius*1.16);resize();view(dir);},\n"
    "    resetFrame(){if(!activeRoot)return;const box=new THREE.Box3().setFromObject(activeRoot,true);const size=box.getSize(new THREE.Vector3());"
    "h=Math.max(size.y*.63,size.x*.62,size.z*.62);box.getCenter(controls.target);resize();view([0,0,1]);},\n"
    "    layer(obj)")
stage_path.write_text(stage_source)
dance = (root/'source/app/dance-retarget.mjs').read_text()
(out/'app/dance-retarget.mjs').write_text(dance)
css = out/'app/style.css'
css.write_text(css.read_text()+'''
.private-studio{display:grid;gap:.6rem}.private-studio audio{width:100%;max-width:100%}
.private-studio select{width:100%}.private-studio .section-label span{font-size:.75rem;color:var(--muted)}
.private-studio #private-speech{justify-self:start}
#private-hand-views:not([hidden]){display:flex;gap:.35rem;flex-wrap:wrap}
''')
# Reuse the public worker allowlist; none of the private /private-studio/ files are in it.
sw = out/'sw.js'
old = re.search(r"const RELEASE=\x27([a-f0-9]+)\x27;", sw.read_text()).group(1)
new = hashlib.sha256((old + html + s + stage_source + dance + css.read_text()).encode()).hexdigest()[:20]
(out/'index.html').write_text(html.replace(old,new))
refresh=out/'refresh.html'
refresh.write_text(refresh.read_text().replace(old,new))
worker = sw.read_text().replace(old,new)
keep_demo = {'icon-192.png','icon-512.png'}
for f in sorted((out/'assets').iterdir()):
    if f.name not in keep_demo and not f.name.startswith('cmu-'):
        worker = worker.replace(',"./assets/'+f.name+'"','').replace('"./assets/'+f.name+'",','')
        f.unlink()
sw.write_text(worker)
print(out)
