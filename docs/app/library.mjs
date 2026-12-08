export const catalog = {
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
export const poses = [
  ['a-pose','A-Pose'], ['t-pose','T-Pose'], ['reach','双手前伸'], ['greeting','招手定格'],
];
export async function readBuiltIn(name, signal) {
  const response=await fetch(new URL('../assets/'+name,import.meta.url),{signal});
  if(!response.ok)throw Error('内置素材暂时无法读取，请联网后重试。');
  return new File([await response.blob()],name);
}
