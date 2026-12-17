// Pseudo-3D head rotation, using registered painted views rather than a 3D mesh.
export const IDOL_STEPS=32;
export const IDOL_W=300, IDOL_H=360, IDOL_COLS=8;
export function idolFrame(yaw){
  const y=Math.max(-90,Math.min(90,Number(yaw)||0));
  const frame=Math.round(Math.abs(y)/90*IDOL_STEPS);
  return {frame,mirror:y<0&&frame>0};
}
function decoded(src){
  return new Promise((resolve,reject)=>{const im=new Image();im.onload=()=>resolve(im);im.onerror=reject;im.src=src;});
}
export function openIdol(stage){
  const $=id=>stage.querySelector('#'+id);
  const canvas=$('idol-canvas'),c=canvas.getContext('2d'),play=$('idol-play'),slider=$('idol-yaw');
  const format=n=>Math.abs(n)<1?'正脸':`${n<0?'朝左':'朝右'} ${Math.round(Math.abs(n))}°`;
  const assets=new URL('../puppet-art/aster/',import.meta.url);
  let atlas=null,body=null,yaw=0,frame=0,epoch=null;
  function draw(a){
    yaw=Math.max(-90,Math.min(90,a));
    slider.value=String(yaw);slider.setAttribute('aria-valuetext',format(yaw));$('idol-angle').value=format(yaw);
    if(!atlas||!body)return;
    const {frame:n,mirror}=idolFrame(yaw);
    c.clearRect(0,0,canvas.width,canvas.height);
    c.drawImage(body,0,0,IDOL_W,IDOL_H);
    c.save();if(mirror){c.translate(IDOL_W,0);c.scale(-1,1);}
    c.drawImage(atlas,(n%IDOL_COLS)*IDOL_W,Math.floor(n/IDOL_COLS)*IDOL_H,IDOL_W,IDOL_H,0,0,IDOL_W,IDOL_H);
    c.restore();
    stage.dataset.frame=String(n);stage.dataset.direction=mirror?'left':yaw>0?'right':'front';
  }
  function stop(){cancelAnimationFrame(frame);frame=0;epoch=null;play.textContent='播放转头';}
  function tick(now){if(epoch===null)epoch=now;const age=(now-epoch)/1000;draw(Math.sin(age*Math.PI/2.1)*90);frame=requestAnimationFrame(tick);}
  play.addEventListener('click',()=>{if(!atlas)return;if(frame){stop();return;}draw(0);play.textContent='暂停';frame=requestAnimationFrame(tick);});
  slider.addEventListener('input',()=>{stop();draw(Number(slider.value));});
  for(const btn of stage.querySelectorAll('[data-yaw]'))btn.addEventListener('click',()=>{stop();draw(Number(btn.dataset.yaw));});
  Promise.all(['body.webp','turn-atlas.webp'].map(n=>decoded(new URL(n,assets)))).then(([b,a])=>{
    body=b;atlas=a;stage.dataset.ready='true';for(const el of stage.querySelectorAll('button,input'))el.disabled=false;draw(0);
  }).catch(()=>{$('idol-angle').value='素材没有加载，请刷新';});
  return {stop};
}
