export const catalog = {
  guide: {label:'主页导览员',model:'home-guide.glb',studio:true},
  glb: {label:'潮汐机器人 · GLB', model:'lagoon.glb'},
  cc0: {label:'通用人偶 · CC0', model:'cc0-mannequin.glb'},
  lagoon: {label:'潮汐机器人 · MMD', model:'lagoon.pmx', mmd:true},
  ember: {label:'余烬机器人 · MMD', model:'ember.pmx', mmd:true},
};
export const motions = [
  ['idle','轻微待机'], ['wave','挥手问好'], ['nod','点头'], ['no','摇头'],
  ['look','左右观察'], ['open','张开双臂'], ['bow','鞠躬'], ['point','指向'],
  ['stretch','伸展'], ['elbows','屈肘'],
];
export const dances = [
  ['dance-groove','左右律动'], ['dance-pop','节拍弹跳'], ['dance-sway','双拍摇摆'],
];
export const poses = [
  ['a-pose','A-Pose'], ['t-pose','T-Pose'], ['reach','双手前伸'], ['greeting','招手定格'],
];
export async function readBuiltIn(name, signal) {
  const response=await fetch(new URL('../assets/'+name,import.meta.url),{signal});
  if(!response.ok)throw Error('内置素材暂时无法读取，请联网后重试。');
  return new File([await response.blob()],name);
}


const localBase=new URL('../_local/',import.meta.url);
export async function readLocalCatalog(){
  if(location.hostname!=='127.0.0.1'||(location.port!=='8772'&&!new URLSearchParams(location.search).has('local')))return [];
  const response=await fetch(new URL('catalog.json',localBase),{cache:'no-store',credentials:'same-origin'});
  return response.ok?response.json():[];
}
export async function readLocalCharacter(entry,signal){
  const root=new URL(encodeURIComponent(entry.id)+'/',localBase);
  const get=async path=>{
    const parts=path.split('/');
    if(parts.some(part=>!part||part.startsWith('.')||/[\\\u0000-\u001f]/.test(part)))throw Error('本机素材路径无效。');
    const res=await fetch(new URL(parts.map(encodeURIComponent).join('/'),root),{signal,redirect:'error',cache:'no-store'});
    if(!res.ok)throw Error('本机角色资源未找到。');
    const file=new File([await res.blob()],parts.at(-1));
    Object.defineProperty(file,'webkitRelativePath',{value:path});
    return file;
  };
  if(!entry.files)return {file:await get(entry.model)};
  const files=[];
  for(let i=0;i<entry.files.length;i+=5)files.push(...await Promise.all(entry.files.slice(i,i+5).map(get)));
  const file=files.find(x=>x.webkitRelativePath===entry.model);
  if(!file)throw Error('本机角色缺少主模型。');
  return {file,files};
}
