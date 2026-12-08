const clamp=n=>Math.max(0,Math.min(1,n));
const smooth=n=>{const x=clamp(n);return x*x*(3-2*x);};
const envelope=(t,a,b,c,d)=>smooth((t-a)/(b-a))-smooth((t-c)/(d-c));

export const motions=Object.freeze({
 wave: ['挥手',3.2,'手腕往复、肩肘衔接'],
 nod: ['点头',2.35,'头部幅度、颈部过渡'],
 present: ['单手介绍',2.5,'抬臂、张手、侧身'],
 point: ['侧向指示',2.1,'视线先转、手势随后'],
 cheer: ['开心招手',2.65,'快速挥手、收势'],
 openArms: ['双手展开',2.65,'左右对称、手肘轮廓'],
 stretch: ['伸懒腰',3.7,'检查抬臂时的袖口与腋下'],
 think: ['沉思',2.6,'手靠近脸、头部倾斜'],
 bow: ['鞠躬',2.4,'躯干和头部联动'],
 hop: ['小跳',1.7,'预备、腾空、落地'],
 glance: ['侧看',3.2,'视线与回正'],
 breathe: ['呼吸待机',3.4,'微动幅度与循环接缝']
});

export function motionPose(key,time){
 const duration=motions[key]?.[1]??1;
 const t=Math.max(0,Math.min(duration,time));
 const f=envelope(t,0,Math.min(.65,duration*.29),duration*.61,duration);
 const wave=(key==='wave'||key==='cheer')?f:0;
 const lift=wave+(key==='present'?.68*f:0);
 const wiggle=wave*Math.sin(t*(key==='cheer'?8:6.5));
 const nod=key==='nod'?(envelope(t,0,.43,.63,1.12)+.55*envelope(t,1.13,1.51,1.67,2.27)):0;
 const look=key==='glance'?f:0;
 const point=key==='point'?envelope(t,.18,.73,1.44,2.1):0;
 const lead=key==='point'?envelope(t,0,.46,1.55,2.1):0;
 const spread=key==='openArms'?f:0, stretch=key==='stretch'?f:0;
 const study=key==='think'?f:0, bow=key==='bow'?f:0;
 const breath=key==='breathe'?Math.sin(Math.PI*t/duration)**2:0;
 const prep=key==='hop'?envelope(t,0,.24,.29,.43):0;
 const land=key==='hop'?envelope(t,.68,.78,.87,1.35):0;
 const up=key==='hop'&&t>.32&&t<.74?Math.sin(Math.PI*(t-.32)/.42):0;
 return {lift:up, squash:1-.035*prep-.045*land,
  joints:{
   Chest:[18*bow+7*prep+6*land-4*up-3*breath,-5*study+3*point,4*study-1.8*lift],
   Head:[6.5*nod+11*bow+9*study-5*stretch,-17*look-9*study-8*lead,4*lift-7*stretch+10*study],
   UpperArmR:[-19*lift-27*spread-28*stretch-30*study-19*up,-8*spread,-16*lift+30*spread+64*stretch+7*study+28*up+6*bow],
   ForearmR:[-36*lift-37*spread-31*stretch-64*study-30*up-9*bow,14*spread-6*study,-10*lift+8*wiggle],
   HandR:[-6*lift+9*stretch,-9*lift+13*wiggle-22*spread,13*spread],
   UpperArmL:[-25*spread-25*stretch-19*up-13*point,8*spread,-29*spread-62*stretch-28*up-5*bow+7*point],
   ForearmL:[-31*spread-36*stretch-29*up-7*bow-26*point,-12*spread,-6*stretch+5*point],
   HandL:[8*stretch-3*point,18*spread+4*point,-12*spread]
  }
 };
}

/** Play our homepage character's existing eight-joint studio motions without voice assets. */
export function studioActions(root) {
 const bones=new Map();
 root.traverse(node=>{if(node.isBone)bones.set(node.name,node);});
 const jointNames=Object.keys(motionPose('',0).joints);
 if(!jointNames.every(name=>bones.has(name)))return [];
 return Object.entries(motions).map(([key,[label,duration,hint]])=>({
  label,hint,build:async()=>{
   const rest=new Map(jointNames.map(n=>[n,bones.get(n).quaternion.clone()]));
   const angle=bones.get('Head').rotation.clone(), q=bones.get('Head').quaternion.clone();
   const position=root.position.y, scale=root.scale.y;
   const rad=Math.PI/180;
   return {duration,sample(t){
    const pose=motionPose(key,t);
    root.position.y=position+61*pose.lift;root.scale.y=scale*pose.squash;
    for(const n of jointNames){
     const [x,y,z]=pose.joints[n];
     bones.get(n).quaternion.copy(rest.get(n)).multiply(q.setFromEuler(angle.set(x*rad,y*rad,z*rad,'XYZ')));
    }
   },dispose(){
    root.position.y=position;root.scale.y=scale;
    for(const n of jointNames)bones.get(n).quaternion.copy(rest.get(n));
   }};
  }
 }));
}
