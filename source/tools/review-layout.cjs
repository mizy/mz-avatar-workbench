/** Real-browser UI review: slim phone, standard phone, and desktop. */
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.BASE||'http://127.0.0.1:8796/';
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-webgpu']});
 try{
  for(const [width,height] of [[320,667],[390,844],[1440,900]]){
   const page=await browser.newPage({viewport:{width,height},reducedMotion:'reduce',serviceWorkers:'block'});
   const errors=[];page.on('pageerror',error=>errors.push(error.message));
   await page.goto(base);await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('内置示例'));
   const test=await page.evaluate(()=>{
    const b=id=>document.getElementById(id).getBoundingClientRect();
    const canvas=b('canvas'), play=b('play'), seek=b('seek'), nav=document.querySelector('.view-controls').getBoundingClientRect();
    return {overflow:document.documentElement.scrollWidth>innerWidth, canvasHeight:canvas.height, playBottom:play.bottom,
      seekBottom:seek.bottom, viewInCanvas:nav.top<canvas.bottom-2, inspectOpen:document.getElementById('inspect').open};
   });
   assert.equal(test.overflow,false,JSON.stringify(test));
   assert(test.playBottom<height&&test.seekBottom<height&&test.canvasHeight>=200,JSON.stringify(test));
   if(width<500)assert.equal(test.viewInCanvas,false);
   assert.equal(test.inspectOpen,false);
   await page.keyboard.press('Tab');
   assert.equal(await page.evaluate(()=>document.activeElement.textContent),'跳到工作区');
   await page.locator('#play').focus();
   assert(await page.locator('#play').evaluate(el=>el.matches(':focus-visible')&&getComputedStyle(el).outlineStyle!=='none'));
   await page.locator('#play').press('Enter');
   await page.waitForFunction(()=>+document.querySelector('#seek').value>.15);
   await page.locator('#play').click();
   await page.getByRole('button',{name:'侧面',exact:true}).click();
   assert.equal(await page.getByRole('button',{name:'侧面',exact:true}).getAttribute('aria-pressed'),'true');
   await page.locator('[data-demo="ember"]').click();
   await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('无需上传'));
   await page.locator('[data-pose="reach"]').click();
   await page.waitForFunction(()=>document.querySelector('[data-pose="reach"]').getAttribute('aria-pressed')==='true');
   await page.locator('#inspect summary').click();
   await page.locator('#show-skeleton').check();
   await page.locator('#speed').selectOption('2');
   await page.locator('#loop').uncheck();
   assert.equal(await page.locator('input[type=file]').count(),0);
   const fail = route=>route.fulfill({status:503,body:'fixture'});
   await page.route('**/assets/uka.zip',fail);
   await page.locator('[data-demo="uka"]').click();
   await page.waitForFunction(()=>document.querySelector('#status[data-error="true"]')?.textContent.includes('资源'));
   assert.equal(await page.locator('#stage-title').textContent(),'余烬机器人 · MMD');
   await page.unroute('**/assets/uka.zip',fail);
   await page.locator('[data-demo="glb"]').click();
   await page.waitForFunction(()=>document.querySelector('#status[data-error="false"]')?.textContent.includes('内置示例'));
   await page.locator('#install').click(); // Incognito has no native install prompt.
   assert(await page.locator('#install-help').isVisible());
   assert.deepEqual(errors,[]);
   console.log(width+'×'+height+' passed: first-screen playback, keyboard, pose, bone toggle, invalid file recovery, install help');
   await page.close();
  }
 }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
