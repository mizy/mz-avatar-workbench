const a=require('node:assert/strict');
const base=process.env.BASE||'http://127.0.0.1:8772/';
const {chromium}=require('playwright');
const cases={
 mint:{model:'mint-cartoon-rig.glb',names:['HandL','HandR','ShinL','ShinR','FootL','FootR']},
 studioA:{model:'studio-a-dance.glb',names:['leftHand','rightHand','leftLowerLeg','rightLowerLeg','leftFoot','rightFoot']}
};
const key=process.env.RIG||'studioA';
a.ok(cases[key],'Unknown demo rig');
(async()=>{
 const b=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-webgpu']});
 try {
 const p=await b.newPage({viewport:{width:1440,height:900},reducedMotion:'reduce'});
 await p.goto(base);
 await p.locator('[data-demo='+key+']').click();
 await p.locator('#status').filter({hasText:'内置示例'}).waitFor();
 const report=await p.evaluate(async({key,model,names})=>{
  const {parseGLB}=await import('./app/glb.mjs');
  const {readBuiltIn}=await import('./app/library.mjs');
  const {dancesFor}=await import('./app/dance-retarget.mjs');
  const m=await parseGLB(await readBuiltIn(model));
  const bone=Object.fromEntries(names.map(name=>[name,m.root.getObjectByName(name)]));
  const counts={};
  m.root.traverse(o=>{
   if(!o.isSkinnedMesh)return;
   const ids=o.geometry.attributes.skinIndex,weights=o.geometry.attributes.skinWeight;
   for(let j=0;j<ids.count;j++)for(let c=0;c<4;c++){
    if(weights.getComponent(j,c)>.1){
     const nm=o.skeleton.bones[ids.getComponent(j,c)].name;
     counts[nm]=(counts[nm]||0)+1;
    }
   }
  });
  const result={counts,clips:[]};
  for(const anim of dancesFor(key,m)){
   const d=await anim.build(()=>true);
   d.sample(.01);const first=names.map(n=>bone[n].quaternion.clone());
   const max=names.map(()=>0);
   for(let f=1;f<=35;f++){
    d.sample(d.duration*f/36);
    for(let i=0;i<names.length;i++)max[i]=Math.max(max[i],first[i].angleTo(bone[names[i]].quaternion)*180/Math.PI);
   }
   result.clips.push({label:anim.label,max:Object.fromEntries(names.map((n,i)=>[n,Math.round(max[i])]))});
   d.dispose();
  }
  return result;
 },{key,...cases[key]});
 for(const q of report.clips)for(const [k,v] of Object.entries(q.max)){a.ok(v>8,q.label+k+v);a.ok(report.counts[k]>10);}
 await p.getByRole('button',{name:'印度舞',exact:true}).click();
 await p.waitForFunction(()=>+document.querySelector('#seek').max>=29.9);
 await p.locator('#seek').evaluate(e=>{e.value=12.6;e.dispatchEvent(new Event('input',{bubbles:true}));});
 await p.waitForTimeout(350);
 if(process.env.SHOT)await p.locator('#display canvas').screenshot({path:process.env.SHOT});
 console.log(JSON.stringify(report));
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
