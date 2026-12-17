// Shared local joint anchors. Art, hierarchy, angle limits and render order
// are independent so another renderer/physics driver can consume the rig.
const mirrorSides=['l','r'];
const make=(id,parent,at,part,size,pivot,range,mirror=false,order=0)=>({id,parent,at,part,size,pivot,range,mirror,order});
export const RIG=[
  make('pelvis',null,[280,395],'pelvis',[143,102],[.5,.28],[-25,25],false,5),
  make('chest','pelvis',[0,-4],'chest',[185,193],[.5,.92],[-35,35],false,4),
  make('head','chest',[0,-159],'head',[151,174],[.5,.92],[-36,36],false,7),
  ...mirrorSides.flatMap((side,i)=>{
    const m=i?-1:1, f=Boolean(i);
    return [
      make(side+'-upper','chest',[-m*71,-138],'upper-arm',[59,126],[f ? .55 : .45,.15],[-115,115],f,1),
      make(side+'-fore',side+'-upper',[0,92],'forearm',[55,122],[.5,.16],[-114,114],f,2),
      make(side+'-hand',side+'-fore',[0,88],'hand',[49,66],[.5,.16],[-48,48],f,3),
      make(side+'-thigh','pelvis',[-m*37,44],'thigh',[74,147],[.5,.15],[-70,70],f,0),
      make(side+'-shin',side+'-thigh',[0,109],'shin',[65,143],[.5,.15],[-105,105],f,-1),
      make(side+'-boot',side+'-shin',[0,108],'boot',[75,76],[.5,.14],[-50,50],f,-2)
    ];
  })
];
export const PARTS=[...new Set(RIG.map(j=>j.part))];
export const CLIPS_PARTS={wave:3.2,step:3.6,check:4};
const angle=(v,min,max)=>Math.min(max,Math.max(min,v));
const vector=([x,y],r)=>[x*Math.cos(r)-y*Math.sin(r),x*Math.sin(r)+y*Math.cos(r)];
const smooth=x=>{x=angle(x,0,1);return x*x*(3-2*x);};
export function solveParts(pose={}){
  const by={};
  for(const j of RIG){
    const p=by[j.parent], b=p?.r??0;
    const [dx,dy]=vector(j.at,b), d=angle(pose[j.id]??0,...j.range);
    by[j.id]={...j,x:(p?.x??(pose.x??0))+dx,y:(p?.y??(pose.y??0))+dy,r:b+d*Math.PI/180,deg:d};
  }
  return by;
}
export function partsPose(mode,t){
  const phase=angle(t/(CLIPS_PARTS[mode]??3),0,1), env=smooth(phase/.24)*smooth((1-phase)/.24);
  const s=Math.sin(2*Math.PI*phase), swing=Math.sin(phase*4*Math.PI)*env;
  const base={'l-upper':16,'r-upper':-16,'l-fore':-8,'r-fore':8,'l-thigh':6,'r-thigh':-6,'l-boot':-4,'r-boot':4};
  if(mode==='wave')return {...base,'r-upper':-16-44*env,'r-fore':8-104*env,'r-hand':swing*18,head:-7*env,chest:3*env,y:-4*env};
  if(mode==='step')return {...base,'l-upper':16+12*swing,'r-upper':-16+12*swing,'l-thigh':6+21*swing,'r-thigh':-6-21*swing,'l-shin':26*Math.max(0,-swing),'r-shin':-26*Math.max(0,swing),chest:3*swing,head:-4*swing,y:-15*Math.abs(swing)};
  return {...base,head:12*s*env,'l-upper':16+62*env,'r-upper':-16-62*env,'l-fore':-8-38*env,'r-fore':8+38*env,'l-hand':22*swing,'r-hand':-22*swing,'l-shin':15*env,'r-shin':-15*env};
}
const label={head:'头',chest:'上身',pelvis:'胯部','upper-arm':'上臂',forearm:'前臂',hand:'手','thigh':'大腿',shin:'小腿',boot:'靴子'};
function fitPart(ctx,im,x,y,w,h){
  const f=Math.min(w/im.width,h/im.height), a=im.width*f,b=im.height*f;
  ctx.drawImage(im,x-a/2,y-b/2,a,b);
}
export function openPartsRig(root,status){
  const find=s=>root.querySelector('#'+s);
  const canvas=find('parts-canvas'), c=canvas.getContext('2d'), btn=find('parts-play'), input=find('parts-seek'), clip=find('parts-clip');
  const stock={}; let mode='assembly', skeleton=false, t=0, frame=0,start=null,ready=false;
  function draw(){
    c.clearRect(0,0,canvas.width,canvas.height);
    input.value=String(t);find('parts-time').value=t.toFixed(2)+' 秒';
    if(!ready)return;
    if(mode==='sheet'){
      c.fillStyle='#a8c4c9';c.font='21px system-ui';c.textAlign='center';
      ['head','chest','pelvis','upper-arm','forearm','hand','thigh','shin','boot'].forEach((name,i)=>{
        const x=104+(i%3)*176,y=191+Math.floor(i/3)*205;
        c.save();c.fillStyle='rgba(205,235,236,.07)';c.beginPath();c.roundRect(x-76,y-74,152,161,12);c.fill();c.restore();
        fitPart(c,stock[name],x,y-8,125,125);c.fillText(label[name],x,y+67);
      });return;
    }
    const nodes=solveParts(partsPose(clip.value,t));
    c.save();c.translate(280,72);c.scale(.91,.91);c.translate(-280,0);
    c.fillStyle='rgba(10,22,31,.28)';c.beginPath();c.ellipse(280,729,111,15,0,0,2*Math.PI);c.fill();
    for(const j of Object.values(nodes).sort((a,b)=>a.order-b.order)){
      c.save();c.translate(j.x,j.y);c.rotate(j.r);c.scale(j.mirror?-1:1,1);
      c.drawImage(stock[j.part],-j.pivot[0]*j.size[0],-j.pivot[1]*j.size[1],...j.size);c.restore();
    }
    if(skeleton){
      c.strokeStyle='#a7edd1';c.lineWidth=3;c.lineCap='round';
      for(const j of Object.values(nodes)){
        const p=nodes[j.parent];if(!p)continue;c.beginPath();c.moveTo(p.x,p.y);c.lineTo(j.x,j.y);c.stroke();
      }
      for(const j of Object.values(nodes)){
        c.beginPath();c.arc(j.x,j.y,6,0,Math.PI*2);c.fillStyle='#213f49';c.fill();c.stroke();
      }
    }
    c.restore();
  }
  function stop(){cancelAnimationFrame(frame);frame=0;start=null;btn.textContent='播放';}
  function tick(now){
    if(start===null)start=now-t*1000;
    t=Math.min(CLIPS_PARTS[clip.value],(now-start)/1000);draw();
    if(t>=CLIPS_PARTS[clip.value])stop();else frame=requestAnimationFrame(tick);
  }
  btn.addEventListener('click',()=>{if(!ready||mode==='sheet')return;if(frame){stop();return;}if(t>=CLIPS_PARTS[clip.value])t=0;btn.textContent='暂停';frame=requestAnimationFrame(tick);});
  input.addEventListener('input',()=>{stop();t=Number(input.value);draw();});
  clip.addEventListener('change',()=>{stop();t=0;input.max=String(CLIPS_PARTS[clip.value]);draw();});
  find('parts-bones').addEventListener('click',e=>{skeleton=!skeleton;e.currentTarget.setAttribute('aria-pressed',String(skeleton));e.currentTarget.textContent=skeleton?'隐藏关节':'显示关节';draw();});
  find('parts-sheet').addEventListener('click',e=>{
    if(!ready)return;stop();mode=mode==='assembly'?'sheet':'assembly';const sheet=mode==='sheet';
    e.currentTarget.textContent=sheet?'返回拼装':'查看零件';e.currentTarget.setAttribute('aria-pressed',String(sheet));
    for(const k of ['parts-play','parts-seek','parts-clip','parts-bones'])find(k).disabled=sheet;
    draw();
  });
  find('parts-reset').addEventListener('click',()=>{if(mode==='sheet')find('parts-sheet').click();stop();t=0;draw();});
  const pieces=new Promise((resolve,reject)=>{
    Promise.all(PARTS.map(p=>new Promise((ok,no)=>{
      const i=new Image();i.onload=()=>{stock[p]=i;ok();};i.onerror=no;i.src=new URL('../puppet-art/northbound/'+p+'.webp',import.meta.url).href;
    }))).then(resolve,reject);
  });
  pieces.then(()=>{ready=true;root.dataset.ready='true';status.textContent='9 张独立原画 · 15 个装配部件';for(const e of root.querySelectorAll('button,select,input'))e.disabled=false;draw();})
    .catch(()=>{status.textContent='零件没有加载完成，请刷新后重试。';});
  return {stop};
}
