import { Quaternion, Vector3 } from 'three';

const alias={
  lHand:['lefthand','handl','leftwrist','wristl'],
  rHand:['righthand','handr','rightwrist','wristr'],
  lUpper:['leftupperarm','leftarm','upperarml','arml'],
  rUpper:['rightupperarm','rightarm','upperarmr','armr'],
  lLower:['leftlowerarm','leftforearm','forearml','lowerarml','elbowl'],
  rLower:['rightlowerarm','rightforearm','forearmr','lowerarmr','elbowr'],
  lLeg:['leftupperleg','leftupleg','thighl','upperlegl'],
  rLeg:['rightupperleg','rightupleg','thighr','upperlegr'],
  lKnee:['leftlowerleg','leftleg','shinl','lowerlegl','kneel','calfl'],
  rKnee:['rightlowerleg','rightleg','shinr','lowerlegr','kneer','calfr'],
  lFoot:['leftfoot','footl','anklel'],
  rFoot:['rightfoot','footr','ankler'],
  head:['head','neckhead']
};
const vrmRoles={lHand:'leftHand',rHand:'rightHand',lUpper:'leftUpperArm',rUpper:'rightUpperArm',lLower:'leftLowerArm',rLower:'rightLowerArm',lLeg:'leftUpperLeg',rLeg:'rightUpperLeg',lKnee:'leftLowerLeg',rKnee:'rightLowerLeg',lFoot:'leftFoot',rFoot:'rightFoot',head:'head'};
const norm=x=>x.toLowerCase().replace(/mixamorig\d*/g,'').replace(/[^a-z0-9]/g,'');
const DURATION=2.4;
const Z=new Vector3(0,0,1),X=new Vector3(1,0,0);
export const PROBES=[
  {id:'fingers',label:'逐指弯曲', hint:'暂停后逐根看：指尖应朝掌面，袖口和邻指不该被拉动。'},
  {id:'wrist',label:'翻掌', req:['lHand','rHand','lLower','rLower'],hint:'两手分别转向掌面和手背，检查袖口与手腕。'},
  {id:'reach',label:'举臂', req:['lUpper','rUpper','lLower','rLower'],hint:'检查肩、腋下、头发和袖口，不应出现明显拉丝。'},
  {id:'steps',label:'原地迈步',req:['lLeg','rLeg','lKnee','rKnee','lFoot','rFoot'],hint:'查看膝、脚和衣摆。这是原地试姿，不验证脚底接触。'}
];
export function inspectAudition(model){
  const unique=new Set(), perBone=new Map();let skinned=0, invalid=0, unweighted=0, expressions=0;
  model.root.traverse(o=>{
    if(o.isMesh)expressions+=Object.keys(o.morphTargetDictionary??{}).length;
    if(!o.isSkinnedMesh||!o.skeleton)return;
    const ws=o.geometry.getAttribute('skinWeight'), ix=o.geometry.getAttribute('skinIndex');
    if(!ws||!ix){invalid++;return;}
    skinned++;
    for(const b of o.skeleton.bones)unique.add(b);
    for(let i=0;i<ws.count;i++){
      let sum=0;const w=[ws.getX(i),ws.getY(i),ws.getZ(i),ws.getW(i)],ids=[ix.getX(i),ix.getY(i),ix.getZ(i),ix.getW(i)];
      if(w.some(v=>!Number.isFinite(v)||v<0)){invalid++;continue;}
      for(let j=0;j<4;j++){if(w[j]===0)continue;sum+=w[j];const b=o.skeleton.bones[ids[j]];if(!b){invalid++;continue;}perBone.set(b,(perBone.get(b)??0)+w[j]);}
      if(sum<1e-6)unweighted++;
    }
  });
  const used=[...unique].filter(b=>perBone.has(b));
  const resolve=(role,names)=>{
    const authored=model.humanBones?.[vrmRoles[role]];
    if(authored&&used.includes(authored))return authored;
    const matches=used.filter(b=>names.includes(norm(b.name)));return matches.length===1?matches[0]:null;
  };
  const bones=Object.fromEntries(Object.entries(alias).map(([k,v])=>[k,resolve(k,v)]));
  const digits=Object.fromEntries(['l','r'].map(side=>{
    const p=side==='l'?'left':'right';
    return [side,['thumb','index','middle','ring','little'].map(finger=>{
      const tag=p+finger,vrmKey=tag+(finger==='thumb'?'Metacarpal':'Proximal');
      const named=model.humanBones?.[vrmKey];
      const match=used.filter(b=>[tag+'1',p+'hand'+finger+'1',tag+'proximal',tag+'metacarpal',p+'hand'+(finger==='little'?'pinky':finger)+'1',(finger==='little'?'pinky':finger)+'01'+side].includes(norm(b.name)));
      const b=used.includes(named)?named:match.length===1?match[0]:null;
      const wrist=bones[side+'Hand'];
      if(!b||!wrist)return null;
      const kids=b.children.filter(c=>c.isBone&&perBone.has(c));
      if(kids.length!==1)return null;
      let parent=b.parent; while(parent&&parent!==wrist)parent=parent.parent;
      return parent?{b,child:kids[0]}:null;
    })];
  }));
  const fingers=[...digits.l,...digits.r].filter(Boolean).length;
  return {skinned,boneCount:unique.size,weightedBones:used.length,invalid,unweighted,expressions,fingers,bones,digits,probes:PROBES.map(p=>({...p,ready:!invalid&&!unweighted&&(p.req?p.req.every(x=>bones[x]):fingers===10)}))};
}
export function createProbe(a,id,root){
  if(!a.probes.find(p=>p.id===id)?.ready)throw Error('此动作缺少匹配的蒙皮关节，不自动猜测。');
  root.updateMatrixWorld(true);
  const specs=[],rest=new Map(),ang=(role,world,degs,side=0)=>{
    const b=a.bones[role];if(!b)return;
    const axis=world.clone().applyQuaternion(b.getWorldQuaternion(new Quaternion()).invert()).normalize();
    rest.set(b,b.quaternion.clone());specs.push({b,axis,degs,side});
  };
  if(id==='wrist')for(const [side,i] of [['l',0],['r',1]]){
    const b=a.bones[side+'Hand'], parent=a.bones[side+'Lower'];
    const axis=b.getWorldPosition(new Vector3()).sub(parent.getWorldPosition(new Vector3())).normalize();
    ang(side+'Hand',axis,i===0?52:-52,i);
  }
  if(id==='reach')for(const [side,i] of [['l',0],['r',1]]){
    const b=a.bones[side+'Upper'],elbow=a.bones[side+'Lower'];
    if(!elbow)continue;
    const dir=elbow.getWorldPosition(new Vector3()).sub(b.getWorldPosition(new Vector3())).normalize();
    const lift=new Vector3().crossVectors(dir,new Vector3(0,1,0));
    ang(side+'Upper',lift.lengthSq()>.04?lift.normalize():Z,52,i);
  }
  if(id==='steps')for(const [side,i] of [['l',0],['r',1]]){
    ang(side+'Leg',X,-25,i);ang(side+'Knee',X,45,i);ang(side+'Foot',X,-15,i);
  }
  if(id==='fingers')for(const side of ['l','r']){
    // Build the palm normal from the index and little finger roots. Handedness
    // matters: curl inward by checking each finger's preferred curl direction.
    const ds=a.digits[side], wrist=a.bones[side+'Hand'].getWorldPosition(new Vector3());
    const index=ds[1].b.getWorldPosition(new Vector3()).sub(wrist), little=ds[4].b.getWorldPosition(new Vector3()).sub(wrist);
    const palm=index.clone().cross(little).normalize().multiplyScalar(side==='l'?-1:1);
    for(const [i,{b,child}] of ds.entries()){
      const aim=child.getWorldPosition(new Vector3()).sub(b.getWorldPosition(new Vector3())).normalize();
      const axis=aim.cross(palm);
      if(axis.lengthSq()<.1)throw Error('掌面轴不可靠，未运行逐指弯曲。');
      axis.normalize().applyQuaternion(b.getWorldQuaternion(new Quaternion()).invert());
      rest.set(b,b.quaternion.clone());specs.push({b,axis,degs:i?36:22,side:i});
    }
  }
  if(!specs.length)throw Error('未找到可试镜的关节。');
  const q=new Quaternion();
  return {duration:DURATION,sample(t){
    for(const {b,axis,degs,side} of specs){
      const slots=id==='fingers'?5:2,u=Math.max(0,Math.min(1,t/DURATION*slots-side));
      const amp=Math.sin(Math.PI*u);
      b.quaternion.copy(rest.get(b)).multiply(q.setFromAxisAngle(axis,degs*Math.PI/180*amp));
    }
  },dispose(){for(const [b,pose] of rest)b.quaternion.copy(pose);}};
}
