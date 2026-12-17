import { SkeletonHelper } from 'three';
import { openStage, disposeRoot } from './stage.mjs';
import { parseGLB, prepareGltfMotion } from './glb.mjs';
import {catalog,motions as demoMotions,dances,poses,ukaMotions,readBuiltIn} from './library.mjs';
import {studioActions} from './studio-motions.mjs';
import {dancesFor} from './dance-retarget.mjs';
import {inspectAudition,createProbe} from './audition.mjs';
import {openPuppet, CLIPS_2D} from './puppet.mjs';
import {openPartsRig} from './parts-rig.mjs';
import {openIdol} from './idol-turn.mjs';

const $=id=>document.getElementById(id);
let stage, stagePromise, active, ticker=0, revision=0, motionRevision=0, abort, helper;
let clips=[], drivers, motion, seconds=0, previous=0, playing=false, scrubbing=false, resumeAfterScrub=false;
let cancelArchive, installEvent, trial, selectedProbe, baseline, currentModelFile, revisedFile, viewingBase=false, viewDirection='0,0,1';
let findings=[], nextLocalFindings;
const currentView=()=>document.querySelector('[data-view][aria-pressed="true"]')?.dataset.view??viewDirection;
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const status=t=>{ $('status').textContent=t; };
const note=t=>{ $('motion-note').textContent=t; };
const setLoading=(value,text)=>{
  $('loading').hidden=!value;
  if(text)$('loading').lastElementChild.textContent=text;
  $('display').setAttribute('aria-busy',String(value));
};
const motionTime=()=>{ $('seek').value=String(seconds);$('time').value=seconds.toFixed(2)+' / '+(motion?.duration??0).toFixed(2)+' 秒'; };
function redraw(){ if(active){active.root.updateMatrixWorld(true);helper?.updateMatrixWorld(true);}stage?.invalidate(); }
function setPlaying(v) {
  playing=Boolean(v&&motion);previous=0;
  cancelAnimationFrame(ticker);ticker=playing?requestAnimationFrame(tick):0;
  $('play').textContent=playing?'暂停':seconds?'继续':'播放';
}
function sample(t) {
  if(!motion)return;
  seconds=Math.max(0,Math.min(t,motion.duration));motion.sample(seconds);motionTime();redraw();
}
function tick(now) {
  if(!playing||!motion)return;
  const dt=previous?Math.min((now-previous)/1000,.1)*Number($('speed').value):0;
  previous=now;
  let target=seconds+dt;
  if(target>=motion.duration){
    if($('loop').checked)target%=motion.duration;
    else{sample(motion.duration);setPlaying(false);return;}
  }
  sample(target);ticker=requestAnimationFrame(tick);
}
function clearMotion() {
  ++motionRevision;seconds=0;scrubbing=false;resumeAfterScrub=false;setPlaying(false);motion?.dispose();motion=undefined;selectedProbe=undefined;$('test-review').hidden=true;
  $('seek').max='1';$('seek').disabled=true;$('play').disabled=true;$('reset').disabled=true;motionTime();redraw();
}
function clearSkeleton() {
  if(helper){helper.removeFromParent();helper.dispose();helper=undefined;}
  $('show-skeleton').disabled=true;$('show-skeleton').checked=false;
}
function mountModel(model,name) {
  clearMotion();clearSkeleton();
  if(active){stage.remove(active.handle);active=undefined;}
  const handle=stage.load(model,name);
  active={...model,handle,name};
  $('surface-style').disabled=false;
  stage.style(handle,$('surface-style').value);
  trial=inspectAudition(model);
  findings=nextLocalFindings??[];nextLocalFindings=undefined;
  renderTrial();
  let count=0,meshCount=0,tri=0;
  const bones=new Set();
  model.root.traverse(o=>{
    if(o.isMesh){meshCount++;tri+=(o.geometry.index?.count??o.geometry.getAttribute('position')?.count??0)/3;}
    if(o.isSkinnedMesh&&o.geometry.getAttribute('skinWeight')){
      count++;for(const b of o.skeleton.bones)bones.add(b);
    }
  });
  $('stage-title').textContent=name;
  $('summary').textContent=`${stage.badge} · ${Math.floor(tri).toLocaleString('zh-CN')} 三角面 · ${bones.size?'已绑骨 '+bones.size+' 根':'未绑骨'}`;
  $('show-skeleton').disabled=!count;
  const names=model.animations?.filter(c=>Number.isFinite(c.duration)&&c.duration>0&&c.tracks.length)??[];
  if(model.format==='gltf'){
    drivers=names.map((clip,i)=>({label:clip.name||`动作 ${i+1}`,build:async()=>prepareGltfMotion(model.root,clip)}));
    setClipOptions(drivers);
    note(names.length?'拖动进度条可逐帧看肩、肘和手。':'这份 GLB 没有内嵌动作，可以旋转查看。');
  }
  setView('0,0,1');redraw();
}
function setClipOptions(items) {
  clips=items;$('clip').replaceChildren(...(items.length?items.map((c,i)=>new Option(c.label,String(i))):[new Option('暂无动作','')]));
  $('clip').disabled=!items.length;
  buildQuickActions(items);
}
function selectItem(index,autoplay=true){
  if(!clips[index])return;
  $('clip').value=String(index);
  selectClip(index,{autoplay});
}
function buildQuickActions(items){
  const box=$('quick-actions');
  const captured=items.some(c=>c.capture);
  const picks=items.map((c,index)=>({c,index})).filter(({c})=>captured?c.capture:c.dance);
  if(!picks.length)for(const [index,c] of items.slice(0,3).entries())if(!c.pose)picks.push({c,index});
  box.hidden=picks.length===0;box.replaceChildren();
  if(!picks.length)return;
  const label=document.createElement('span');label.textContent=picks.some(x=>x.c.dance)?'舞蹈':'快速试播';
  box.append(label);
  for(const {c,index} of picks){
    const b=document.createElement('button');b.type='button';b.dataset.quick=String(index);b.textContent=c.label;
    b.setAttribute('aria-pressed','false');b.addEventListener('click',()=>selectItem(index));box.append(b);
  }
}
async function selectClip(index,{autoplay=false}={}) {
  const c=clips[index];if(!c)return;
  clearMotion();
  const token=motionRevision;
  try{
    note('正在读取动作…');
    const controller=await c.build(()=>token===motionRevision);
    if(!controller)return;
    if(token!==motionRevision){controller.dispose();return;}
    motion=controller;
    if(!Number.isFinite(motion.duration)||motion.duration<=0)throw Error('动作没有有效的时间轴。');
    $('seek').max=String(motion.duration);$('seek').disabled=$('play').disabled=$('reset').disabled=false;
    if(c.capture)$('loop').checked=false;
    sample(0);selectedProbe=c.testId;$('test-review').hidden=!selectedProbe;
    note(c.hint || '拖动进度条可逐帧检查。');
    for(const b of document.querySelectorAll('[data-pose]'))b.setAttribute('aria-pressed',String(c.pose===b.dataset.pose));
    for(const b of document.querySelectorAll('[data-quick]'))b.setAttribute('aria-pressed',String(Number(b.dataset.quick)===index));
    if(c.pose){$('play').disabled=true;$('seek').disabled=true;}
    else if(autoplay)setPlaying(true);
  }catch(err){if(token===motionRevision){clearMotion();const msg=err?.message??'动作加载失败。';note(msg);status(msg);$('status').dataset.error='true';}}
}
const getStage=()=>stagePromise??=(openStage($('canvas')).then(s=>stage=s));
function showBuiltIn(key){
  for(const b of document.querySelectorAll('[data-demo]'))b.setAttribute('aria-pressed',String(b.dataset.demo===key));
  $('pose-buttons').hidden=!catalog[key]?.mmd||catalog[key]?.pack;
  for(const b of document.querySelectorAll('[data-pose]'))b.setAttribute('aria-pressed','false');
}
function start(text){
  const id=++revision;
  ++motionRevision;
  $('status').dataset.error='false';$('surface-style').disabled=true;
  abort?.abort();abort=new AbortController();
  cancelArchive?.();
  setPlaying(false);setLoading(true,text);status(text);
  document.querySelector('.transport').inert=true;$('quick-actions').inert=true;$('audition').inert=true;
  return id;
}
function done(id,msg,failed=false){
  if(id!==revision)return;
  setLoading(false);status(msg);$('status').dataset.error=String(failed);
  document.querySelector('.transport').inert=false;$('quick-actions').inert=false;$('audition').inert=false;$('surface-style').disabled=!active;

}
const mmdLib=()=>import('./mmd.mjs');
async function openGLB(file,demo,request,restore){
  const id=request??start('正在加载角色…');
  try{
    const [m]=await Promise.all([parseGLB(file),getStage()]);
    if(id!==revision){disposeRoot(m.root);return;}
    currentModelFile=demo?undefined:file;
    if(!demo){
      findings=[];
      nextLocalFindings=restore?.findings;
      viewingBase=!!restore?.base;
      if(!viewingBase)revisedFile=file;
    }
    mountModel(m,demo?.label??file.name);
    if(demo?.studio)setClipOptions(studioActions(m.root));
    setClipOptions([...clips,...dancesFor(demo?.key,m,abort.signal)]);
    refreshProbeButtons();
    showBuiltIn(demo?.key);
    if(restore?.view)setView(restore.view);
    const target=restore?.probe?installProbe(restore.probe):-1;
    if(target>=0){await selectClip(target);if(id===revision)sample(restore.seconds);}
    else if(demo&&clips.length)await selectClip(0,{autoplay:!reduced.matches});
    done(id,demo?'内置示例，支持动作试播。':trial.skinned?'已在本地打开。请从试镜报告选择可用测试。':'已在本地打开。这个文件没有可用蒙皮，不能进行骨骼试镜。');
  }catch(e){done(id,e?.message??'无法打开 GLB。',true);}
}
async function loadDemo(key='glb'){
  const asset=catalog[key];if(!asset)return;
  const id=start('正在加载内置角色…');
  const signal=abort.signal;
  try{
    const file=await readBuiltIn(asset.model,signal);
    if(id!==revision)return;
    if(!asset.mmd)return openGLB(file,{...asset,key},id);
    if(asset.pack){
      setLoading(true,'正在准备 Uka 的模型和动作…');
      const all=await extract(file,id);
      if(id!==revision)return;
      const model=all.find(f=>f.webkitRelativePath==='MS_Uka.pmx');
      if(!model)throw Error('内置 Uka 缺少 PMX，刷新后重试。');
      await openMmd(id,model,all,key);
    }else await openMmd(id,file,[file],key);
  }catch(e){done(id,e?.message??'无法打开演示角色。',true);}
}
async function inspectModelHeader(file) {
  if(file.size>85*1024*1024)throw Error('单个 PMX/PMD 最大 85 MB。');
  const b=new Uint8Array(await file.slice(0,20).arrayBuffer());const head=new TextDecoder().decode(b.slice(0,4));
  if(!((file.name.toLowerCase().endsWith('.pmx')&&head==='PMX ')||(file.name.toLowerCase().endsWith('.pmd')&&head.slice(0,3)==='Pmd')))
    throw Error('文件内容不是有效的 PMX／PMD 模型。');
}
async function inspectVmd(file) {
  if(file.size>32*1024*1024)throw Error('VMD 最大 32 MB。');
  const head=new TextDecoder().decode(await file.slice(0,30).arrayBuffer());
  if(!head.startsWith('Vocaloid Motion Data'))throw Error('文件内容不是有效的 VMD 动作。');
}
function mmdDriver(fileOrName,mesh,labels={}){
  const {label,hint,pose}=labels;
  return {label:label??fileOrName.name,hint:hint??'按模型里的骨骼和表情名称匹配。',pose,dance:labels.dance,build:async isCurrent=>{
    const signal=abort.signal;
    const file=typeof fileOrName==='string'?await readBuiltIn(fileOrName+'.vmd',signal):fileOrName;
    if(!isCurrent())return;
    await inspectVmd(file);
    const lib=await mmdLib();
    const clip=await lib.readVMD(file,mesh);
    if(!isCurrent())return;
    return lib.prepareMmdMotion(mesh,clip);
  }};
}
async function openMmd(id,file,files,builtin){
  try{
    const [lib]=await Promise.all([mmdLib(),getStage(),inspectModelHeader(file)]);
    if(id!==revision)return;
    const m=await lib.parseMMD(file,files);
    if(id!==revision){disposeRoot(m.root);return;}
    if(builtin==='uka')m.softLighting=true;
    currentModelFile=undefined;
    mountModel(m,catalog[builtin].label);
    showBuiltIn(builtin);
    drivers=builtin==='uka'?ukaMotions.flatMap(([key,label])=>{
      const vmd=files.find(f=>f.webkitRelativePath==='motion/'+key+'.vmd');
      return vmd?[mmdDriver(vmd,m.mesh,{label,hint:'MMDAgent-EX 原版 VMD · CC BY 4.0'})]:[];
    }):[...demoMotions.map(([key,label])=>mmdDriver(key,m.mesh,{label,hint:'内置 VMD · CC0'})),
      ...dances.map(([key,label])=>mmdDriver(key,m.mesh,{label,hint:'原创 VMD 舞蹈 · CC0',dance:true})),
      ...poses.map(([key,label])=>mmdDriver(key,m.mesh,{label,hint:'内置定格姿势 · CC0',pose:key}))];
    setClipOptions([...drivers,...dancesFor(builtin,m,abort.signal)]);refreshProbeButtons();
    if(clips.length)await selectClip(0,{autoplay:Boolean(builtin&&!reduced.matches)});
    else note('这份内置角色没有可播放动作。');
    done(id,m.warnings.length?`模型已打开；部分贴图缺失：${m.warnings.slice(0,3).join('、')}`:
      (builtin==='uka'?'Uka · 原版模型与动作已就绪。':'内置 PMX，动作和姿势无需上传。'));
  }catch(e){done(id,e?.message??'无法打开 MMD 模型。',true);}
}
function extract(file,id) {
  return new Promise((resolve,reject)=>{
    const w=new Worker(new URL('./zip-worker.mjs',import.meta.url),{type:'module'});
    const cancel=()=>{clearTimeout(timeout);close();resolve([]);};
    const close=()=>{w.terminate();if(cancelArchive===cancel)cancelArchive=undefined;};
    cancelArchive=cancel;
    const timeout=setTimeout(()=>{close();reject(Error('内置资源解压超时，请重试。'));},25000);
    w.onerror=()=>{clearTimeout(timeout);close();reject(Error('无法打开 ZIP 解压组件。'));};
    w.onmessage=({data})=>{
      clearTimeout(timeout);close();if(id!==revision)return resolve([]);
      if(!data.ok)return reject(Error(data.error));
      for(const x of data.files)Object.defineProperty(x.file,'webkitRelativePath',{value:x.relativePath});
      resolve(data.files.map(x=>x.file));
    };
    w.postMessage(file);
  });
}
function setView(value){
  if(!stage)return;
  viewDirection=value;stage.view(value.split(',').map(Number));
  for(const b of document.querySelectorAll('[data-view]'))b.setAttribute('aria-pressed',String(b.dataset.view===value));
}
for(const b of document.querySelectorAll('[data-view]'))b.addEventListener('click',()=>setView(b.dataset.view));
$('show-skeleton').addEventListener('change',()=>{
  if(!active)return;
  if($('show-skeleton').checked){helper=new SkeletonHelper(active.root);helper.material.depthTest=false;helper.renderOrder=99;stage.layer(helper);}
  else{helper?.removeFromParent();helper?.dispose();helper=undefined;}
  redraw();
});
for(const b of document.querySelectorAll('[data-demo]'))b.addEventListener('click',()=>loadDemo(b.dataset.demo));
for(const b of document.querySelectorAll('[data-pose]'))b.addEventListener('click',()=>{
  const i=clips.findIndex(c=>c.pose===b.dataset.pose);if(i<0)return;
  $('clip').value=String(i);selectClip(i);
});
$('play').addEventListener('click',()=>{if(!playing&&motion&&seconds>=motion.duration)sample(0);setPlaying(!playing);});
$('reset').addEventListener('click',()=>{const i=Number($('clip').value);selectClip(i);});
$('clip').addEventListener('change',()=>selectClip(Number($('clip').value),{autoplay:true}));
$('seek').addEventListener('pointerdown',()=>{scrubbing=true;resumeAfterScrub=playing;setPlaying(false);});
$('seek').addEventListener('input',()=>{if(!scrubbing)setPlaying(false);sample(Number($('seek').value));});
window.addEventListener('pointerup',()=>{if(!scrubbing)return;scrubbing=false;if(resumeAfterScrub)setPlaying(true);});
window.addEventListener('pointercancel',()=>{scrubbing=false;resumeAfterScrub=false;});
document.addEventListener('keydown',e=>{
  if(mode2||e.code!=='Space'||e.repeat||e.altKey||e.metaKey||e.ctrlKey||$('play').disabled)return;
  if(e.target.closest('button,input,select,textarea,a,summary,[contenteditable]')||document.querySelector('.transport').inert)return;
  e.preventDefault();$('play').click();
});
document.addEventListener('visibilitychange',()=>{if(document.hidden)setPlaying(false);});
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installEvent=e;});
$('install').addEventListener('click',async()=>{
  if(installEvent){const e=installEvent;installEvent=undefined;await e.prompt();}
  else{const help=$('install-help');help.hidden=!help.hidden;$('install').setAttribute('aria-expanded',String(!help.hidden));if(!help.hidden)help.open=true;}
});
function installProbe(id){
  const prior=clips.findIndex(x=>x.testId===id);if(prior>=0)return prior;
  const p=trial.probes.find(x=>x.id===id&&x.ready);if(!p)return -1;
  const a=trial, root=active.root;
  setClipOptions([...clips,{label:'试镜 · '+p.label,hint:p.hint,testId:p.id,build:async()=>createProbe(a,p.id,root)}]);
  return clips.length-1;
}
function refreshProbeButtons(){
  const box=$('probe-list');box.replaceChildren();
  for(const p of trial.probes){
    const b=document.createElement('button');b.type='button';b.disabled=!p.ready;
    b.textContent=p.label+(p.ready?'':' · 不可运行');
    b.title=p.ready?p.hint:'未找到完整且可确认的蒙皮关节。';
    b.addEventListener('click',()=>{const i=installProbe(p.id);if(i>=0)selectItem(i,!reduced.matches);});
    box.append(b);
  }
}
function showFindings(){
  const n=$('test-findings');n.replaceChildren();
  for(const f of findings){
    const b=document.createElement('button');
    b.type='button';b.textContent=`${f.ok?'人工通过':'待复验'} · ${f.label} · ${f.seconds.toFixed(2)} 秒（${f.frame} 帧）${f.note?' · '+f.note:''}`;
    b.addEventListener('click',async()=>{
      const token=revision,i=installProbe(f.probe);
      if(i<0)return;
      $('clip').value=String(i);await selectClip(i);
      if(token===revision){setView(f.view);sample(f.seconds);}
    });n.append(b);
  }
}
function renderTrial(){
  const a=trial;
  $('audition').hidden=false;
  $('test-caption').textContent=a.skinned?'结构检查 · 不代替目检':'静态网格';
  const counts=a.skinned?(`蒙皮网格 ${a.skinned} · 有权重骨骼 ${a.weightedBones}/${a.boneCount} · 可识别手指 ${a.fingers}/10`):'没有可用蒙皮骨架。只能预览；到绑骨软件处理后再回来复验。';
  const health=a.invalid||a.unweighted?` · 异常权重/索引 ${a.invalid}，无权重顶点 ${a.unweighted}`:'';
  $('audition-facts').textContent=counts+health+(a.expressions?` · 有 ${a.expressions} 个形变通道（不代表支持口型）`:' · 未检出形变口型');
  $('remember-report').disabled=!currentModelFile||viewingBase;
  $('compare-version').hidden=!baseline||!revisedFile||baseline.file===revisedFile||!currentModelFile;
  $('compare-version').textContent=viewingBase?'看复验版本':'看基线原件';
  $('comparison').hidden=!baseline||!currentModelFile;
  $('comparison').textContent=baseline&&currentModelFile?`基线：${baseline.file.name} · 当前：${currentModelFile.name}；可切换并沿用同一试镜动作、时刻与固定视向。手动旋转的角度不保留。`:'';
  refreshProbeButtons();showFindings();
}
async function importLocal(file){
  if(!file)return;
  if(!/\.(glb|vrm)$/i.test(file.name)){status('请拖入自包含的 .glb 或 .vrm 文件。');$('status').dataset.error='true';return;}
  await openGLB(file);
}
$('local-model').addEventListener('change',e=>{const f=e.target.files[0];e.target.value='';importLocal(f);});
for(const el of [$('drop-model'),$('display')]){
  el.addEventListener('dragover',e=>{if(e.dataTransfer.types.includes('Files')){e.preventDefault();$('drop-model').dataset.over='true';}});
  el.addEventListener('dragleave',e=>{if(!el.contains(e.relatedTarget))delete $('drop-model').dataset.over;});
  el.addEventListener('drop',e=>{e.preventDefault();delete $('drop-model').dataset.over;importLocal(e.dataTransfer.files[0]);});
}
$('surface-style').addEventListener('change',()=>{if(active)stage.style(active.handle,$('surface-style').value);});
for(const [button,ok] of [['test-ok',true],['test-bad',false]])$(button).addEventListener('click',()=>{
  if(!selectedProbe)return;
  setPlaying(false);
  const p=trial.probes.find(p=>p.id===selectedProbe);
  findings.push({probe:p.id,label:p.label,seconds,frame:Math.round(seconds*30),view:currentView(),note:$('test-note').value.trim(),ok});
  $('test-note').value='';showFindings();
});
$('remember-report').addEventListener('click',()=>{
  if(!currentModelFile)return;
  baseline={file:currentModelFile,findings:findings.slice()}; revisedFile=currentModelFile;
  renderTrial();status('已保留当前版本作为基线。导入修改后的文件即可复验。');
});
$('compare-version').addEventListener('click',async()=>{
  if(!baseline||!revisedFile)return;
  let next;
  if(viewingBase){baseline.findings=findings.slice();next={file:revisedFile,findings:baseline.edited??[],base:false};}
  else{baseline.edited=findings.slice();next={...baseline,base:true};}
  const current={view:currentView(),probe:selectedProbe,seconds};
  if(current.probe)baseline.playback=current;
  await openGLB(next.file,undefined,undefined,{...next,...(current.probe?current:baseline.playback??current)});
});

const puppet=openPuppet($('puppet'));
$('puppet-bones').addEventListener('click',e=>{
  const b=e.currentTarget, next=b.getAttribute('aria-pressed')!=='true';
  b.setAttribute('aria-pressed',String(next));
  b.textContent=next?'隐藏骨骼':'显示骨骼';
  puppet.showBones(next);
});
let mode2=false,p2=0,t2=0,start2=0;
const slider2=$('seek-2d'),clip2=$('clip-2d'),play2=$('play-2d');
const duration2=()=>CLIPS_2D.find(c=>c[0]===clip2.value)[2];
const draw2=()=>{slider2.value=String(t2);$('time-2d').value=t2.toFixed(2)+' 秒';puppet.sample(clip2.value,t2);};
function pause2(){cancelAnimationFrame(p2);p2=0;play2.textContent='播放';}
function tick2(n){
  if(!start2)start2=n-t2*1000;
  t2=Math.min(duration2(),(n-start2)/1000);draw2();
  if(t2>=duration2())pause2();else p2=requestAnimationFrame(tick2);
}
play2.addEventListener('click',()=>{
  if(p2){pause2();return;}if(t2>=duration2())t2=0;
  start2=0;play2.textContent='暂停';p2=requestAnimationFrame(tick2);
});
clip2.addEventListener('change',()=>{pause2();t2=0;slider2.max=String(duration2());draw2();});
slider2.addEventListener('input',()=>{pause2();t2=Number(slider2.value);draw2();});
let partsRig,idol;
function switchActor(actor){
  pause2();partsRig?.stop();idol?.stop();
  for(const role of ['qingyuan','northbound','aster']){
    const active=role===actor;
    $(role+'-stage').hidden=!active;$(role+'-info').hidden=!active;
    $('show-'+role).setAttribute('aria-pressed',String(active));
  }
  if(actor==='northbound'&&!partsRig)partsRig=openPartsRig($('northbound-stage'),$('parts-status'));
  if(actor==='aster'&&!idol)idol=openIdol($('aster-stage'));
}
for(const role of ['qingyuan','northbound','aster'])$('show-'+role).addEventListener('click',()=>switchActor(role));
function switchMode(next){
  mode2=next;setPlaying(false);pause2();partsRig?.stop();idol?.stop();
  $('workspace-2d').hidden=!next;$('workspace-3d').hidden=next;
  $('mode-2d').setAttribute('aria-pressed',String(next));$('mode-3d').setAttribute('aria-pressed',String(!next));
  if(next)draw2();else requestAnimationFrame(()=>stage?.invalidate());
}
$('mode-2d').addEventListener('click',()=>switchMode(true));$('mode-3d').addEventListener('click',()=>switchMode(false));
document.addEventListener('visibilitychange',()=>{if(document.hidden){pause2();partsRig?.stop();idol?.stop();}});

const signal=()=>{const online=navigator.onLine;$('network').textContent=online?'在线':'离线可用';$('network').dataset.offline=String(!online);};
window.addEventListener('online',signal);window.addEventListener('offline',signal);signal();
if('serviceWorker' in navigator){
  const sw=navigator.serviceWorker, release=document.querySelector('meta[name=workbench-release]').content;
  const initial=sw.controller;
  sw.addEventListener('controllerchange',()=>{
    if(initial&&sw.controller&&sw.controller!==initial)location.reload();
  },{once:true});
  sw.register('./sw.js?release='+release,{updateViaCache:'none'}).catch(()=>{$('network').textContent='离线缓存未启用';});
}
loadDemo('guide');
