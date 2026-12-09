
// This module is appended only to the private loopback overlay.
import {Box3,Vector3} from 'three';
const cast = $('private-cast'), voiceAudio = $('private-audio');
const handViews=$('private-hand-views');
for(const b of handViews.querySelectorAll('[data-hand]'))b.addEventListener('click',()=>{
  if(!active || !stage)return;
  const side=b.dataset.hand;
  if(side==='reset'){stage.resetFrame?.();setView('0,0,1');return;}
  const chain=[];
  active.root.updateMatrixWorld(true);
  active.root.traverse(n=>{
    if(n.isBone&&(n.name==='Hand'+side||new RegExp('^(Thumb|Index|Middle|Ring|Pinky)[123]'+side+'$').test(n.name)))
      chain.push(n.getWorldPosition(new Vector3()));
  });
  if(chain.length!==16)return;
  const box=new Box3().setFromPoints(chain);
  const extent=box.getSize(new Vector3()).length();
  box.expandByScalar(extent*.30);
  stage.frameHand?.(box,[side==='L'?.44:-.44,.16,1]);
  handViews.querySelectorAll('[data-hand]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));
});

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
function fingerActions(root,assetKey) {
  const digits=new Map();
  root.traverse(o=>{if(o.isBone && /^(Thumb|Index|Middle|Ring|Pinky)[123][LR]$/.test(o.name))digits.set(o.name,o);});
  if(digits.size!==30)return [];
  const duration=5;
  const navy=assetKey==='studio-navy';
  // Thumb opposition is mirrored from the actual palm and bone axes.
  const towardCenter=new Map();
  if(navy)for(const side of ['L','R']){
    const palm=digits.get('Middle1'+side).getWorldPosition(new Vector3());
    for(const finger of ['Thumb','Index','Ring','Pinky']){
      const b=digits.get(finger+'1'+side), center=palm.clone().sub(b.getWorldPosition(new Vector3()));
      const axis=new Vector3(1,0,0).applyQuaternion(b.getWorldQuaternion(b.quaternion.clone()));
      towardCenter.set(b.name,-Math.sign(axis.dot(center)));
    }
  }
  const saturate=n=>Math.max(0,Math.min(1,n));
  const smooth=n=>{const t=saturate(n);return t*t*(3-2*t);};
  const pulse=(t,a,b,c,d)=>smooth((t-a)/(b-a))*(1-smooth((t-c)/(d-c)));
  return [{label:'手指检查 · 张合与分指',hint:'先双手半握，再单独弯食指；检查相邻手指、袖口有没有被一起拖动。',
    build:async()=>{
      const rest=[...digits].map(([name,b])=>({name,b,q:b.quaternion.clone()}));
      return {duration,sample(t) {
        const grip=pulse(t,.35,1.25,1.9,2.6), index=pulse(t,2.8,3.35,3.8,4.65);
        for(const {name,b,q} of rest){
          const segment=Number(name.at(-2));
          const w=name.startsWith('Thumb')?.33:1;
          const thumb=name.startsWith('Thumb');
          const flex=(navy?(thumb?[.18,.34,.28]:[.38,.60,.46])[segment-1]:[.4,.68,.48][segment-1]*w)*grip;
          b.quaternion.copy(q);
          if(navy&&segment===1)b.rotateZ((towardCenter.get(name)??0)*(thumb?.27:.045)*grip);
          b.rotateX(-flex-(name.startsWith('Index')?(navy?[.28,.58,.42][segment-1]:.64)*index:0));
        }
      },dispose(){for(const {b,q} of rest)b.quaternion.copy(q);}};
    }}];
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
  handViews.hidden=true;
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
    if(item.mmd)await openMmd(id,files[0],files,undefined,item.label);
    else await openGLB(files[0],{...item,private:true},id);
    if(id===revision && active?.name===item.label)handViews.hidden=!item.digits;
  }catch(error){done(id,error.message,true);}
}
const localCastReady=fetch('./private-studio/catalog.json',{cache:'no-store'}).then(r=>{
  if(!r.ok)throw Error('本机角色目录无法读取。');
  return r.json();
}).then(items=>{
  privateItems=items;
  cast.append(...items.map(item=>new Option(item.label+' · '+(item.digits?'全身 · 手指可试':item.level==='full'?'全身 · 仅腕掌':item.level==='mmd'?'MMD 原模':item.level==='voxel'?'体素原模':'上半身动作'),item.key)));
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
