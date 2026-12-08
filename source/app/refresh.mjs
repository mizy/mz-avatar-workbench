const sw=navigator.serviceWorker;
const release=document.querySelector('meta[name=workbench-release]').content;
const script=new URL('../sw.js?release='+release,import.meta.url);
const fail=()=>{
  document.querySelector('#message').textContent='没能更新，联网后可以再试一次。';
  document.querySelector('#retry').hidden=false;
};
if(!sw)fail();
else{
  const go=()=>{
    if(sw.controller?.scriptURL===script.href){
      location.replace(new URL('../',import.meta.url));
    }
  };
  sw.addEventListener('controllerchange',go);
  sw.register(script,{scope:new URL('../',import.meta.url),updateViaCache:'none'}).then(go,fail);
  setTimeout(fail,45000);
}
