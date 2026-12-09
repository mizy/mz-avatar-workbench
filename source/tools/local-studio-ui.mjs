
// This module is appended only to the private loopback overlay.
import {Box3,Vector3} from 'three';
import {handActions,handFrames,applyPalmRest} from './hand-actions.mjs';
const cast = $('private-cast'), voiceAudio = $('private-audio');
const handViews=$('private-hand-views');
const faceButton=$('private-hand-face');
let selectedHand=null, showBack=false;
const handButtons=()=>handViews.querySelectorAll('[data-hand]');
function updateHandButtons(){
  handButtons().forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.hand===selectedHand)));
  faceButton.disabled=!selectedHand;faceButton.setAttribute('aria-pressed',String(showBack));
  faceButton.textContent=showBack?'当前：手背':'当前：掌面';
}
function frameSelectedHand(){
  const h=handFrames(active.root,cast.value,false,true).find(v=>v.side===selectedHand);
  if(!h)return;
  const points=h.bones.map(b=>b.getWorldPosition(new Vector3()));
  if(!h.segments.length){
    const reach=points[0].distanceTo(points[1]);
    points[0].lerp(points[1],.62);
    points.push(points[1].clone().addScaledVector(h.forward,reach*.65));
  }
  const box=new Box3().setFromPoints(points);
  const extent=box.getSize(new Vector3()).length();
  box.expandByScalar(extent*.42);
  const dir=h.palm.clone().multiplyScalar(showBack?-1:.60)
      .add(new Vector3(0,showBack?0:-.66,showBack?.26:1)).normalize();
  stage.frameHand?.(box,dir.toArray());
}
for(const b of handButtons())b.addEventListener('click',()=>{
  if(!active||!stage)return;
  if(b.dataset.hand==='reset'){
    selectedHand=null;showBack=false;
    stage.resetFrame?.();setView('0,0,1');
  }else{
    selectedHand=b.dataset.hand;showBack=false;frameSelectedHand();
  }
  updateHandButtons();
});
faceButton.addEventListener('click',()=>{
  if(!active||!stage||!selectedHand)return;
  showBack=!showBack;frameSelectedHand();updateHandButtons();
});
updateHandButtons();

let voiceFrame = 0, mouth = [], mouthValues, privateItems;
const mouthTick = () => {
  const t = voiceAudio.currentTime * 50;
  const i = Math.floor(t), x = t-i;
  const v = mouthValues[i] ?? 0, next = mouthValues[i+1] ?? 0;
  for (const [mesh, index, original] of mouth)
    mesh.morphTargetInfluences[index] = Math.max(original,.72*(v+(next-v)*x));
  redraw(); voiceFrame = requestAnimationFrame(mouthTick);
};
const neutralMouth = () => {
  cancelAnimationFrame(voiceFrame);
  for(const [mesh,index,original] of mouth) mesh.morphTargetInfluences[index] = original;
  redraw();
};
function stopPrivateSpeech() {
  if(!voiceAudio.paused) voiceAudio.pause();
  neutralMouth(); mouth=[];
}
function upperBodyActions(root) {
  let head;
  root.traverse(o=>{ if(o.isBone && o.name.toLowerCase()==='head')head=o; });
  if(!head)return [];
  return [['轻微待机',2.7,.035,.025],['点头',1.67,.16,.0],['左右观察',2.8,.045,.22]].map(([label,duration,pitch,yaw])=>({
    label,hint:'上半身角色 · 只驱动已有骨骼',build:async()=>{
      const rest=head.quaternion.clone();
      return {duration,sample(t){
        const envelope=Math.sin(Math.PI*Math.min(1,t/duration))**2;
        head.quaternion.copy(rest);
        head.rotateX(pitch*Math.sin(2*Math.PI*t/duration)*envelope);
        head.rotateY(yaw*Math.sin(2*Math.PI*t/duration)*envelope);
      },dispose(){head.quaternion.copy(rest);}};
    }
  }));
}
const assetUrl = (item,path) => './private-studio/'+item.key+'/'+path.split('/').map(encodeURIComponent).join('/');
async function loadPrivate(item) {
  const id=start('正在读取本机角色…');
  cast.value=item.key;
  handViews.hidden=true;selectedHand=null;showBack=false;updateHandButtons();
  $('private-hand-summary').textContent=item.handNote??'';
  try {
    const signal=abort.signal;
    const files=await Promise.all(item.files.map(async path=>{
      const response=await fetch(assetUrl(item,path),{signal,cache:'no-store'});
      if(!response.ok)throw Error('本机角色的文件没有读取成功。');
      const file=new File([await response.blob()],path.split('/').at(-1));
      Object.defineProperty(file,'webkitRelativePath',{value:path});
      return file;
    }));
    if(id!==revision)return;
    if(item.mmd)await openMmd(id,files[0],files,undefined,item.label,item.handActions);
    else await openGLB(files[0],{...item,private:true},id);
    if(id===revision && active?.name===item.label)handViews.hidden=!item.handActions?.length;
  }catch(error){done(id,error.message,true);}
}
const localCastReady=fetch('./private-studio/catalog.json',{cache:'no-store'}).then(r=>{
  if(!r.ok)throw Error('本机角色目录无法读取。');
  return r.json();
}).then(items=>{
  privateItems=items;
  cast.append(...items.map(item=>new Option(item.label+' · '+(item.digits?(item.level==='upper'?'上半身 · 手指可试':'全身 · 手指可试'):item.level==='full'?'全身 · 仅腕掌':item.level==='mmd'?'MMD 原模':item.level==='voxel'?'体素原模':'上半身动作'),item.key)));
}).catch(e=>status(e.message));
cast.addEventListener('change',()=>{const item=privateItems?.find(x=>x.key===cast.value);if(item)loadPrivate(item);});
voiceAudio.addEventListener('pause',neutralMouth);
voiceAudio.addEventListener('ended',neutralMouth);
voiceAudio.addEventListener('play',()=>{
  if(!mouth.length||!mouthValues)return;
  setPlaying(false);cancelAnimationFrame(voiceFrame);voiceFrame=requestAnimationFrame(mouthTick);
});
$('private-speech').addEventListener('click',async()=>{
  const button=$('private-speech');button.disabled=true;
  try{
    await localCastReady;
    const current=privateItems?.find(x=>x.key===cast.value);
    const item=current?.level==='mmd'||current?.level==='voxel'?privateItems?.find(x=>x.key==='studio-voice'):current??privateItems?.[0];
    if(!item)throw Error('缺少配音角色。');
    if(cast.value!==item.key||active?.name!==item.label)await loadPrivate(item);
    if(cast.value!==item.key||active?.name!==item.label)return;
    setPlaying(false);
    voiceAudio.pause();neutralMouth();mouth=[];
    active.root.traverse(mesh=>{
      const n=mesh.morphTargetDictionary?.aa;
      if(Number.isInteger(n)&&mesh.morphTargetInfluences)mouth.push([mesh,n,mesh.morphTargetInfluences[n]]);
    });
    const response=await fetch('./private-studio/mouth.json',{cache:'no-store'});
    if(!response.ok)throw Error('无法读取配音数据。');
    mouthValues=await response.json();
    if(cast.value!==item.key)return;
    voiceAudio.hidden=false;
    if(!voiceAudio.src)voiceAudio.src='./private-studio/narration.wav';
    else voiceAudio.currentTime=0;
    $('private-caption').textContent='先把模型转到侧面，再看抬手的时候，袖口有没有碰到身体。';
    await voiceAudio.play();
    if(!mouth.length){
      const gesture=clips.findIndex(c=>c.label==='点头');
      if(gesture>=0){$('loop').checked=false;selectItem(gesture);}
    }
  }catch(error){status(error.message||'配音无法播放。');}
  finally{button.disabled=false;}
});
