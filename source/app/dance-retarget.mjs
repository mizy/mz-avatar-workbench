import {AnimationMixer, LoopOnce, Quaternion, Vector3} from 'three';
import {BVHLoader} from 'three/addons/loaders/BVHLoader.js';
import {readBuiltIn} from './library.mjs';

export const danceLibrary=[
  {asset:'cmu-salsa-61-01.bvh',label:'萨尔萨'},
  {asset:'cmu-charleston-93-08.bvh',label:'查尔斯顿'},
  {asset:'cmu-breaking-85-11.bvh',label:'街舞 Toprock'},
  {asset:'cmu-indian-94-01.bvh',label:'印度舞'}
];
const hips=['Hips','Spine1'], chest=['Spine1','Head'], head=['Head'];
function body(hip,spine,skull,side){
  const rows=[[hip,...hips,spine],[spine,...chest,skull],[skull,...head]];
  for(const [l,s] of [['L','Left'],['R','Right']]){
    const [arm,elbow,hand,thigh,knee,foot,toe]=side(l);
    rows.push([arm,s+'Arm',s+'ForeArm',elbow],[elbow,s+'ForeArm',s+'Hand',hand],
      [hand,s+'Hand'],[thigh,s+'UpLeg',s+'Leg',knee],[knee,s+'Leg',s+'Foot',foot],
      [foot,s+'Foot',s+'ToeBase',toe]);
  }
  return rows;
}
const robot=body('hips','spine','head',s=>['upperArm','lowerArm','hand','thigh','shin','foot'].map(k=>k+s));
const mannequin=body('pelvis','spine_03','Head',s=>['upperarm','lowerarm','hand','thigh','calf','foot','ball'].map(k=>k+'_'+s.toLowerCase()));
const mmdStandard=body('下半身','上半身2','頭',s=>['腕','ひじ','手首','足','ひざ','足首','つま先'].map(k=>(s==='L'?'左':'右')+k));
const uka=mmdStandard.map(row=>row.slice());
for(const [l,s] of [['左','Left'],['右','Right']]){
  uka.push([l+'腕袖',s+'Arm',s+'ForeArm',l+'ひじ袖'],[l+'ひじ袖',s+'ForeArm',s+'Hand',l+'手首袖'],[l+'手首袖',s+'Hand']);
}
const guide=body(null,'Chest','Head',s=>['UpperArm'+s,'Forearm'+s,'Hand'+s]);
const avatar=body('Pelvis','Chest','Head',s=>['UpperArm','Forearm','Hand','Thigh','Shin','Foot'].map(k=>k+s));
// The glTF loader strips periods from node names for animation binding.
const voxel=body('hips','chest','head',s=>['upper_arm','forearm','hand','thigh','shin','foot'].map(k=>k+s));
const rigs={'q-charcoal-jacket':{map:avatar,pelvis:'Pelvis',feet:['FootL','FootR']},
  'studio-navy':{map:avatar,pelvis:'Pelvis',feet:['FootL','FootR']},
  'blue-poison':{map:avatar,pelvis:'Pelvis',feet:['FootL','FootR']},
  'eyjafjalla-base-art-1m':{map:avatar,pelvis:'Pelvis',feet:['FootL','FootR']},
  'eyjafjalla-early':{map:avatar,pelvis:'Pelvis',feet:['FootL','FootR']},uka:{map:uka,pelvis:'下半身',motionRoot:'センター',feet:['左足首','右足首']},
  'mmd-eyjafjalla-indigo':{map:mmdStandard,pelvis:'下半身',motionRoot:'センター',feet:['左足首','右足首']},
  'voxel-blue-poison':{map:voxel,pelvis:'hips',feet:['footL','footR']},
  'voxel-eyjafjalla':{map:voxel,pelvis:'hips',feet:['footL','footR']},
  mint:{map:body('Pelvis','Chest','Head',s=>['UpperArm','Forearm','Hand','Thigh','Shin','Foot'].map(k=>k+s)),pelvis:'Pelvis',feet:['FootL','FootR']},
  studioA:{map:body('hips','chest','head',s=>{
    const side=s==='L'?'left':'right';
    return ['UpperArm','LowerArm','Hand','UpperLeg','LowerLeg','Foot','Toes'].map(k=>side+k);
  }),pelvis:'hips',feet:['leftFoot','rightFoot']},
  guide:{map:guide},cc0:{map:mannequin,pelvis:'pelvis',feet:['foot_l','foot_r']},
  lagoon:{map:robot,pelvis:'hips',feet:['footL','footR']},
  ember:{map:robot,pelvis:'hips',feet:['footL','footR']},
  glb:{map:robot,pelvis:'hips',feet:['footL','footR']}};

export function dancesFor(key,model,signal){
  const rig=rigs[key];if(!rig)return [];
  return danceLibrary.map(({asset,label})=>({label,dance:true,capture:true,
    hint:key==='guide'?'真人动捕 · 导览员当前只有上半身骨骼':'真人动捕 · 保留全身步法和动作顺序，无配乐',
    build:async isCurrent=>{
      const input=await readBuiltIn(asset,signal);
      const text=await input.text();
      return isCurrent()?retarget(model.root,rig,text):undefined;
    }}));
}
const depth=b=>{let n=0;while(b.parent){b=b.parent;n++;}return n;};
const p=b=>b.getWorldPosition(new Vector3());
const q=b=>b.getWorldQuaternion(new Quaternion());

function retarget(root,rig,text){
  const {skeleton,clip}=new BVHLoader().parse(text);
  const src=Object.fromEntries(skeleton.bones.filter(b=>b.name!=='ENDSITE').map(b=>[b.name,b]));
  const sourceRoot=src.Hips;
  const targets={};root.traverse(b=>{if(b.isBone)targets[b.name]=b;});
  sourceRoot.updateMatrixWorld(true);root.updateWorldMatrix(true,true);
  const anchor=q(root), invAnchor=anchor.clone().invert();
  const pelvis=targets[rig.pelvis], moving=targets[rig.motionRoot]??pelvis;
  const feet=rig.feet?.map(n=>targets[n]);
  const restPosition=moving?.position.clone();
  const restFloor=feet?Math.min(...feet.map(b=>p(b).y)):0;
  const scaledUp=feet?Math.abs(p(pelvis).y-restFloor):0;
  const sourceLen=Math.min(...['LeftFoot','RightFoot'].map(n=>p(src[n]).distanceTo(p(sourceRoot))));
  const unit=scaledUp/sourceLen;
  const bindings=rig.map.map(([name,source,sourceEnd,targetEnd])=>{
    if(!name||!targets[name])return null;
    const bone=targets[name], rest=bone.quaternion.clone();
    const correction=new Quaternion(),
      targetChild=targets[targetEnd], sourceChild=src[sourceEnd];
    // Align resting segment directions before transferring the source's twist.
    if(targetChild&&sourceChild&&!['Hips','Spine1'].includes(source)){
      const from=p(targetChild).sub(p(bone)).applyQuaternion(invAnchor).normalize();
      const to=p(sourceChild).sub(p(src[source])).normalize();
      correction.setFromUnitVectors(from,to);
    }
    return {bone,source:src[source],rest,corrected:correction.multiply(invAnchor.clone().multiply(q(bone)))};
  }).filter(Boolean).sort((a,b)=>depth(a.bone)-depth(b.bone));
  if(bindings.length<(feet?15:8)||bindings.some(b=>!b.source))throw Error('舞蹈与角色骨骼映射不完整。');
  let path=1,center=new Vector3(),originY=0;
  if(moving){
    const position=clip.tracks.find(t=>t.name==='Hips.position');
    if(!position)throw Error('舞蹈缺少重心轨迹。');
    const a=position.values,bounds=[Infinity,Infinity,-Infinity,-Infinity];
    for(let i=0;i<a.length;i+=3){
      bounds[0]=Math.min(bounds[0],a[i]);bounds[1]=Math.min(bounds[1],a[i+2]);
      bounds[2]=Math.max(bounds[2],a[i]);bounds[3]=Math.max(bounds[3],a[i+2]);
    }
    center.set((bounds[0]+bounds[2])*.5,0,(bounds[1]+bounds[3])*.5);
    originY=a[1];
    path=Math.min(1,scaledUp*.68/(unit*Math.hypot(bounds[2]-bounds[0],bounds[3]-bounds[1])||1));
  }
  // Turn the performance as a whole so it starts facing the audience.
  const rootTrack=clip.tracks.find(t=>t.name==='Hips.quaternion');
  const front=new Vector3(0,0,1).applyQuaternion(new Quaternion().fromArray(rootTrack.values));
  const heading=new Quaternion().setFromAxisAngle(new Vector3(0,1,0),-Math.atan2(front.x,front.z));
  const mixer=new AnimationMixer(sourceRoot);
  const action=mixer.clipAction(clip).setLoop(LoopOnce,0);
  action.clampWhenFinished=true;action.play();
  const sourceQ=new Quaternion(),parentQ=new Quaternion(),targetQ=new Quaternion();
  const targetPosition=new Vector3(), localChange=new Vector3(), parentWorld=new Vector3();
  return {
    duration:clip.duration,
    sample(t){
      action.paused=false;action.enabled=true;
      mixer.setTime(Math.min(t,Math.max(0,clip.duration-.00001)));sourceRoot.updateMatrixWorld(true);
      if(moving){moving.position.copy(restPosition);root.updateWorldMatrix(true,true);}
      for(const {bone,source,corrected} of bindings){
        source.getWorldQuaternion(sourceQ);
        bone.parent.getWorldQuaternion(parentQ).invert();
        targetQ.copy(anchor).multiply(heading).multiply(sourceQ).multiply(corrected);
        bone.quaternion.copy(parentQ.multiply(targetQ)).normalize();
        bone.updateWorldMatrix(false,false);
      }
      if(moving){
        const a=sourceRoot.position;
        targetPosition.set((a.x-center.x)*unit*path,0,(a.z-center.z)*unit*path).applyQuaternion(heading).applyQuaternion(anchor);
        root.updateWorldMatrix(true,true);
        // Keep the lower foot at its reference floor during steps, with bounded
        // elevation for upward moves rather than sinking due to leg proportions.
        const low=Math.min(...feet.map(b=>p(b).y));
        targetPosition.y+=restFloor-low+Math.max(0,Math.min(scaledUp*.08,(a.y-originY)*unit*.3));
        moving.parent.getWorldPosition(parentWorld);
        localChange.copy(targetPosition).add(parentWorld);moving.parent.worldToLocal(localChange);
        moving.position.copy(restPosition).add(localChange);
      }
    },
    dispose(){
      mixer.stopAllAction();mixer.uncacheRoot(sourceRoot);
      for(const {bone,rest} of bindings)bone.quaternion.copy(rest);
      if(moving)moving.position.copy(restPosition);
      root.updateWorldMatrix(true,true);
    }
  };
}
