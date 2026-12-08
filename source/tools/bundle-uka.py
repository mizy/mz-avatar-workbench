"""Bundle upstream Uka at the reviewed commit. Requires Python and Pillow."""
import io
import subprocess
import sys
from pathlib import Path
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED
from PIL import Image

source, target = map(Path,sys.argv[1:3])
rev = "659f0d1a740fec68bb2817dc9c694a35e7a15f12"
assert subprocess.check_output(["git","-C",str(source),"rev-parse","HEAD"],text=True).strip()==rev
def read(rel):
    # Read the reviewed object itself, not any working tree edits.
    return subprocess.check_output(["git","-C",str(source),"show",f"{rev}:{rel}"])
textures=["FP","acce","body","btm","eye","face","hair","hair_s01","iraira","top"]
clips=["stand","00_normal","01_happy","02_laugh","03_smile","08_surprise","16_thinking","22_apology","28_sleepy"]

with ZipFile(target,"w",compression=ZIP_DEFLATED,compresslevel=6) as bundle:
    def put(rel,data):
        bundle.writestr(ZipInfo(rel),data,compress_type=ZIP_DEFLATED,compresslevel=6)
    put("MS_Uka.pmx",read("MS_Uka.pmx"))
    for tex in textures:
        rel="tex/"+tex+".png"
        im=Image.open(io.BytesIO(read(rel)))
        if im.width>1024 or im.height>1024:
            im=im.convert("RGBA" if "A" in im.getbands() or "transparency" in im.info else "RGB")
            im.thumbnail((1024,1024),Image.Resampling.LANCZOS)
        bit=io.BytesIO();im.save(bit,format="PNG",optimize=True)
        put(rel,bit.getvalue())
    for name in clips:
        rel="motion/"+name+".vmd";put(rel,read(rel))
print(target.name,target.stat().st_size)
