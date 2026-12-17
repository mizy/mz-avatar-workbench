const A=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const base=process.env.BASE||'http://127.0.0.1:8796/';
(async()=>{const b=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-webgpu']});try{
  for(const gl of [false,true]){
    const ctx=await b.newContext({viewport:{width:gl?390:1280,height:900},reducedMotion:'reduce'});
    if(gl)await ctx.addInitScript(()=>Object.defineProperty(Navigator.prototype,'gpu',{get:()=>undefined,configurable:true}));
    const p=await ctx.newPage(), errors=[],bad=[],other=[];
    p.on('pageerror',x=>errors.push(String(x))); p.on('response',r=>{if(r.status()>=400)bad.push(r.url());});
    p.on('request',r=>{if(r.url().startsWith('http')&&!r.url().startsWith(base))other.push(r.url());});
    p.on('console',x=>{if(x.type()==='error')console.log(x.text());});
    const text=async(q,t)=>{try{await p.waitForFunction(([q,t])=>document.querySelector(q)?.textContent.includes(t),[q,t],{timeout:12000});}catch(e){throw Error(q+' expected '+t+' '+await p.locator('#status').textContent()+' '+errors.join(';'));}};
    const select=async label=>p.locator('#clip').selectOption({label});
    const shot=async()=>{await p.waitForTimeout(80);return p.locator('#canvas').screenshot();};
    const pick=async key=>p.locator('[data-demo="'+key+'"]').click();
    const pose=async key=>{const q='[data-pose="'+key+'"]';await p.locator(q).click();await p.waitForFunction(q=>document.querySelector(q).getAttribute('aria-pressed')==='true',q);};
    const at=async v=>p.locator('#seek').evaluate((el,v)=>{el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}));},v);
    await p.goto(base);await text('#summary',gl?'WebGL 2':'WebGPU');await text('#status','内置示例');
    await pick('lagoon');await text('#stage-title','潮汐机器人 · MMD'); await text('#status','无需上传');
    // Dec 14 baseline includes the fourth CMU motion (Indian dance).
    A.equal(await p.locator('#clip option').count(),21);
    await pose('a-pose');const ap=await shot();await pose('t-pose');const tp=await shot();A.notDeepEqual(ap,tp);
    await pose('reach');const reach=await shot();A.notDeepEqual(tp,reach);
    if(!gl&&process.env.SHOT_DIR)fs.writeFileSync(path.join(process.env.SHOT_DIR,'pose-lagoon.png'),tp);
    await select('挥手问好');await p.waitForFunction(()=>+document.querySelector('#seek').value>.15);await p.locator('#play').click();
    await pick('ember');await text('#stage-title','余烬机器人 · MMD');await text('#status','无需上传');await pose('greeting');
    if(!gl&&process.env.SHOT_DIR)fs.writeFileSync(path.join(process.env.SHOT_DIR,'pose-ember.png'),await shot());
    await pick('cc0');await text('#stage-title','通用人偶 · CC0');await text('#status','内置示例');
    A.equal(await p.locator('#clip option').count(),11);await select('舞步');await p.waitForFunction(()=>+document.querySelector('#seek').value>.15);await p.locator('#play').click();
    await at(0);const first=await shot();await at(.65);const middle=await shot();A.notDeepEqual(first,middle);
    if(!gl&&process.env.SHOT_DIR)fs.writeFileSync(path.join(process.env.SHOT_DIR,'kinemiq.png'),middle);
    await p.waitForFunction(()=>!!navigator.serviceWorker.controller);await ctx.setOffline(true);await p.reload();await text('#status','内置示例');
    await pick('ember');await text('#status','无需上传');await pose('t-pose');await pick('cc0');await text('#status','内置示例');
    A.deepEqual(other,[]);A.deepEqual(errors,[]);A.deepEqual(bad,[]);
    console.log((gl?'WebGL/mobile':'WebGPU/desktop')+': both PMX, four VMD presets, CC0 model and offline checks passed');
    await ctx.close();
  }
}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1});
