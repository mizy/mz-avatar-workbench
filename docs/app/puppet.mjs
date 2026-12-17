// Art pieces from a single generated illustration, loaded independently and
// recomposed at their original registration. A weighted texture mesh deforms
// continuously across the layer boundaries; no cuts open up as joints rotate.
export const CLIPS_2D=[
  ['wave','打招呼',3],['speak','表情与口型',3.6],['turn','转头和视线',3],['present','双手介绍',3.8]
];
const P=1254, W=1480,H=1400, ox=113,oy=73;
const PIECES=['torso','left-upper','left-fore','left-hand','right-upper','right-fore','right-hand','head'];
const ns='http://www.w3.org/2000/svg';
const rad=Math.PI/180;
const S=[[424,644],[830,644]], E=[[347,906],[906,906]], A=[[181,788],[1072,788]];
const neck=[628,524], hips=[627,981], eyes=[[568,348],[687,348]];
const smooth=(v,lo,hi)=>{const t=Math.max(0,Math.min(1,(v-lo)/(hi-lo)));return t*t*(3-2*t);};
const norm=(x,y)=>{const d=Math.hypot(x,y);return [x/d,y/d];};
const vec=(a,b)=>norm(b[0]-a[0],b[1]-a[1]);
const avg=(a,b)=>norm(a[0]+b[0],a[1]+b[1]);
const rings=S.map((_,i)=>{const u=vec(S[i],E[i]),l=vec(E[i],A[i]);return [avg(u,l),l];});
const rot=(a)=>[Math.cos(a*rad),Math.sin(a*rad)];
const point=(x,y,p,q,r)=>[q[0]+(x-p[0])*r[0]-(y-p[1])*r[1],q[1]+(x-p[0])*r[1]+(y-p[1])*r[0]];
const mix=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
const feather=(x,y,[cx,cy],rx,ry)=>1-smooth(((x-cx)/rx)**2+((y-cy)/ry)**2,.19,1);
export function posePuppet(kind,t,pointer=[0,0]){
  const p=Math.min(1,Math.max(0,t/(CLIPS_2D.find(c=>c[0]===kind)?.[2]??3)));
  const env=smooth(p,0,.26)*(1-smooth(p,.69,1)), phase=2*Math.PI*p;
  const w=kind==='wave'?env:0, cv=kind==='present'?env:0, v=kind==='speak'?env:0;
  const yaw=kind==='turn'?Math.sin(phase)*env:pointer[0]*.65;
  const a=[-cv*12+v*4*Math.sin(phase*2),-w*12+cv*12+v*4*Math.cos(phase*2)];
  const b=[cv*6-v*3, -w*(12+7*Math.sin(phase*3.4))-cv*6+v*4];
  const ph=[cv*9,w*(8+17*Math.sin(phase*3.4))-cv*9];
  const arms=S.map((s,i)=>{
    const ra=rot(a[i]),rb=rot(a[i]+b[i]),rc=rot(a[i]+b[i]+ph[i]);
    const e=point(...E[i],s,s,ra), k=point(...A[i],E[i],e,rb);
    return {s,e,k,ra,rb,rc};
  });
  return {arms,bob:Math.sin(phase)*env*6,yaw,head:rot(yaw*6+v*Math.sin(phase*2.8)*2.4),
    blink:Math.max(...[.24,.74].map(c=>1-smooth(Math.abs(p-c),.005,.046))),
    open:v*(.22+.78*Math.sin(phase*6.2)**2), hair:Math.sin(phase*1.8-.3)*env*6};
}
function samplePoint(x,y,a){
  const side=x<627?0:1, xx=Math.min(x,P-x);
  const tx=431+Math.min(27,Math.max(0,(y-640)*.09));
  const arm=(1-smooth(xx,tx-27,tx+22))*smooth(y,581,634)*(1-smooth(y,994,1047));
  if(arm>.0001){
    const d=(o,axis)=>(x-o[0])*axis[0]+(y-o[1])*axis[1];
    const [axisE,axisW]=rings[side], el=smooth(d(E[side],axisE),-71,71), ha=smooth(d(A[side],axisW),-28,27);
    const {s,e,k,ra,rb,rc}=a.arms[side];
    const up=point(x,y,s,s,ra), fr=point(x,y,E[side],e,rb), hand=point(x,y,A[side],k,rc);
    const p=mix([x,y],mix(mix(up,fr,el),hand,ha),arm);
    return [p[0],p[1]+a.bob];
  }
  const hw=1-smooth(y,483,577);
  if(hw>.0001){
    const ey=eyes[side], eye=feather(x,y,ey,55,22), mouth=feather(x,y,[629,440],38,19);
    const lid=ey[1]+(y-ey[1])*(1-eye*a.blink*.91);
    const lip=lid+mouth*Math.tanh((y-440)/3.7)*a.open*5.8;
    const tips=smooth(Math.abs(x-627),102,179)*smooth(y,269,535);
    const p=point(x+a.yaw*11*feather(x,y,[628,361],157,159)+tips*a.hair,lip,neck,neck,a.head);
    const o=mix([x,y],p,hw);
    return [o[0],o[1]+a.bob];
  }
  return [x,y+a.bob];
}
function initMesh(canvas,atlas){
  const gl=canvas.getContext('webgl',{alpha:true,premultipliedAlpha:true,antialias:true,depth:false,stencil:false});
  if(!gl)throw Error('无法初始化 2D 网格');
  function compile(type,source){
    const sh=gl.createShader(type);gl.shaderSource(sh,source);gl.compileShader(sh);
    if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(sh));
    return sh;
  }
  const p=gl.createProgram();
  gl.attachShader(p,compile(gl.VERTEX_SHADER,'attribute vec2 a_pos;attribute vec2 a_uv;varying vec2 uv;void main(){uv=(a_uv*1253.+.5)/2048.;gl_Position=vec4(a_pos,0.,1.);}'));
  gl.attachShader(p,compile(gl.FRAGMENT_SHADER,'precision mediump float;varying vec2 uv;uniform sampler2D u_atlas;void main(){gl_FragColor=texture2D(u_atlas,uv);}'));
  gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));
  gl.useProgram(p);
  const tex=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,tex);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,atlas);
  for(const prop of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,prop,gl.CLAMP_TO_EDGE);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  const n=105,N=n+1,uv=new Float32Array(N*N*2), xy=new Float32Array(uv.length), ix=new Uint16Array(n*n*6);
  for(let y=0;y<N;y++)for(let x=0;x<N;x++){const k=y*N+x;uv[k*2]=x/n;uv[k*2+1]=y/n;if(x<n&&y<n){const j=(y*n+x)*6;ix.set([k,k+1,k+N,k+1,k+N+1,k+N],j);}}
  const bind=(key,arr,usage)=>{const b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,arr,usage);const l=gl.getAttribLocation(p,key);gl.enableVertexAttribArray(l);gl.vertexAttribPointer(l,2,gl.FLOAT,false,0,0);return b;};
  bind('a_uv',uv,gl.STATIC_DRAW);
  const pos=bind('a_pos',xy,gl.DYNAMIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,ix,gl.STATIC_DRAW);
  gl.viewport(0,0,canvas.width,canvas.height);
  gl.clearColor(0,0,0,0);
  return a=>{
    for(let k=0;k<uv.length;k+=2){
      const [x,y]=samplePoint(uv[k]*P,uv[k+1]*P,a);
      xy[k]=(x+ox)*2/W-1;xy[k+1]=1-(y+oy)*2/H;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER,pos);gl.bufferSubData(gl.ARRAY_BUFFER,0,xy);
    gl.clear(gl.COLOR_BUFFER_BIT);gl.drawElements(gl.TRIANGLES,ix.length,gl.UNSIGNED_SHORT,0);
  };
}
export function openPuppet(figure){
  const canvas=figure.querySelector('#puppet-render'), overlay=figure.querySelector('#p-skeleton');
  const line=overlay.querySelector('#p-bone-lines'), group=overlay.querySelector('#p-bone-points');
  const circles=Array.from({length:9},()=>{const n=document.createElementNS(ns,'circle');n.setAttribute('r','9');group.append(n);return n;});
  let pointer=[0,0], current={kind:'wave',t:0}, render=null;
  function sample(kind,t){
    current={kind,t};
    const a=posePuppet(kind,t,pointer);
    render?.(a);
    const hp=point(628,283,neck,neck,a.head), pp=[hips,neck,hp,...a.arms.flatMap(({s,e,k})=>[s,e,k])].map(([x,y])=>[x,y+a.bob]);
    line.setAttribute('d',[[0,1,2],[1,3,4,5],[1,6,7,8]].map(chain=>'M'+chain.map(i=>pp[i].join(' ')).join('L')).join(' '));
    circles.forEach((n,i)=>{n.setAttribute('cx',pp[i][0]);n.setAttribute('cy',pp[i][1]);});
  }
  const src=n=>new URL('../puppet-art/qingyuan/'+n+'.webp',import.meta.url);
  async function ready(){
    const layers=await Promise.all(PIECES.map(n=>new Promise((resolve,reject)=>{const im=new Image();im.onload=()=>resolve(im);im.onerror=reject;im.src=src(n).href;})));
    const atlas=document.createElement('canvas');atlas.width=atlas.height=2048;
    const ctx=atlas.getContext('2d');layers.forEach(im=>ctx.drawImage(im,0,0));
    render=initMesh(canvas,atlas);
    figure.dataset.ready='true';sample(current.kind,current.t);
  }
  ready().catch(()=>{figure.dataset.ready='false';});
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();render=null;figure.dataset.ready='false';});
  canvas.addEventListener('webglcontextrestored',()=>ready().catch(()=>{figure.dataset.ready='false';}));
  figure.addEventListener('pointermove',e=>{
    if(e.pointerType==='touch'||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
    const r=figure.getBoundingClientRect();pointer=[(e.clientX-r.left)/r.width*2-1,(e.clientY-r.top)/r.height*2-1];sample(current.kind,current.t);
  });
  figure.addEventListener('pointerleave',()=>{pointer=[0,0];sample(current.kind,current.t);});
  sample('wave',0);
  return {sample,showBones(value){overlay.toggleAttribute('hidden',!value);}};
}
