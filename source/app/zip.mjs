// Decode bounded, explicit local ZIP entries without extracting files to disk.
import {unzipSync} from '../viewer/three/examples/jsm/libs/fflate.module.js';

const MiB=1024*1024;
const allow=/\.(?:pmx|pmd|vmd|png|jpe?g|webp|bmp|tga|sph|spa|gif)$/i;
const decoder=new TextDecoder();
function safe(name) {
  const n=name.replaceAll('\\','/').normalize('NFC');
  if (n.length>480 || n.startsWith('/') || /^[A-Za-z]:/.test(n) || /[\u0000-\u001f]/.test(n) ||
      n.split('/').some(s=>s==='..'||s==='.')) throw Error('压缩包含异常文件路径。');
  return n;
}
export function checkLocalFiles(files) {
  const relevant=files.filter(f=>allow.test(f.name));
  if(relevant.length>512 || relevant.reduce((a,f)=>a+f.size,0)>250*MiB) throw Error('模型和贴图最大合计 250 MB、512 个文件。');
  for(const f of relevant){safe(f.webkitRelativePath || f.name);if(f.size>100*MiB)throw Error('MMD 单个文件最大 100 MB。');}
  return relevant;
}
export async function readZip(file) {
  if(file.size>100*MiB)throw Error('ZIP 最大 100 MB。');
  const bytes=new Uint8Array(await file.arrayBuffer());
  const v=new DataView(bytes.buffer);
  let e=-1;
  for(let i=bytes.length-22;i>=Math.max(0,bytes.length-65557);i--)if(v.getUint32(i,true)===0x06054b50 && i+22+v.getUint16(i+20,true)===bytes.length){e=i;break;}
  if(e<0||v.getUint16(e+4,true)||v.getUint16(e+6,true)) throw Error('请使用单卷、未加密的普通 ZIP。');
  const count=v.getUint16(e+10,true), dirSize=v.getUint32(e+12,true);
  if(count!==v.getUint16(e+8,true)||count>512)throw Error('ZIP 文件条目过多。');
  let off=v.getUint32(e+16,true), total=0;
  const dirEnd=off+dirSize, accepted=new Map(), normalized=new Set();
  if(dirEnd!==e)throw Error('ZIP 索引不完整或不支持 ZIP64。');
  for(let k=0;k<count;k++){
    if(off+46>e||v.getUint32(off,true)!==0x02014b50)throw Error('ZIP 索引不完整。');
    const flags=v.getUint16(off+8,true),method=v.getUint16(off+10,true);
    const packed=v.getUint32(off+20,true),size=v.getUint32(off+24,true);
    const fn=v.getUint16(off+28,true), extra=v.getUint16(off+30,true), comment=v.getUint16(off+32,true);
    const next=off+46+fn+extra+comment;
    if(next>e||flags&1||![0,8].includes(method))throw Error('ZIP 包含不支持的压缩、加密或异常条目。');
    // UTF-8 is standard; older Japanese MMD archives commonly store CP932.
    const raw=bytes.subarray(off+46,off+46+fn);
    const utf=decoder.decode(raw);
    const name=safe((flags&0x800)||!utf.includes('�')?utf:new TextDecoder('shift_jis').decode(raw));
    if(!name.split('/').some(s=>s.startsWith('.')||s==='__MACOSX')&&allow.test(name)){
      if(size>100*MiB || (packed===0 && size>0) || (size>20*MiB && size>packed*300)) throw Error('ZIP 解压后体积或压缩率超限。');
      total+=size;
      if(total>250*MiB || normalized.has(name.toLowerCase()))throw Error('ZIP 解压后体积超限或存在重名文件。');
      normalized.add(name.toLowerCase());
      // fflate provides the Unicode/CP437-decoded name to its filter. Use the
      // matching central-directory order and size rather than a filename guess.
      accepted.set(k,{name,size,packed,crc:v.getUint32(off+16,true)});
    }
    off=next;
  }
  if(off!==e)throw Error('ZIP 索引长度异常。');
  let i=0;
  const decoded=new Map();
  const raw=unzipSync(bytes,{filter(info){
    const pick=accepted.get(i++);
    if(!pick)return false;
    if(decoded.has(info.name)||info.originalSize!==pick.size||info.size!==pick.packed)
      throw Error('ZIP 条目名称或体积不一致。');
    decoded.set(info.name,pick);
    return true;
  }});
  const out=[];
  for(const [key,data] of Object.entries(raw)){
    const pick=decoded.get(key);
    if(!pick||data.length!==pick.size||crc32(data)!==pick.crc)throw Error('ZIP 文件校验失败。');
    const f=new File([data],pick.name.split('/').at(-1));
    Object.defineProperty(f,'webkitRelativePath',{value:pick.name});
    out.push(f);
  }
  if(out.length!==accepted.size)throw Error('ZIP 文件未完整解压。');
  return checkLocalFiles(out);
}
const t=Array.from({length:256},(_,i)=>{for(let k=0;k<8;k++)i=(i>>>1)^(i&1?0xedb88320:0);return i;});
function crc32(data){let n=0xffffffff;for(const x of data)n=(n>>>8)^t[(n^x)&255];return (n^0xffffffff)>>>0;}
