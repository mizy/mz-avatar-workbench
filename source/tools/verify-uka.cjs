const A=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const url=process.env.BASE||'http://127.0.0.1:8772/';
(async()=>{const b=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-webgpu']});try{
for(const [w,h,gl] of [[1440,900,false],[390,844,true]]){
 const ctx=await b.newContext({viewport:{width:w,height:h},reducedMotion:'reduce'});if(gl)await ctx.addInitScript(()=>Object.defineProperty(Navigator.prototype,'gpu',{get:()=>undefined}));
 const p=await ctx.newPage(),errors=[],other=[];p.on('pageerror',e=>errors.push(e.message));p.on('console',x=>{if(x.type()==='error')console.log(x.text().slice(0,250));});
 p.on('request',r=>{if(r.url().startsWith('http')&&!r.url().startsWith(url))other.push(r.url());});
 const text=async(q,s)=>{try{await p.waitForFunction(([q,s])=>document.querySelector(q).textContent.includes(s),[q,s],{timeout:process.env.BASE?100000:35000})}catch(e){console.log('status',await p.locator('#status').textContent(),errors);throw e;}};
 const frame=async value=>{await p.locator('#seek').evaluate((e,v)=>{e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));},value);await p.waitForTimeout(160);return p.locator('#canvas').screenshot();};
 await p.goto(url);await text('#status','内置示例');A.equal(await p.locator('input[type=file]').count(),0);
 await p.locator('[data-demo="uka"]').click();await text('#status','原版模型与动作已就绪');await text('#summary',gl?'WebGL 2':'WebGPU');console.log(await p.locator('#summary').textContent());
 A.equal(await p.locator('a[href]:not([href="./"]):not([href^="#"]), [download]').count(),0);
 await p.locator('#credits summary').click();
 A.match(await p.locator('#credits').innerText(),/CC BY 4\.0/);
 await p.locator('#credits summary').click();
 A.equal(await p.locator('#clip option').count(),9);
 await p.getByRole('button',{name:'微笑',exact:true}).click();await p.waitForFunction(()=>+document.querySelector('#seek').value>.15);
 const a=await frame(0),c=await frame(.8);A.notDeepEqual(a,c);
 await p.locator('#clip').selectOption({label:'思考'});await p.waitForFunction(()=>+document.querySelector('#seek').value>.15);
 const d=await frame(1.2);A.notDeepEqual(a,d);
 if(process.env.SHOT_DIR)fs.writeFileSync(path.join(process.env.SHOT_DIR,'uka-'+w+'.png'),await p.screenshot());
 await p.locator('[data-demo="ember"]').click();await text('#status','无需上传');await p.getByRole('button',{name:'左右律动',exact:true}).click();await p.waitForFunction(()=>+document.querySelector('#seek').value>.15);
 await p.waitForFunction(()=>!!navigator.serviceWorker.controller,{},{timeout:process.env.BASE?100000:35000});
 await ctx.setOffline(true);await p.reload();await text('#status','内置示例');await p.locator('[data-demo="uka"]').click();await text('#status','原版模型与动作已就绪');
 A.deepEqual(errors,[]);A.deepEqual(other,[]);console.log(w+'px: original PMX, 9 VMDs, altered pixels, offline passed');await ctx.close();
}
}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1});
