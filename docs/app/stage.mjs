import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
const backdrop = 0x172b38;

// A stage-only material swap. The source texture, skin, UVs, transparency and
// animation remain intact. Restore originals before either renderer disposes.
export function createSurfaceStyle(root){
  let original, replacements, ramp;
  function restore(){
    if(!original)return;
    for(const [mesh,m] of original)mesh.material=m;
    for(const m of replacements.values())m.dispose();
    ramp.dispose();original=replacements=ramp=undefined;
  }
  return {restore,set(mode){
    if(mode!=='toon'){restore();return;}
    if(original)return;
    original=new Map();replacements=new Map();
    ramp=new THREE.DataTexture(new Uint8Array([44,115,205,255]),4,1,THREE.RedFormat);
    ramp.minFilter=ramp.magFilter=THREE.NearestFilter;ramp.generateMipmaps=false;ramp.needsUpdate=true;
    const make=m=>{
      if(!m)return m;
      if(replacements.has(m))return replacements.get(m);
      const t=new THREE.MeshToonMaterial({color:m.color??0xffffff,gradientMap:ramp,
        map:m.map??null,alphaMap:m.alphaMap??null,alphaTest:m.alphaTest??0,
        transparent:!!m.transparent,opacity:m.opacity??1,side:m.side,depthWrite:m.depthWrite,
        vertexColors:!!m.vertexColors,toneMapped:false,
        emissive:m.emissive??0x000000,emissiveMap:m.emissiveMap??null,emissiveIntensity:m.emissiveIntensity??1});
      t.name='Toon preview';replacements.set(m,t);return t;
    };
    root.traverse(o=>{if(!o.isMesh||!o.material)return;original.set(o,o.material);
      o.material=Array.isArray(o.material)?o.material.map(make):make(o.material);});
  }};
}

export async function openStage(canvas) {
  const sdk = await import('../viewer/index.js');
  if (navigator.gpu) {
    try {
      const {createModelViewer} = sdk;
      const viewer = await createModelViewer(canvas,{edges:false,background:backdrop});
      const {stage}=viewer;
      stage.setGridVisible(false);
      stage.setProjection('orthographic');
      const lights=stage.lighting?.lights ?? [];
      const levels=lights.map(l=>l.intensity);
      stage.setEnvironment(false);
      return {
        badge:'WebGPU',
        load(model,name){
          lights.forEach((l,i)=>l.intensity=levels[i]*(model.format==='mmd'?.27:.65));
          const handle=stage.addModel(model,name);
          stage.setActiveMaterial('original');
          handle.surfaceStyle=createSurfaceStyle(model.root);
          return handle;
        },
        remove(handle){handle.surfaceStyle.restore(); stage.removeModel(handle.id); },
        style(handle,key){handle.surfaceStyle.set(key);stage.requestRender();},
        view(direction){ stage.setViewDirection(direction,false); stage.requestRender(); },
        layer(obj){ stage.scene.add(obj); stage.requestRender(); },
        invalidate(){stage.requestRender();}
      };
    } catch {
      // A canvas bound to WebGPU cannot be repurposed for WebGL. Use a fresh node.
      const next=canvas.cloneNode(false);
      canvas.replaceWith(next); canvas=next;
    }
  }
  return openWebGL(canvas,sdk);
}
// The MMD loader uses a WebGPU NodeMaterial. WebGL preserves color/maps with Phong instead.
function useWebGLMaterials(root) {
  const replacements=new Map();
  const convert=m=>{
    if(!m.isNodeMaterial)return m;
    if(replacements.has(m))return replacements.get(m);
    const compatible=new THREE.MeshPhongMaterial({
      color:m.color, emissive:m.emissive, specular:m.specular, shininess:m.shininess,
      map:m.map, alphaMap:m.alphaMap, opacity:m.opacity, transparent:m.transparent,
      depthWrite:m.depthWrite, side:m.side, alphaTest:m.alphaTest
    });
    compatible.name=m.name;
    replacements.set(m,compatible);return compatible;
  };
  root.traverse(o=>{
    if(o.isMesh)o.material=Array.isArray(o.material)?o.material.map(convert):convert(o.material);
  });
  for(const m of replacements.keys()) {
    m.gradientMap?.dispose();
    m.dispose(); // Maps adopted by the compatibility material stay alive.
  }
}
function openWebGL(canvas,{AnimatedDepthBounds,ViewDepthBounds}) {
  const gl=canvas.getContext('webgl2',{antialias:true,alpha:false});
  if(!gl) throw new Error('浏览器未提供 WebGPU 或 WebGL 2。请开启硬件加速，或用支持 3D 的浏览器。');
  const renderer=new THREE.WebGLRenderer({canvas,context:gl,antialias:true});
  renderer.outputColorSpace=THREE.SRGBColorSpace;
  renderer.toneMapping=THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure=1.14;
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1,2));
  const scene=new THREE.Scene(); scene.background=new THREE.Color(backdrop);
  const camera=new THREE.OrthographicCamera(-1,1,1,-1,.01,100);
  const controls=new OrbitControls(camera,canvas);
  controls.enableDamping=false;
  const ambient=new THREE.HemisphereLight(0xd9fbf2,0x405260,1.37);
  const key=new THREE.DirectionalLight(0xffe0c3,2.05); key.position.set(-3,5,6);
  const rim=new THREE.DirectionalLight(0x9ecbfd,1.1); rim.position.set(4,3,-6);
  scene.add(ambient,key,rim);
  let h=1, dist=6, anim=0, activeRoot;
  const pose = new AnimatedDepthBounds(), depth = new ViewDepthBounds();
  const invalidate=()=>{
    if (!anim) anim=requestAnimationFrame(()=>{
      anim=0; if(activeRoot)depth.apply(camera,[pose.update(activeRoot)]);
      renderer.render(scene,camera);
    });
  };
  controls.addEventListener('change',invalidate);
  const resize=()=>{
    const w=Math.max(1,canvas.clientWidth),hp=Math.max(1,canvas.clientHeight);
    renderer.setSize(w,hp,false);
    const a=w/hp, ext=h*Math.max(1,.72/a);
    camera.left=-ext*a;camera.right=ext*a;camera.top=ext;camera.bottom=-ext;
    camera.updateProjectionMatrix();invalidate();
  };
  new ResizeObserver(resize).observe(canvas);
  function view(direction) {
    camera.position.copy(new THREE.Vector3(...direction).normalize().multiplyScalar(dist).add(controls.target));
    // View buttons should reframe but never inherit a wildly zoomed prior camera.
    camera.zoom=1;camera.updateProjectionMatrix();controls.update();invalidate();
  }
  return {
    badge:'WebGL 2',
    load(model) {
      const root=model.root;if(model.format==='mmd')useWebGLMaterials(root);scene.add(root);root.updateMatrixWorld(true);
      const bb=new THREE.Box3().setFromObject(root,true);
      if (bb.isEmpty()) {root.removeFromParent();throw Error('模型没有可显示的网格。');}
      const size=bb.getSize(new THREE.Vector3()); const extent=Math.max(...size.toArray(),.001);
      h=Math.max(size.y*.63,size.x*.62,size.z*.62);
      bb.getCenter(controls.target);
      camera.near=Math.max(.0001,extent*.002);camera.far=extent*20;dist=extent*3;
      ambient.intensity=model.softLighting?1.05:model.format==='mmd'?.44:1.37;
      key.intensity=model.softLighting?1.28:model.format==='mmd'?.54:2.05;
      rim.intensity=model.softLighting?.34:model.format==='mmd'?.14:1.1;
      activeRoot=root;resize();view([0,0,1]);
      return {root,surfaceStyle:createSurfaceStyle(root)};
    },
    remove(handle){handle.surfaceStyle.restore();pose.dispose();activeRoot=undefined;disposeRoot(handle.root);invalidate();},
    style(handle,key){handle.surfaceStyle.set(key);invalidate();},
    view,
    layer(obj){scene.add(obj);invalidate();},
    invalidate
  };
}
export function disposeRoot(root) {
  root.removeFromParent();
  const seen=new Set();
  function free(o){ if(o&&!seen.has(o)){seen.add(o);o.dispose?.();} }
  root.traverse(node=>{
    free(node.geometry);free(node.skeleton);
    const materials=Array.isArray(node.material)?node.material:[node.material];
    for(const m of materials) if(m){
      for(const v of Object.values(m)) if(v?.isTexture)free(v);
      free(m);
    }
  });
}
