const ROOT=new URL(self.registration.scope);
const PREFIX='avatar-workbench:'+ROOT.pathname+':';
const RELEASE='56b5126cae87cd9a2a14';
const CACHE=PREFIX+RELEASE;
const PATHS=["./app/audition.mjs","./app/dance-retarget.mjs","./app/glb.mjs","./app/idol-turn.mjs","./app/library.mjs","./app/main.mjs","./app/mmd.mjs","./app/parts-rig.mjs","./app/puppet.mjs","./app/stage.mjs","./app/studio-motions.mjs","./app/style.css","./app/vendor/mmd/loader.mjs","./app/zip-worker.mjs","./app/zip.mjs","./assets/a-pose.vmd","./assets/bow.vmd","./assets/cc0-mannequin.glb","./assets/cmu-breaking-85-11.bvh","./assets/cmu-charleston-93-08.bvh","./assets/cmu-indian-94-01.bvh","./assets/cmu-salsa-61-01.bvh","./assets/dance-groove.vmd","./assets/dance-pop.vmd","./assets/dance-sway.vmd","./assets/elbows.vmd","./assets/ember.pmx","./assets/greeting.vmd","./assets/home-guide.glb","./assets/icon-192.png","./assets/icon-512.png","./assets/idle.vmd","./assets/lagoon.glb","./assets/lagoon.pmx","./assets/look.vmd","./assets/mint-cartoon-rig.glb","./assets/no.vmd","./assets/nod.vmd","./assets/open.vmd","./assets/point.vmd","./assets/reach.vmd","./assets/stretch.vmd","./assets/studio-a-dance.glb","./assets/t-pose.vmd","./assets/uka.zip","./assets/wave.vmd","./index.html","./manifest.webmanifest","./notices.txt","./puppet-art/aster/body.webp","./puppet-art/aster/turn-atlas.webp","./puppet-art/northbound/boot.webp","./puppet-art/northbound/chest.webp","./puppet-art/northbound/forearm.webp","./puppet-art/northbound/hand.webp","./puppet-art/northbound/head.webp","./puppet-art/northbound/pelvis.webp","./puppet-art/northbound/shin.webp","./puppet-art/northbound/thigh.webp","./puppet-art/northbound/upper-arm.webp","./puppet-art/qingyuan/head.webp","./puppet-art/qingyuan/left-fore.webp","./puppet-art/qingyuan/left-hand.webp","./puppet-art/qingyuan/left-upper.webp","./puppet-art/qingyuan/rest.webp","./puppet-art/qingyuan/right-fore.webp","./puppet-art/qingyuan/right-hand.webp","./puppet-art/qingyuan/right-upper.webp","./puppet-art/qingyuan/torso.webp","./sw.js","./viewer/LICENSE-mz-3d-viewer.txt","./viewer/WORKBENCH-VERSION.json","./viewer/assets/edges.worker-BdiP0NWH.js","./viewer/assets/explode.worker-DL5n4MuP.js","./viewer/assets/section.worker-DnJ-S_9f.js","./viewer/assets/stl.worker-DkDfuJeV.js","./viewer/assets/vtp.worker-B8e7XX0W.js","./viewer/data.js","./viewer/index.js","./viewer/licenses/saxes.txt","./viewer/licenses/three-mesh-bvh.txt","./viewer/licenses/xmlchars.txt","./viewer/pressure-D2xyNUVf.js","./viewer/three/LICENSE.txt","./viewer/three/build/three.core.js","./viewer/three/build/three.module.js","./viewer/three/build/three.tsl.js","./viewer/three/build/three.webgpu.js","./viewer/three/examples/jsm/controls/ArcballControls.js","./viewer/three/examples/jsm/controls/OrbitControls.js","./viewer/three/examples/jsm/controls/TrackballControls.js","./viewer/three/examples/jsm/libs/draco/gltf/draco_decoder.js","./viewer/three/examples/jsm/libs/draco/gltf/draco_decoder.wasm","./viewer/three/examples/jsm/libs/draco/gltf/draco_wasm_wrapper.js","./viewer/three/examples/jsm/libs/fflate.module.js","./viewer/three/examples/jsm/libs/ktx-parse.module.js","./viewer/three/examples/jsm/libs/meshopt_decoder.module.js","./viewer/three/examples/jsm/libs/zstddec.module.js","./viewer/three/examples/jsm/lines/LineSegmentsGeometry.js","./viewer/three/examples/jsm/lines/webgpu/LineSegments2.js","./viewer/three/examples/jsm/loaders/3MFLoader.js","./viewer/three/examples/jsm/loaders/BVHLoader.js","./viewer/three/examples/jsm/loaders/DRACOLoader.js","./viewer/three/examples/jsm/loaders/GLTFLoader.js","./viewer/three/examples/jsm/loaders/KTX2Loader.js","./viewer/three/examples/jsm/loaders/MTLLoader.js","./viewer/three/examples/jsm/loaders/OBJLoader.js","./viewer/three/examples/jsm/loaders/TGALoader.js","./viewer/three/examples/jsm/math/ColorSpaces.js","./viewer/three/examples/jsm/utils/BufferGeometryUtils.js","./viewer/three/examples/jsm/utils/SkeletonUtils.js","./viewer/three/examples/jsm/utils/WorkerPool.js"];
const KNOWN=new Set(PATHS.map(p=>new URL(p,ROOT).href));
async function fetchShell(url){
  // Brief local-server connection resets must not leave the entire offline
  // shell uninstalled. Never retry missing files or accept a mismatched shell.
  for(let i=0;;i++){
    try{return await fetch(url,{cache:'reload'});}
    catch(e){if(i>=2)throw e;await new Promise(resolve=>setTimeout(resolve,120*(i+1)));}
  }
}
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const cache=await caches.open(CACHE);
  // Required shell and same-origin dependencies only; never user-selected blobs.
  try{
    for(let i=0;i<PATHS.length;i+=8)await Promise.all(PATHS.slice(i,i+8).map(async path=>{
      const key=new URL(path,ROOT), source=new URL(key);
      source.searchParams.set('release',RELEASE);
      const response=await fetchShell(source);
      if(!response.ok)throw Error('Unavailable app asset: '+path);
      if(path==='./index.html'&&!(await response.clone().text()).includes('name="workbench-release" content="'+RELEASE+'"')){
        throw Error('App shell does not match this release');
      }
      await cache.put(key,response);
    }));
    await self.skipWaiting();
  }
  catch(err){await caches.delete(CACHE);throw err;}
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const key of await caches.keys())if(key.startsWith(PREFIX)&&key!==CACHE)await caches.delete(key);
  await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
  const req=event.request,url=new URL(req.url);
  if(req.method!=='GET'||url.origin!==ROOT.origin)return;
  if(req.mode==='navigate' && [ROOT.pathname,new URL('index.html',ROOT).pathname].includes(url.pathname)){
    event.respondWith((async()=>{
      const cached=await (await caches.open(CACHE)).match(new URL('index.html',ROOT).href);
      return cached || fetch(req);
    })());
  }else if(KNOWN.has(url.href)){
    event.respondWith((async()=>(await caches.open(CACHE)).match(req).then(r=>r||fetch(req)))());
  }
});
