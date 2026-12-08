"""Serve built workbench plus an existing local avatar catalog, loopback only.

Only explicit model / texture / motion files enumerated by the catalog are served.
Reference images, voice, reports, and other paths are never mounted.
"""
import argparse, json, mimetypes, re
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from pathlib import Path, PurePosixPath
from urllib.parse import unquote, urlsplit

p=argparse.ArgumentParser()
p.add_argument('--site',type=Path,required=True)
p.add_argument('--library',type=Path,required=True)
p.add_argument('--port',type=int,default=8772)
args=p.parse_args()
site=args.site.resolve()
root=args.library.resolve()
if not (site/'index.html').is_file():raise SystemExit('Missing built workbench')
textures={'.png','.jpg','.jpeg','.webp','.tga','.bmp','.sph','.spa','.gif'}
assets={}
entries=[]
def member(folder,value,extensions):
 if not isinstance(value,str) or len(value)>420 or '\\' in value or any(ord(c)<32 for c in value): return None
 pp=PurePosixPath(value)
 if pp.is_absolute() or not pp.parts or any(x.startswith('.') for x in pp.parts) or pp.suffix.lower() not in extensions:return None
 actual=(folder/pp).resolve()
 if folder not in actual.parents or not actual.is_file():return None
 return pp.as_posix(),actual

for raw in json.loads((root/'catalog.json').read_text()):
 id=raw.get('id','')
 name=raw.get('name','')
 if not re.fullmatch(r'[a-z0-9-]{1,75}',id) or not isinstance(name,str) or not name or id in assets:continue
 folder=(root/id).resolve()
 if folder.parent!=root:continue
 if raw.get('kind')=='mmd':
  model=member(folder,raw.get('model'),{'.pmx','.pmd'})
  if not model:continue
  files={}
  for path in raw.get('files',[])[:150]:
   item=member(folder,path,textures|{'.pmx','.pmd','.vmd'})
   if item:files[item[0]]=item[1]
  files[model[0]]=model[1]
  assets[id]=files
  entries.append({'id':id,'name':name,'model':model[0],'files':list(files),'rigged':True})
 else:
  src=raw.get('src','')
  if not isinstance(src,str) or not src.startswith(id+'/'):continue
  model=member(folder,src[len(id)+1:],{'.glb'})
  if not model:continue
  assets[id]={model[0]:model[1]}
  entries.append({'id':id,'name':name,'model':model[0],'rigged':bool(raw.get('rigged'))})

class LocalHandler(SimpleHTTPRequestHandler):
 def send_head(self):
  if self.headers.get('Host')!=f'127.0.0.1:{args.port}':self.send_error(403);return
  decoded=unquote(urlsplit(self.path).path)
  if decoded.startswith('/_local/'):
   # Reject cross-site and cross-origin requests; clients must load this page directly from loopback.
   if self.headers.get('Sec-Fetch-Site') not in ('same-origin','none',None):
    self.send_error(403);return
   if decoded=='/_local/catalog.json':
    from io import BytesIO
    data=json.dumps(entries,ensure_ascii=False).encode()
    return self.stream(BytesIO(data),len(data),'application/json; charset=utf-8')
   id,_,name=decoded[len('/_local/'):].partition('/')
   candidate=assets.get(id,{}).get(name)
   if not candidate:self.send_error(404);return
   return self.stream(candidate.open('rb'),candidate.stat().st_size,mimetypes.guess_type(candidate)[0] or 'application/octet-stream')
  path=decoded.lstrip('/') or 'index.html'
  if any(part.startswith('.') for part in PurePosixPath(path).parts):
   self.send_error(404);return
  candidate=(site/path).resolve()
  if site not in candidate.parents or not candidate.is_file():self.send_error(404);return
  return super().send_head()
 def stream(self,stream,size,mime):
  self.send_response(200);self.send_header('Content-Type',mime);self.send_header('Content-Length',str(size))
  self.send_header('Cache-Control','no-store');self.send_header('Cross-Origin-Resource-Policy','same-origin')
  self.end_headers()
  return stream

class LocalServer(ThreadingHTTPServer):
 request_queue_size=64

with LocalServer(('127.0.0.1',args.port),lambda *a,**kw:LocalHandler(*a,directory=str(site),**kw)) as s:
 print(f'Workstation: http://127.0.0.1:{args.port}/',flush=True)
 s.serve_forever()
