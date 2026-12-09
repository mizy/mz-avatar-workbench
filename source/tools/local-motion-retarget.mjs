// Real external source clips; contains no copied character geometry from the motion pack.
import {AnimationMixer, LoopOnce, Quaternion, Vector3} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {handFrames} from './hand-actions.mjs';

const files=[
  ['Idle_relaxed','自然待机'],
  ['Idle_talking','交谈待机'],
  ['Action_interact','伸手互动']
];
const motionUrl=name=>new URL('../private-studio/motion-library/'+name+'.glb',import.meta.url);
const fromNodes=(root)=>{const m={};root.traverse(o=>{if(o.name)m[o.name]=o});return m;};
const wq=o=>o.getWorldQuaternion(new Quaternion());
const depth=o=>{let i=0;while(o.parent){o=o.parent;i++;}return i;};
const names=[['Pelvis','pelvis'],['Spine','spine_01'],['Chest','spine_03'],['Head','Head']];
for(const side of ['L','R']){
  for(const [to,from] of [['Clavicle','clavicle'],['UpperArm','upperarm'],['Forearm','lowerarm'],
    ['Hand','hand'],['Thigh','thigh'],['Shin','calf'],['Foot','foot']])names.push([to+side,from+'_'+side.toLowerCase()]);
  for(const digit of ['Thumb','Index','Middle','Ring','Pinky'])
    for(const i of [1,2,3])names.push([digit+i+side,digit.toLowerCase()+'_0'+i+'_'+side.toLowerCase()]);
}
const fetchMotion=async (name,signal)=>{
  const r=await fetch(motionUrl(name),{signal,cache:'no-store'});
  if(!r.ok)throw Error('本机动作文件读取失败。');
  const data=await new GLTFLoader().parseAsync(await r.arrayBuffer(),'');
  const clip=data.animations.find(a=>a.name===name);
  if(!clip)throw Error('动作文件与名称不一致。');
  const mixer=new AnimationMixer(data.scene);mixer.clipAction(clip).setLoop(LoopOnce,0).play().clampWhenFinished=true;
  return {root:data.scene,nodes:fromNodes(data.scene),clip,mixer};
};
export function localImportedActions(target,signal,assetKey){
 return files.map(([source,label])=>({label,hint:'Quaternius Universal Animation Library · CC0 · 匹配实际骨骼，保留原始动作节奏。',build:async current=>{
  const clip=await fetchMotion(source,signal);
  if(!current()){clip.mixer.stopAllAction();return;}
  // Use the source's standing first key as its neutral, not the exported T pose.
  // This preserves the target's measured rest pose and prevents the arms dropping through its coat.
  clip.mixer.setTime(0);clip.root.updateMatrixWorld(true);target.updateMatrixWorld(true);
  const dst=fromNodes(target);
  const align=wq(target).multiply(wq(clip.root).invert());
  // Match the source's relaxed arm directions without driving a short, clothed
  // character into an adult's hips. The rotation envelope is anatomical, not a keyframe.
  const neutral=new Map();
  const pos=o=>o.getWorldPosition(new Vector3());
  for(const side of ['L','R']){
    const s=side.toLowerCase();
    for(const [b,end,a,aEnd,cap] of [
        ['UpperArm','Forearm','upperarm','lowerarm',.23],
        ['Forearm','Hand','lowerarm','hand',.28]]){
      const u=dst[b+side],v=dst[end+side],from=clip.nodes[a+'_'+s],to=clip.nodes[aEnd+'_'+s];
      if(!u||!v||!from||!to)continue;
      const ua=pos(v).sub(pos(u)).normalize(), ub=pos(to).sub(pos(from)).applyQuaternion(align).normalize();
      if(ub.y>=ua.y||Math.sign(ua.x)!==Math.sign(ub.x)&&Math.abs(ub.x)>.18)continue;
      const k=new Quaternion().setFromUnitVectors(ua,ub);
      const q=new Quaternion().slerp(k,Math.min(.55,cap/Math.max(k.angleTo(new Quaternion()),1e-5)));
      neutral.set(b+side,q);
      if(b==='Forearm'){
        neutral.set('Hand'+side,q);
        for(const [name] of names)if(name.endsWith(side)&&/^(Thumb|Index|Middle|Ring|Pinky)/.test(name))neutral.set(name,q);
      }
    }
  }
  // Reach moves the wrist and body with the CC0 performance, but digit
  // tracks cannot share world-space axes between unlike skin rigs.

  const srcHands=handFrames(clip.root,undefined,true);
  const dstHands=handFrames(target,assetKey);
  const digitFrames=[];
  if(srcHands.length===2 && dstHands.length===2)for(let j=0;j<2;j++)
    for(let k=0;k<15;k++){
      const a=srcHands[j].segments[k], b=dstHands[j].segments[k];
      digitFrames.push({a,b,inputRest:a.bone.quaternion.clone().invert(),outputRest:b.bone.quaternion.clone(), opensFrom:0});
    }
  const flexQ=new Quaternion();
  const sourceBend=({a,inputRest})=>{
    flexQ.copy(inputRest).multiply(a.bone.quaternion).normalize();
    if(flexQ.w<0)flexQ.set(-flexQ.x,-flexQ.y,-flexQ.z,-flexQ.w);
    return 2*Math.atan2(flexQ.x*a.axis.x+flexQ.y*a.axis.y+flexQ.z*a.axis.z,flexQ.w);
  };
  if(digitFrames.length){
    // The asset starts curled and mainly opens on reach. The most open
    // source sample maps to the target's neutral hand, not past it.
    for(let i=0;i<=40;i++){
      clip.mixer.setTime(Math.min(i/40*clip.clip.duration,clip.clip.duration-1e-5));
      for(const frame of digitFrames)frame.opensFrom=Math.min(frame.opensFrom,Math.max(-.58,sourceBend(frame)));
    }
    clip.mixer.setTime(0);clip.root.updateMatrixWorld(true);
  }
  const bindings=names.flatMap(([to,from])=>{
    if(/^(Thumb|Index|Middle|Ring|Pinky)[123][LR]$/.test(to))return [];
    const a=clip.nodes[from],b=dst[to];
    if(!a||!b?.isBone)return [];
    return [{a,b,original:b.quaternion.clone(),srcNeutralInv:wq(a).invert(),world:(neutral.get(to)??new Quaternion()).clone().multiply(wq(b)),
      gain:to.startsWith('Thumb')?.76:to.startsWith('Hand')?.78:1}];
  }).sort((a,b)=>depth(a.b)-depth(b.b));
  if(bindings.length<16)throw Error('角色缺少标准身体骨骼。');
  const identity=new Quaternion(),invAlign=align.clone().invert(),sQ=new Quaternion(),delta=new Quaternion(),parent=new Quaternion();
  const hips=dst.Pelvis;
  const hipRest=hips.position.clone();
  const sourceRoot=clip.nodes.root;
  const baselineRoot=sourceRoot?.getWorldPosition(new Vector3());
  const unit=hips.getWorldPosition(new Vector3()).distanceTo(dst.FootL.getWorldPosition(new Vector3()))/
      Math.max(.001,clip.nodes.pelvis.getWorldPosition(new Vector3()).distanceTo(clip.nodes.foot_l.getWorldPosition(new Vector3())));
  const temp=new Vector3(),pQ=new Quaternion();
  return {
    duration:clip.clip.duration,
    sample(t){
      clip.mixer.setTime(Math.min(t,Math.max(0,clip.clip.duration-1e-5)));clip.root.updateMatrixWorld(true);
      hips.position.copy(hipRest);
      if(baselineRoot && sourceRoot){
        sourceRoot.getWorldPosition(temp).sub(baselineRoot).applyQuaternion(align).multiplyScalar(unit/1000);
        hips.parent.getWorldQuaternion(pQ).invert();
        // Keep these stage motions in place, with only their vertical weight shift.
        temp.set(0,temp.y,0).applyQuaternion(pQ);hips.position.add(temp);
      }
      target.updateMatrixWorld(true);
      for(const {a,b,srcNeutralInv,world,gain} of bindings){
        a.getWorldQuaternion(sQ);
        delta.copy(align).multiply(sQ).multiply(srcNeutralInv).multiply(invAlign).normalize();
        if(gain<1)delta.slerp(identity,1-gain);
        b.parent.getWorldQuaternion(parent).invert();
        b.quaternion.copy(parent.multiply(delta).multiply(world)).normalize();
        b.updateWorldMatrix(false,false);
      }
      // The arm and wrist still use the original clip. Finger flexion
      // opens only as far as target neutral, without twisting the joints.
      for(const f of digitFrames){
        const {b,outputRest,opensFrom}=f;
        const bend=sourceBend(f)-opensFrom;
        const gain=b.d===0?.68:.82;
        const cap=b.d===0?[.15,.19,.13][b.i]:[.34,.47,.32][b.i];
        const angle=Math.max(0,Math.min(cap,bend*gain));
        b.bone.quaternion.copy(outputRest).multiply(delta.setFromAxisAngle(b.axis,angle));
        b.bone.updateWorldMatrix(false,false);
      }
    },
    dispose(){
      clip.mixer.stopAllAction();clip.mixer.uncacheRoot(clip.root);
      for(const {b,original} of bindings)b.quaternion.copy(original);
      for(const {b,outputRest} of digitFrames)b.bone.quaternion.copy(outputRest);
      hips.position.copy(hipRest);target.updateMatrixWorld(true);
    }
  };
 }}));
}
