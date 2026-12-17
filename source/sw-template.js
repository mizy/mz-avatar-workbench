const ROOT=new URL(self.registration.scope);
const PREFIX='avatar-workbench:'+ROOT.pathname+':';
const RELEASE='__STAMP__';
const CACHE=PREFIX+RELEASE;
const PATHS=__ASSETS__;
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
