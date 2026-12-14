export const catalog = {
  studioA: {label:'深蓝工作室 · 全身版', model:'studio-a-dance.glb'},
  mint: {label:'卡通少年 · 全身骨骼', model:'mint-cartoon-rig.glb'},
  uka: {label:'乌卡 · Uka',model:'uka.zip',mmd:true,pack:true},
  guide: {label:'主页导览员',model:'home-guide.glb',studio:true},
  glb: {label:'潮汐机器人 · GLB', model:'lagoon.glb'},
  cc0: {label:'通用人偶 · CC0', model:'cc0-mannequin.glb'},
  lagoon: {label:'潮汐机器人 · MMD', model:'lagoon.pmx', mmd:true},
  ember: {label:'余烬机器人 · MMD', model:'ember.pmx', mmd:true},
};
export const ukaMotions = [
  ['stand','自然站姿'], ['03_smile','微笑'], ['08_surprise','惊讶'],
  ['16_thinking','思考'], ['01_happy','开心'], ['02_laugh','笑出声'],
  ['22_apology','道歉'], ['28_sleepy','打瞌睡'], ['00_normal','平静'],
];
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
  if(!response.ok)throw Error('角色资源尚未缓存，联网后点同一角色重试。');
  return new File([await response.blob()],name);
}
