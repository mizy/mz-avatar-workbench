import { AnimationMixer, LoopOnce } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

export const MAX_GLB = 128 * 1024 * 1024;
export async function parseGLB(file) {
  if (file.size>MAX_GLB) throw Error('GLB 最大 128 MB。请减面或缩小贴图再试。');
  const bytes=await file.arrayBuffer(), v=new DataView(bytes);
  if(bytes.byteLength<20||v.getUint32(0,true)!==0x46546c67||v.getUint32(4,true)!==2||
     v.getUint32(8,true)!==bytes.byteLength||v.getUint32(16,true)!==0x4e4f534a||
     v.getUint32(12,true)>bytes.byteLength-20) throw Error('请使用有效的 glTF 2.0 二进制 GLB。');
  const spec=JSON.parse(new TextDecoder().decode(new Uint8Array(bytes,20,v.getUint32(12,true))));
  if([...(spec.buffers??[]),...(spec.images??[])].some(r=>r.uri && !r.uri.startsWith('data:')))
    throw Error('只接收自包含 GLB。请把外链贴图和缓冲区打包进文件。');
  if((spec.extensionsRequired??[]).includes('KHR_texture_basisu')) throw Error('暂不支持必须使用 KTX2 的文件，请导出内嵌 PNG／JPEG 贴图。');
  const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  let draco;
  if((spec.extensionsUsed??[]).includes('KHR_draco_mesh_compression')){
    draco=new DRACOLoader().setDecoderPath(new URL('../viewer/three/examples/jsm/libs/draco/gltf/',import.meta.url).href);
    loader.setDRACOLoader(draco);
  }
  try {
    const {scene,animations,parser}=await loader.parseAsync(bytes,'');
    const humanBones={};
    const canonical=spec.extensions?.VRMC_vrm?.humanoid?.humanBones??
      Object.fromEntries((spec.extensions?.VRM?.humanoid?.humanBones??[]).map(b=>[b.bone,{node:b.node}]));
    scene.traverse(o=>{
      const node=parser.associations.get(o)?.nodes;
      if(node===undefined)return;
      for(const [name,d] of Object.entries(canonical))if(d.node===node)humanBones[name]=o;
    });
    scene.scale.multiplyScalar(1000);
    scene.updateMatrixWorld(true);
    let found=false;
    scene.traverse(o=>{if(o.isMesh)found=true;if(o.isSkinnedMesh)o.frustumCulled=false;});
    if(!found)throw Error('这个 GLB 不包含可显示的网格。');
    return {format:'gltf',root:scene,sourceUnit:{label:'m',mmPerUnit:1000},animations,humanBones};
  } finally{draco?.dispose();}
}

export function prepareGltfMotion(root,clip) {
  const mixer=new AnimationMixer(root);
  const action=mixer.clipAction(clip).setLoop(LoopOnce,0);
  action.clampWhenFinished=true; action.play();
  return {
    duration:clip.duration,
    sample(t){action.paused=false;action.enabled=true;mixer.setTime(Math.min(t,Math.max(0,clip.duration-.00001)));},
    dispose(){mixer.stopAllAction();mixer.uncacheRoot(root);}
  };
}
