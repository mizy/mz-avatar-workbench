const A=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const base=process.env.BASE||'http://127.0.0.1:8772/';
(async()=>{
 const b=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-webgpu']});
 try{
  for(const [mobile,rigs] of [[false,['guide','uka','ember','lagoon','cc0','glb','mint','studioA']],[true,['uka','ember','mint','studioA']]]){
   const ctx=await b.newContext({viewport:mobile?{width:390,height:844}:{width:1440,height:900},reducedMotion:'reduce'});
   if(mobile)await ctx.addInitScript(()=>Object.defineProperty(Navigator.prototype,'gpu',{get:()=>undefined}));
   const p=await ctx.newPage(),errs=[],external=[];p.on('pageerror',e=>errs.push(e.message));
   p.on('request',r=>{if(r.url().startsWith('http')&&!r.url().startsWith(base))external.push(r.url());});
   await p.goto(base);await p.locator('#status').filter({hasText:'内置示例'}).waitFor();
   for(const key of rigs){
    if(key!=='guide')await p.locator(`[data-demo="${key}"]`).click();
    await p.waitForFunction(()=>document.querySelector('#display').getAttribute('aria-busy')==='false');
    for(const [title,min] of [['萨尔萨',18],['查尔斯顿',4.5],['街舞 Toprock',14.8],['印度舞',29.9]]){
     await p.getByRole('button',{name:title,exact:true}).click();
     const limit=()=>p.locator('#seek').getAttribute('max');
     try {await p.waitForFunction(n=>+document.querySelector('#seek').max>n,min,{timeout:15000});}
     catch(e){console.log(key,title,await p.locator('#motion-note').textContent(),errs);throw e;}
     A.equal(await p.locator('#loop').isChecked(),false);
     const canvas=p.locator('#display canvas');
     const frame=async t=>{
      await p.locator('#seek').evaluate((e,v)=>{e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));},t);
      await p.waitForTimeout(120);return canvas.screenshot();
     };
     const a=await frame(.35),c=await frame(1.6),d=await frame(+await limit()*.83);
     A.notDeepEqual(a,c);A.notDeepEqual(c,d);
     if(process.env.SHOTS&&!mobile&&title==='街舞 Toprock'){
      for(const [i,img] of [a,c,d].entries())fs.writeFileSync(path.join(process.env.SHOTS,key+'-'+i+'.png'),img);
     }
     console.log(key,title,await limit(),mobile?'WebGL2':'WebGPU');
    }
   }
   await p.waitForFunction(()=>!!navigator.serviceWorker.controller,{},{timeout:60000});
   await ctx.setOffline(true);await p.reload();
   await p.getByRole('button',{name:'萨尔萨',exact:true}).click();
   await p.waitForFunction(()=>+document.querySelector('#seek').max>18);
   for(const key of ['mint','studioA']){
    await p.locator(`[data-demo="${key}"]`).click();
    await p.waitForFunction(()=>document.querySelector('#display').getAttribute('aria-busy')==='false');
    await p.getByRole('button',{name:'印度舞',exact:true}).click();
    await p.waitForFunction(()=>+document.querySelector('#seek').max>=29.9);
   }
   A.deepEqual(errs,[]);A.deepEqual(external,[]);await ctx.close();
  }
 }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
