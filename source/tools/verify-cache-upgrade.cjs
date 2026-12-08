const A=require('node:assert/strict'),fs=require('node:fs');
const {chromium}=require('playwright');
const base=process.env.BASE, live=process.env.LIVE, next=process.env.NEXT;
if(!base||!live||!next)throw Error('BASE, LIVE and NEXT must point to the staging server, its served directory, and the replacement release');
(async()=>{
  const b=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-webgpu']});
  try{
    const context=await b.newContext();
    const p=await context.newPage(), errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    await p.goto(base);
    await p.getByText('经典 MMD 舞蹈来源',{exact:true}).waitFor();
    await p.waitForFunction(()=>!!navigator.serviceWorker.controller);
    fs.cpSync(next,live,{recursive:true});
    // An installed tab continues to show the old shell until its worker is replaced.
    A.equal(await p.getByText('经典 MMD 舞蹈来源',{exact:true}).count(),1);
    await p.goto(base+'refresh.html',{waitUntil:'domcontentloaded'});
    await p.waitForURL(base,{timeout:50000});
    await p.getByText('素材署名',{exact:true}).waitFor();
    A.equal(await p.getByText('经典 MMD 舞蹈来源',{exact:true}).count(),0);
    A.equal(await p.locator('a[href]:not([href="./"]):not([href^="#"]), [download]').count(),0);
    const scope=await p.evaluate(()=>navigator.serviceWorker.ready.then(reg=>reg.scope));
    A.equal(scope,base);
    await p.locator('[data-demo="uka"]').click();
    await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('原版模型与动作已就绪'));
    await p.getByRole('button',{name:'微笑',exact:true}).click();
    await p.waitForFunction(()=>+document.querySelector('#seek').value>.15);
    await context.setOffline(true);
    await p.reload();
    await p.getByText('素材署名',{exact:true}).waitFor();
    A.equal(await p.getByText('经典 MMD 舞蹈来源',{exact:true}).count(),0);
    A.deepEqual(errors,[]);
    console.log('Old installed workbench upgraded at the same scope; MMD plays and the new shell survives offline');
  }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
