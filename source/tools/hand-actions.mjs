import {Quaternion, Vector3} from 'three';

export const digitNames = ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky'];
export const handBone = /^(?:Thumb|Index|Middle|Ring|Pinky)[123][LR]$/;
const sides = ['L', 'R'];
const clamp = x => Math.max(0, Math.min(1, x));
const smooth = x => { const t = clamp(x); return t*t*(3-2*t); };
const pulse = (t,a,b,c,d) => smooth((t-a)/(b-a))*(1-smooth((t-c)/(d-c)));
const position = b => b.getWorldPosition(new Vector3());
const AXIS_Y = new Vector3(0,1,0);

export function handFrames(root, assetKey, sourceRig = false, inspect = false) {
  root.updateMatrixWorld(true);
  const mmd = assetKey==='mmd-eyjafjalla-indigo';
  const voxel = assetKey==='voxel-eyjafjalla'||assetKey==='voxel-blue-poison';
  const labels=['親指','人指','中指','薬指','小指'];
  const bones = new Map();
  root.traverse(o => { if (o.isBone || sourceRig) bones.set(o.name.normalize('NFKC'), o); });
  const hands = [];
  for (const side of sides) {
    const suffix=side.toLowerCase(), jp=side==='L'?'左':'右';
    const wrist = bones.get(mmd?jp+'手首':sourceRig?'hand_'+suffix:voxel?'hand'+side:'Hand'+side);
    if(voxel){
      const fore=bones.get('forearm'+side);
      if(!fore||!wrist)return [];
      const forward=position(wrist).sub(position(fore)).normalize();
      const wristAxis=forward.clone().applyQuaternion(wrist.getWorldQuaternion(new Quaternion()).invert());
      const palm=new Vector3(side==='L'?-1:1,0,0);
      hands.push({side,wrist,wristAxis,palm,forward,segments:[],bones:[fore,wrist]});
      continue;
    }
    const groups = digitNames.map((name,k) => [1,2,3].map(i => bones.get(
      mmd?jp+labels[k]+(k===0?i-1:i):sourceRig?name.toLowerCase()+'_0'+i+'_'+suffix:name+i+side)));
    if (!wrist || groups.some(list => list.some((b,i) => !b || (i ? b.parent !== list[i-1] : !sourceRig && b.parent !== wrist)))) return [];
    const [thumb,index,middle,,pinky] = groups;
    const p = position(wrist), center = position(middle[0]);
    const forward = center.clone().sub(p).normalize();
    const radial = position(index[0]).sub(position(pinky[0]));
    radial.addScaledVector(forward,-radial.dot(forward));
    if (radial.lengthSq() < 1e-10 || forward.lengthSq() < .9) return [];
    radial.normalize();
    const palm = forward.clone().cross(radial).normalize().multiplyScalar(side==='L'?1:-1);
    const wristAxis = forward.clone().applyQuaternion(wrist.getWorldQuaternion(new Quaternion()).invert());
    const opposition=center.clone().lerp(position(index[0]),.35).addScaledVector(palm,p.distanceTo(center)*.09);
    const segments = [];
    groups.forEach((chain,d) => chain.forEach((bone,i) => {
      const q = bone.getWorldQuaternion(new Quaternion());
      const origin = position(bone);
      const tip = sourceRig ? bones.get(digitNames[d].toLowerCase()+'_04_leaf_'+suffix) : undefined;
      const next = chain[i+1] ?? tip;
      const dir = next ? position(next).sub(origin).normalize() : AXIS_Y.clone().applyQuaternion(q).normalize();
      const preceding = i ? origin.clone().sub(position(chain[i-1])).normalize() : forward;
      if (i === 2 && mmd) dir.copy(preceding);
      else if (i === 2 && dir.dot(preceding) < 0) dir.negate();
      // Broad opposition at the thumb base, simple palmward hinges elsewhere.
      const blueThumb=d===0&&assetKey==='blue-poison';
      const toward = d === 0 ? palm.clone().multiplyScalar(.68).addScaledVector(radial,blueThumb?-.14:-.73) : palm;
      if(blueThumb&&i<2){
        dir.copy(position(chain[2]).sub(origin).normalize());
        toward.copy(opposition).sub(origin).normalize();
      }
      const axis = dir.clone().cross(toward);
      if (axis.lengthSq() < .02) { if(!inspect)return; axis.copy(radial); }
      axis.normalize().applyQuaternion(q.invert());
      segments.push({bone,axis,d,i});
    }));
    if (segments.length !== 15) return [];
    hands.push({side,wrist,wristAxis,palm,forward,opposition,segments,bones:[wrist,...groups.flat()]});
  }
  return hands;
}

const normalFlex = [.39,.61,.40];
const thumbFlex = [.16,.20,.16];
const weights = [1,.89,1,.95,.92];

const gestures = [
  {id:'grip', label:'手部 · 张手与半握', duration:3.15, hint:'松开、半握，再松开。看四指是否朝掌心弯，拇指是否自然收拢。', sample:(t,d)=>pulse(t,.22,.98,1.92,2.87)*weights[d]},
  {id:'point', label:'手部 · 食指指向', duration:3.1, hint:'食指保持伸出，其余手指收拢。看食指有没有被邻指拖弯。', sample:(t,d)=>d===1?0:pulse(t,.25,.99,2,2.82)*weights[d]},
  {id:'isolate', label:'手部 · 五指逐个弯曲', duration:5.5, hint:'从拇指到小指，每次只动一根。适合检查关节方向与串权重。', sample:(t,d)=>pulse(t,.17+d, .47+d,.78+d,1.13+d)*.83},
  {id:'roll', label:'手部 · 转腕', duration:3.8, hint:'小幅转动腕部，手指保持放松。观察袖口有没有被拖走。', sample:()=>0, turn:t=>.28*(pulse(t,.17,.86,1.22,1.96)-pulse(t,1.98,2.62,2.93,3.66))}
];

export function handActions(root, verifiedIds, assetKey) {
  const frames = handFrames(root, assetKey);
  return frames.length !== 2 ? [] : gestures.filter(g=>verifiedIds.includes(g.id)&&(g.id==='roll'||frames.every(h=>h.segments.length===15))).map(g => ({
    label:g.label, hint:g.hint, hand:g.id,
    build:async()=>{
      const rest = new Map(frames.flatMap(h=>h.bones.map(b=>[b,b.quaternion.clone()])));
      const delta = new Quaternion();
      return {duration:g.duration, sample(t){
        for (const h of frames) {
          const {side,wrist,wristAxis,segments} = h;
          wrist.quaternion.copy(rest.get(wrist));
          if (g.turn) wrist.quaternion.multiply(delta.setFromAxisAngle(wristAxis,g.turn(t)*(side==='L'?1:-1)));
          for (const {bone,axis,d,i} of segments) {
            const limit = (g.id==='isolate' && d===1 && assetKey==='eyjafjalla-base-art-1m') ? .44 : 1;
            const curve = d===0 ? (assetKey==='blue-poison' ? [.31,.079,.12] : thumbFlex) : (assetKey==='blue-poison' ? [.30,.41,.27] : normalFlex);
            const mmdFactor=assetKey==='mmd-eyjafjalla-indigo'?.65:1;
            const angle = mmdFactor*limit*g.sample(t,d)*curve[i];
            bone.quaternion.copy(rest.get(bone)).multiply(delta.setFromAxisAngle(axis,angle));
          }
        }
      },dispose(){ for (const [bone,q] of rest) bone.quaternion.copy(q); }};
    }
  }));
}

// Display rest pose for the reviewed rigged assets only. This rotates the
// hand about its own length: elbow, wrist center, arm length and finger
// rest angles do not change. MMD, voxel and the already aligned Gray are left alone.
const palmRestAssets=new Set(['studio-navy','blue-poison','eyjafjalla-base-art-1m','eyjafjalla-early','studio-hunyuan']);
export function applyPalmRest(root,key) {
  if(!palmRestAssets.has(key))return [];
  let frames=handFrames(root,key);
  // This asset's neutral hands were bent back about 40° at both wrists.
  // Ease the static hinge only; keep wrist centers and forearm tracks intact.
  if(key==='blue-poison'){
    for(const h of frames){
      const elbow=root.getObjectByName('Forearm'+h.side);
      if(!elbow)continue;
      const arm=position(h.wrist).sub(position(elbow)).normalize();
      const angle=h.forward.angleTo(arm),cap=28*Math.PI/180;
      if(angle>cap){
        const parent=h.wrist.parent.getWorldQuaternion(new Quaternion());
        const q=new Quaternion().slerp(new Quaternion().setFromUnitVectors(h.forward,arm),1-cap/angle);
        h.wrist.quaternion.premultiply(parent.clone().invert().multiply(q).multiply(parent)).normalize();
      }
    }
    root.updateMatrixWorld(true);
    frames=handFrames(root,key);
  }
  const front=new Vector3(0,0,1);
  const adjustments=[];
  for(const h of frames){
    const {forward:f,palm,side,wrist}=h;
    const lateral=palm.clone().cross(f).multiplyScalar(side==='L'?1:-1).normalize();
    const target=front.clone().addScaledVector(f,-front.dot(f)).normalize();
    if(target.lengthSq()<.7||f.y>-.40)continue;
    const theta=Math.atan2(f.dot(lateral.clone().cross(target)),lateral.dot(target));
    if(!Number.isFinite(theta)||Math.abs(theta)>2.27)continue;
    if(Math.abs(theta)>.06){
      wrist.quaternion.multiply(new Quaternion().setFromAxisAngle(h.wristAxis,theta)).normalize();
      adjustments.push({side,theta});
    }
  }
  root.updateMatrixWorld(true);
  return adjustments;
}
