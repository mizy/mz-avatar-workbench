import { Group, LoadingManager } from 'three';
import { MMDLoader, MMDAnimationHelper } from './vendor/mmd/loader.mjs';

const virtualRoot = 'https://mmd-files.invalid/';
const pathOf = file => file.webkitRelativePath || file.name;
const texture = /\.(?:png|jpe?g|webp|bmp|tga|sph|spa|gif)$/i;
const blank = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aC2kAAAAASUVORK5CYII=';

export const modelFiles = files => files.filter(f => /\.(pmx|pmd)$/i.test(f.name));
export const motionFiles = files => files.filter(f => /\.vmd$/i.test(f.name));
function localKey(path) { return path.normalize('NFC').toLowerCase(); }

export async function parseMMD(file, files) {
  const blobs = new Map(), missing = new Set();
  const resources = new Map();
  for (const f of files) if (texture.test(f.name)) {
    const key = localKey(pathOf(f));
    resources.set(key, resources.has(key) ? null : f);
  }
  const asURL = f => {
    if (!blobs.has(f)) blobs.set(f, URL.createObjectURL(f));
    return blobs.get(f);
  };
  const modelPath = pathOf(file).split('/').map(encodeURIComponent).join('/');
  return new Promise((resolve, reject) => {
    const manager = new LoadingManager();
    let mesh, failure;
    function finish() {
      blobs.forEach(u => URL.revokeObjectURL(u));
      if (!mesh) { reject(failure ?? Error('无法读取 PMX/PMD')); return; }
      const root = new Group();
      root.add(mesh);
      mesh.frustumCulled = false;
      root.updateMatrixWorld(true);
      resolve({root, mesh, format: 'mmd', warnings: [...missing]});
    }
    manager.onLoad = finish;
    manager.onError = url => { if (url !== virtualRoot + modelPath) missing.add(url.split('/').at(-1)); };
    manager.setURLModifier(raw => {
      if (raw === virtualRoot + modelPath) return asURL(file);
      if (/^data:image\/(?:png|jpeg|bmp|gif);base64,/i.test(raw)) return raw;
      if (raw.startsWith(virtualRoot)) {
        const key = localKey(decodeURIComponent(new URL(raw).pathname.slice(1)));
        const f = resources.get(key);
        if (f) return asURL(f);
        missing.add(key.split('/').at(-1));
      } else {
        missing.add('外部贴图已拦截');
      }
      return blank;
    });
    try {
      new MMDLoader(manager).load(virtualRoot + modelPath, value => { mesh = value; }, undefined,
        error => { failure = error; });
    } catch (error) {
      blobs.forEach(u => URL.revokeObjectURL(u));
      reject(error);
    }
  });
}
export async function readVMD(file, mesh) {
  const url = URL.createObjectURL(file);
  try {
    const clip = await new Promise((resolve, reject) => new MMDLoader().loadAnimation(url, mesh, resolve, undefined, reject));
    if (!clip.tracks.length || !(clip.duration > 0)) throw Error('这个 VMD 没有匹配该模型的可播放骨骼或表情轨道。');
    return clip;
  } finally { URL.revokeObjectURL(url); }
}
export function mmdPlayer(mesh, clip, stage, onFrame) {
  const helper = new MMDAnimationHelper({pmxAnimation:true});
  mesh.pose();
  helper.add(mesh, {animation:clip, physics:false});
  const mixer = helper.objects.get(mesh).mixer;
  let frame = 0, last = 0, speed = 1;
  const play = () => { if (frame) return; last = performance.now(); frame = requestAnimationFrame(tick); };
  function tick(now) {
    helper.update(Math.min((now - last) / 1000, 0.1) * speed);
    last = now;
    stage.invalidate();
    onFrame(mixer.clipAction(clip).time);
    frame = requestAnimationFrame(tick);
  }
  const pause = () => { cancelAnimationFrame(frame); frame = 0; };
  return {
    play, pause, playing:() => Boolean(frame), speed:value => { speed = value; },
    dispose() { pause(); helper.remove(mesh); mixer.stopAllAction(); mixer.uncacheRoot(mesh); mesh.pose(); stage.invalidate(); }
  };
}

export function prepareMmdMotion(mesh,clip) {
  const helper=new MMDAnimationHelper({pmxAnimation:true});
  mesh.pose();
  helper.add(mesh,{animation:clip,physics:false});
  const mixer=helper.objects.get(mesh).mixer, action=mixer.clipAction(clip);
  return {
    duration:clip.duration,
    sample(t) {
      action.paused=false;action.enabled=true;
      mixer.setTime(Math.min(t,Math.max(0,clip.duration-.00001)));
      helper.update(0);
    },
    dispose(){helper.remove(mesh);mixer.stopAllAction();mixer.uncacheRoot(mesh);mesh.pose();}
  };
}
