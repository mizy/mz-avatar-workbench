const assert=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path');
const {chromium}=require('playwright');
const BASE=process.env.BASE||'http://127.0.0.1:8797/';
const dir=process.env.SHOT_DIR||'/tmp/avatar-parts-qa';
fs.mkdirSync(dir,{recursive:true});
(async()=>{
 const {RIG,PARTS,CLIPS_PARTS,partsPose,solveParts}=await import('../app/parts-rig.mjs');
 assert.equal(PARTS.length,9);assert.equal(RIG.length,15);
 for(const [clip,sec] of Object.entries(CLIPS_PARTS))for(let i=0;i<=100;i++){
  const m=solveParts(partsPose(clip,sec*i/100));
  for(const j of Object.values(m)){
   assert(j.deg>=j.range[0]&&j.deg<=j.range[1]);for(const u of [0,1])for(const v of [0,1]){const x=(u-j.pivot[0])*j.size[0]*(j.mirror?-1:1),y=(v-j.pivot[1])*j.size[1];const X=280+.91*(j.x+x*Math.cos(j.r)-y*Math.sin(j.r)-280),Y=72+.91*(j.y+x*Math.sin(j.r)+y*Math.cos(j.r));assert(X>4&&X<556&&Y>4&&Y<836,clip+' '+j.id+' '+X+' '+Y);}
   if(j.parent){const p=m[j.parent];assert(Math.abs(Math.hypot(j.x-p.x,j.y-p.y)-Math.hypot(...j.at))<1e-7,j.id);}
  }
 }
 const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-webgpu']});
 try{
 for(const [name,dim] of Object.entries({desktop:[1440,920],phone:[390,844]})){
  const c=await browser.newContext({viewport:{width:dim[0],height:dim[1]},reducedMotion:'reduce'});
  const p=await c.newPage(), err=[],outside=[];
  p.on('pageerror',e=>err.push(e.message));p.on('request',r=>{if(r.url().startsWith('http')&&!r.url().startsWith(BASE))outside.push(r.url());});
  await p.goto(BASE);await p.locator('#mode-2d').click();await p.locator('#show-northbound').click();
  await p.locator('#northbound-stage[data-ready=true]').waitFor({timeout:17000});
  assert(await p.locator('#qingyuan-stage').isHidden());
  const stage=p.locator('#parts-canvas'), still=await stage.screenshot({path:path.join(dir,name+'-rest.png')});
  const nonempty=await stage.evaluate(e=>{const d=e.getContext('2d').getImageData(0,0,e.width,e.height).data;return d.some((v,i)=>i%4===3&&v>230);});
  assert(nonempty);
  for(const [clip,t] of [['wave',1.4],['step',.77],['check',1.7]]){
   await p.locator('#parts-clip').selectOption(clip);
   await p.locator('#parts-seek').evaluate((e,t)=>{e.value=t;e.dispatchEvent(new Event('input',{bubbles:true}));},t);
   assert.notDeepEqual(still,await stage.screenshot({path:path.join(dir,name+'-'+clip+'.png')}));
  }
  await p.locator('#parts-bones').click();await stage.screenshot({path:path.join(dir,name+'-bones.png')});
  await p.locator('#parts-sheet').click();assert(await p.locator('#parts-play').isDisabled());
  assert.notDeepEqual(still,await stage.screenshot({path:path.join(dir,name+'-sheet.png')}));
  await p.locator('#parts-reset').click();assert(await p.locator('#parts-play').isEnabled());
  await p.locator('#parts-play').click();await p.waitForFunction(()=>+document.querySelector('#parts-seek').value>.25);
  await p.locator('#show-qingyuan').click();assert(await p.locator('#puppet').isVisible());
  assert(await p.locator('#parts-canvas').isHidden());
  await p.locator('#show-northbound').click();assert.equal(await p.locator('#parts-play').textContent(),'播放');
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await p.screenshot({path:path.join(dir,name+'-page.png'),fullPage:true});
  if(name==='desktop'){
   await p.waitForFunction(()=>Boolean(navigator.serviceWorker.controller),{},{timeout:25000});
   await c.setOffline(true);await p.reload();
   await p.locator('#mode-2d').click();await p.locator('#show-northbound').click();
   await p.locator('#northbound-stage[data-ready=true]').waitFor({timeout:17000});
   await p.locator('#parts-play').click();await p.waitForFunction(()=>+document.querySelector('#parts-seek').value>.25);
  }
  assert.deepEqual(err,[]);assert.deepEqual(outside,[]);await c.close();
 }
 }finally{await browser.close();}
 console.log('9 assets / 15 bodies / 14 attachment joints; desktop, emulated phone, scene controls and offline passed.');
})().catch(e=>{console.error(e);process.exitCode=1;});
