import {readZip} from './zip.mjs';
self.addEventListener('message', async ({data}) => {
  try {
    const f=await readZip(data);
    self.postMessage({ok:true,files:f.map(file=>({file,relativePath:file.webkitRelativePath || file.name}))});
  } catch(err) { self.postMessage({ok:false,error:err?.message || 'ZIP 解压失败。'}); }
});
