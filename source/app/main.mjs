import { SkeletonHelper } from 'three';
import { openStage, disposeRoot } from './stage.mjs';
import { parseGLB, prepareGltfMotion } from './glb.mjs';
import {catalog,motions as demoMotions,poses,readBuiltIn} from './library.mjs';

const $=id=>document.getElementById(id);
let stage, stagePromise, active, ticker=0, revision=0, motionRevision=0, abort, helper;
let clips=[], drivers, motion, seconds=0, previous=0, playing=false;
let mmdFiles=[], mmdModels=[], mmdCurrent, cancelArchive, installEvent;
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
  ++motionRevision;seconds=0;setPlaying(false);motion?.dispose();motion=undefined;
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
    sample(0);note(c.hint || '拖动进度条可逐帧检查。');
    for(const b of document.querySelectorAll('[data-pose]'))b.setAttribute('aria-pressed',String(c.pose===b.dataset.pose));
    if(c.pose){$('play').disabled=true;$('seek').disabled=true;}
    else if(autoplay)setPlaying(true);
  }catch(err){if(token===motionRevision){clearMotion();const msg=err?.message??'动作加载失败。';note(msg);status(msg);$('status').dataset.error='true';}}
}
const getStage=()=>stagePromise??=(openStage($('canvas')).then(s=>stage=s));
function showBuiltIn(key){
  for(const b of document.querySelectorAll('[data-demo]'))b.setAttribute('aria-pressed',String(b.dataset.demo===key));
  $('pose-buttons').hidden=!catalog[key]?.mmd;
  for(const b of document.querySelectorAll('[data-pose]'))b.setAttribute('aria-pressed','false');
}
function start(text){
  const id=++revision;
  $('status').dataset.error='false';
  abort?.abort();abort=new AbortController();
  cancelArchive?.();
  clearMotion();setClipOptions([]);setLoading(true,text);status(text);
  $('vmd').disabled=true;showBuiltIn(undefined);return id;
}
function done(id,msg,failed=false){if(id===revision){setLoading(false);status(msg);$('status').dataset.error=String(failed);}}
const mmdLib=()=>import('./mmd.mjs');
async function openGLB(file,demo,request){
  const id=request??start('正在读取本机 GLB…');
  try{
    const [m]=await Promise.all([parseGLB(file),getStage()]);
    if(id!==revision){disposeRoot(m.root);return;}
    mmdCurrent=undefined;mmdFiles=[];mmdModels=[];$('mmd-model-row').hidden=true;
    mountModel(m,demo?.label??file.name);
    if(demo)showBuiltIn(demo.key);
    if(clips.length)await selectClip(0,{autoplay:Boolean(demo&&!reduced.matches)});
    done(id,demo?'内置示例，支持动作试播。':'本机 GLB 已打开，不上传。');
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
    await openMmd(id,file,[file],key);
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
  return {label:label??fileOrName.name,hint:hint??'按模型里的骨骼和表情名称匹配。',pose,build:async isCurrent=>{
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
    mountModel(m,builtin?catalog[builtin].label:file.name);mmdCurrent=m.mesh;$('vmd').disabled=false;
    if(builtin)showBuiltIn(builtin);
    drivers=builtin?[...demoMotions.map(([key,label])=>mmdDriver(key,m.mesh,{label,hint:'内置 VMD · CC0'})),
      ...poses.map(([key,label])=>mmdDriver(key,m.mesh,{label,hint:'内置定格姿势 · CC0',pose:key}))]:lib.motionFiles(files).map(f=>mmdDriver(f,m.mesh));
    setClipOptions(drivers);
    if(clips.length)await selectClip(0,{autoplay:Boolean(builtin&&!reduced.matches)});
    else note('请添加与当前角色匹配的 VMD。');
    done(id,m.warnings.length?`模型已打开；部分贴图缺失：${m.warnings.slice(0,3).join('、')}`:(builtin?'内置 PMX，动作和姿势无需上传。':'MMD 已打开。模型和贴图均在本机读取。'));
  }catch(e){done(id,e?.message??'无法打开 MMD 模型。',true);}
}
function extract(file,id) {
  return new Promise((resolve,reject)=>{
    const w=new Worker(new URL('./zip-worker.mjs',import.meta.url),{type:'module'});
    const cancel=()=>{clearTimeout(timeout);close();resolve([]);};
    const close=()=>{w.terminate();if(cancelArchive===cancel)cancelArchive=undefined;};
    cancelArchive=cancel;
    const timeout=setTimeout(()=>{close();reject(Error('解压超时，请把模型和动作单独从文件夹导入。'));},25000);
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
async function openFiles({files,archive}){
  const id=start(archive?'正在本机检查并解压 ZIP…':'正在读取 MMD 文件…');
  try{
    const [lib,safe]=await Promise.all([mmdLib(),import('./zip.mjs')]);
    if(id!==revision)return;
    const all=archive?await extract(archive,id):safe.checkLocalFiles(files);
    if(id!==revision)return;
    const picked=lib.modelFiles(all);
    if(!picked.length)throw Error('没有找到 PMX／PMD。请选择模型文件或包含模型的 ZIP／文件夹。');
    mmdFiles=all;mmdModels=picked;
    $('mmd-model').replaceChildren(...picked.map((f,i)=>new Option(f.webkitRelativePath||f.name,String(i))));
    $('mmd-model-row').hidden=picked.length<2;
    await openMmd(id,picked[0],all);
  }catch(e){done(id,e?.message??'文件无法读取。',true);}
}
function setView(value){
  if(!stage)return;
  stage.view(value.split(',').map(Number));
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
$('seek').addEventListener('input',()=>{setPlaying(false);sample(Number($('seek').value));});
$('glb').addEventListener('change',({target})=>{ const f=target.files[0];if(f)openGLB(f);target.value=''; });
$('folder').addEventListener('change',({target})=>{const f=[...target.files];if(f.length)openFiles({files:f});target.value='';});
$('package').addEventListener('change',({target})=>{const f=target.files[0];if(f)openFiles(f.name.toLowerCase().endsWith('.zip')?{archive:f}:{files:[f]});target.value='';});
$('mmd-model').addEventListener('change',()=>{const f=mmdModels[$('mmd-model').value];if(f)openMmd(start('正在切换 MMD 模型…'),f,mmdFiles);});
$('vmd').addEventListener('change',({target})=>{
  const f=target.files[0];target.value='';
  if(!f||!mmdCurrent||active?.mesh!==mmdCurrent)return;
  drivers=[...clips,mmdDriver(f,mmdCurrent)];setClipOptions(drivers);
  $('clip').value=String(drivers.length-1);selectClip(drivers.length-1,{autoplay:true});
});
document.addEventListener('visibilitychange',()=>{if(document.hidden)setPlaying(false);});
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installEvent=e;});
$('install').addEventListener('click',async()=>{
  if(installEvent){const e=installEvent;installEvent=undefined;await e.prompt();}
  else{const help=$('install-help');help.hidden=!help.hidden;$('install').setAttribute('aria-expanded',String(!help.hidden));if(!help.hidden)help.open=true;}
});
const signal=()=>{const online=navigator.onLine;$('network').textContent=online?'在线':'离线可用';$('network').dataset.offline=String(!online);};
window.addEventListener('online',signal);window.addEventListener('offline',signal);signal();
if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{$('network').textContent='离线缓存未启用';});
loadDemo();
