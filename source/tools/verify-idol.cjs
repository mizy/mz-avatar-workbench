const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const out=process.env.SHOT_DIR||'/tmp/avatar-idol-qa';
const base=process.env.BASE||'http://127.0.0.1:8797/';
fs.mkdirSync(out,{recursive:true});
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-webgpu']});
 try{
  for(const [mode,w,h] of [['desktop',1440,920],['phone',390,844]]){
   const c=await browser.newContext({viewport:{width:w,height:h},reducedMotion:'reduce'}),p=await c.newPage(),err=[],outside=[];
   p.on('pageerror',e=>err.push(e.message));p.on('request',r=>{if(r.url().startsWith('http')&&!r.url().startsWith(base))outside.push(r.url());});
   await p.goto(base);await p.locator('#mode-2d').click();await p.locator('#show-aster').click();await p.locator('#aster-stage[data-ready=true]').waitFor();
   const s=p.locator('#idol-canvas'), stage=p.locator('#aster-stage');
   const probe=()=>s.evaluate(e=>{
      const c=e.getContext('2d'),full=c.getImageData(0,0,e.width,e.height).data,v=c.getImageData(136,254,28,18).data;
      let a=0,min=300,max=0;
      for(let y=44;y<194;y++)for(let x=0;x<300;x++){if(full[(y*300+x)*4+3]>127){a++;min=Math.min(min,x);max=Math.max(max,x);}}
      return {a,min,max,body:Array.from(v)};
   });
   const start=await probe();assert(start.a>15000&&start.min>12&&start.max<287);
   const z=await s.screenshot({path:path.join(out,mode+'-front.png')});
   for(const angle of [24,45,66,90,-90]){
     await p.locator('#idol-yaw').evaluate((n,v)=>{n.value=v;n.dispatchEvent(new Event('input',{bubbles:true}));},angle);
     assert.equal(await stage.getAttribute('data-frame'),String(Math.round(Math.abs(angle)/90*32)));
     assert.equal(await stage.getAttribute('data-direction'),angle<0?'left':'right');
     const q=await probe();
     assert(q.a>14000&&q.min>8&&q.max<289,JSON.stringify({angle,a:q.a,min:q.min,max:q.max}));
     assert.deepEqual(q.body,start.body,'center clasp below transition stays pixel-identical');
     assert.notDeepEqual(await s.screenshot({path:path.join(out,mode+'-'+angle+'.png')}),z);
   }
   await p.locator('#aster-stage button[data-yaw="0"]').click();assert.deepEqual(await s.screenshot(),z);
   await p.locator('#idol-play').click();
   await p.waitForFunction(()=>Math.abs(+document.querySelector('#idol-yaw').value)>60);
   await p.locator('#show-northbound').click();assert.equal(await p.locator('#idol-play').textContent(),'播放转头');
   await p.locator('#show-aster').click();
   assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   await p.screenshot({path:path.join(out,mode+'-page.png'),fullPage:true});
   if(mode==='desktop'){
    await p.waitForFunction(()=>Boolean(navigator.serviceWorker.controller),{},{timeout:25000});
    await c.setOffline(true);await p.reload();
    await p.locator('#mode-2d').click();await p.locator('#show-aster').click();
    await p.locator('#aster-stage[data-ready=true]').waitFor();
    await p.locator('#aster-stage button[data-yaw="90"]').click();
    assert.equal(await p.locator('#aster-stage').getAttribute('data-frame'),'32');
   }
   assert.deepEqual(err,[]);assert.deepEqual(outside,[]);await c.close();
  }
  console.log('Aster: five angles plus reset, moving canvas, stationary collar, preset playback and offline passed at desktop and emulated phone widths.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
