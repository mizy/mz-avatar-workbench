/** Run the real page on fresh desktop and emulated phone contexts. */
const assert=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path');
const {chromium}=require('playwright');
const base=process.env.BASE||'http://127.0.0.1:8796/';
const docs=path.resolve(__dirname,'../../docs');
const dst=process.env.SHOT_DIR||'/tmp/avatar-audition-qa';
fs.mkdirSync(dst,{recursive:true});
function minimal(name,json,bin){
 const j=Buffer.from(JSON.stringify(json));const pad=(4-j.length%4)%4, size=j.length+pad;
 const b=Buffer.alloc(20+size+(bin?8+bin.length:0),32);b.write('glTF');b.writeUInt32LE(2,4);
 b.writeUInt32LE(b.length,8);b.writeUInt32LE(size,12);b.write('JSON',16);j.copy(b,20);
 if(bin){b.writeUInt32LE(bin.length,20+size);b.writeUInt32LE(0x004e4942,24+size);bin.copy(b,28+size);}
 return {name,mimeType:'model/gltf-binary',buffer:b};
}
const tiny=()=>{
 const xyz=Buffer.alloc(36);
 [-.27,0,0,.27,0,0,0,.7,0].forEach((v,i)=>xyz.writeFloatLE(v,4*i));
 return minimal('static.glb',{asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0}],meshes:[{primitives:[{attributes:{POSITION:0},material:0}]}],materials:[{doubleSided:true,pbrMetallicRoughness:{baseColorFactor:[.92,.32,.1,1],metallicFactor:0}}],accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3',min:[-.27,0,0],max:[.27,.7,0]}],bufferViews:[{buffer:0,byteLength:36}],buffers:[{byteLength:36}]},xyz);
};
const has=async(p,id,s)=>{try{await p.waitForFunction(([i,x])=>document.getElementById(i).textContent.includes(x),[id,s],{timeout:25000});}catch(e){throw Error(id+' expected '+s+'; actual '+await p.locator('#'+id).textContent()+'; status '+await p.locator('#status').textContent());}};
const stage=p=>p.locator('#canvas').screenshot({animations:'disabled'});
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-webgpu']});
 try{
  for(const mode of ['desktop','phone']){
   const c=await browser.newContext({viewport:mode==='desktop'?{width:1440,height:920}:{width:390,height:844},reducedMotion:'reduce',serviceWorkers:'block'});
   if(mode==='phone')await c.addInitScript(()=>Object.defineProperty(Navigator.prototype,'gpu',{get:()=>undefined,configurable:true}));
   const p=await c.newPage(),err=[],outside=[],writes=[];
   p.on('pageerror',e=>err.push(e.message));p.on('request',r=>{if(r.url().startsWith('http')&&!r.url().startsWith(base))outside.push(r.url());if(r.method()!=='GET')writes.push(r.url());});
   await p.goto(base);
   await has(p,'status','内置示例');
   const backend=await p.locator('#summary').textContent();console.log(mode,backend);
   assert(backend.includes(mode==='desktop'?'WebGPU':'WebGL 2'),backend);
   assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
   const loc=p.locator('#local-model');
   await loc.setInputFiles(tiny());await has(p,'stage-title','static.glb');await has(p,'audition-facts','没有可用蒙皮');
   assert.equal(await p.locator('#probe-list button:enabled').count(),0);
   assert(await p.locator('#play').isDisabled());
   await loc.setInputFiles(minimal('external.glb',{asset:{version:'2.0'},buffers:[{uri:'https://example.invalid/stolen.bin',byteLength:36}]}));
   await has(p,'status','只接收自包含');
   assert.equal(await p.locator('#stage-title').textContent(),'static.glb');
   await p.locator('#remember-report').click();
   await loc.setInputFiles(path.join(docs,'assets','mint-cartoon-rig.glb'));
   await has(p,'audition-facts','有权重骨骼');await has(p,'comparison','static.glb');
   assert(await p.getByRole('button',{name:'逐指弯曲 · 不可运行',exact:true}).isDisabled());
   const toon=p.locator('#surface-style');
   const normal=await stage(p);
   await toon.selectOption('toon');
   await p.waitForTimeout(150);
   const shaded=await stage(p);fs.writeFileSync(path.join(dst,mode+'-toon.png'),shaded);fs.writeFileSync(path.join(dst,mode+'-original.png'),normal);assert.notDeepEqual(normal,shaded,'toon must change raster output');
   await toon.selectOption('original');await p.waitForTimeout(150);
   assert.deepEqual(normal,await stage(p),'style restoration must keep the same pose, view and raster');
   await p.getByRole('button',{name:'举臂',exact:true}).click();
   await has(p,'motion-note','检查肩');
   const rest=await stage(p);
   await p.locator('#seek').evaluate(e=>{e.value='0.6';e.dispatchEvent(new Event('input',{bubbles:true}));});
   await has(p,'time','0.60');
   assert.notDeepEqual(rest,await stage(p),'raise arm must change pose pixels');
   await p.locator('#test-note').fill('袖口核对');
   await p.locator('#test-bad').click();await has(p,'test-findings','18 帧');
   await p.locator('#compare-version').click();await has(p,'stage-title','static.glb');await has(p,'audition-facts','没有可用蒙皮');
   await p.locator('#compare-version').click();await has(p,'stage-title','mint-cartoon-rig.glb');await has(p,'test-findings','袖口核对');
   await p.locator('#test-findings button').click();await has(p,'time','0.60');
   await p.screenshot({path:path.join(dst,mode+'-3d.png'),fullPage:true});
   await p.locator('#mode-2d').click();
   assert(await p.locator('#workspace-3d').isHidden());
   assert(await p.locator('#puppet').isVisible());
   const seek2=async t=>p.locator('#seek-2d').evaluate((e,t)=>{e.value=String(t);e.dispatchEvent(new Event('input',{bubbles:true}));},t);
   const art=p.locator('#puppet');
   await p.locator('#puppet[data-ready=true]').waitFor({timeout:12000});
   const still=await art.screenshot({path:path.join(dst,mode+'-2d-idle.png')});
   await seek2(1.4);
   assert.notDeepEqual(await art.screenshot({path:path.join(dst,mode+'-2d-wave.png')}),still);
   await p.locator('#puppet-bones').click();
   assert(await p.locator('#p-skeleton').isVisible());
   const bones=await p.evaluate(()=>[...document.querySelectorAll('#p-bone-points circle')].map(n=>[+n.getAttribute('cx'),+n.getAttribute('cy')]));
   assert.equal(bones.length,9);
   const length=(i,j)=>Math.hypot(bones[i][0]-bones[j][0],bones[i][1]-bones[j][1]);
   for(const [s,e,w,u,v] of [[3,4,5,Math.hypot(77,262),Math.hypot(166,118)],[6,7,8,Math.hypot(76,262),Math.hypot(166,118)]]){assert(Math.abs(length(s,e)-u)<.001);assert(Math.abs(length(e,w)-v)<.001);}
   await art.screenshot({path:path.join(dst,mode+'-2d-bones.png')});
   await p.locator('#puppet-bones').click();
   assert(await p.locator('#p-skeleton').isHidden());
   for (const [clip,t] of [['speak',1.11],['turn',.80],['present',1.8]]) {
     await p.locator('#clip-2d').selectOption(clip);await seek2(t);
     assert.notDeepEqual(still,await art.screenshot({path:path.join(dst,mode+'-2d-'+clip+'.png')}),clip);
   }
   await p.locator('#clip-2d').selectOption('speak');
   await p.locator('#play-2d').click();await p.waitForFunction(()=>Number(document.getElementById('seek-2d').value)>.3);
   await p.locator('#play-2d').click();
   assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
   await p.screenshot({path:path.join(dst,mode+'-2d.png'),fullPage:true});
   await p.locator('#mode-3d').click();await has(p,'stage-title','mint-cartoon-rig.glb');await has(p,'time','0.60');
   assert.deepEqual(err,[]);assert.deepEqual(outside,[]);assert.deepEqual(writes,[]);
   await c.close();
  }
  const c=await browser.newContext({viewport:{width:1280,height:900},reducedMotion:'reduce'});
  const p=await c.newPage();
  await p.goto(base);await has(p,'status','内置示例');
  await p.waitForFunction(()=>Boolean(navigator.serviceWorker.controller),{},{timeout:25000});
  await c.setOffline(true);await p.reload();await has(p,'status','内置示例');await has(p,'network','离线可用');
  await p.locator('#mode-2d').click();assert(await p.locator('#puppet').isVisible());await p.locator('#puppet[data-ready=true]').waitFor({timeout:12000});await p.locator('#puppet-bones').click();assert(await p.locator('#p-skeleton').isVisible());await p.locator('#clip-2d').selectOption('present');await p.locator('#play-2d').click();await p.waitForFunction(()=>Number(document.getElementById('seek-2d').value)>.25);
  await p.locator('#mode-3d').click();await p.locator('#local-model').setInputFiles(tiny());await has(p,'stage-title','static.glb');
  assert(await p.getByRole('button',{name:'翻掌 · 不可运行',exact:true}).isDisabled());
  console.log('offline cached shell: 2D / 3D import and static fail-closed verified');
  await c.close();
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
