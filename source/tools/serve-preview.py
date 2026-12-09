"""Serve the public tree or a separate private overlay on loopback only."""
import argparse
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit

p=argparse.ArgumentParser()
p.add_argument('--site',type=Path,required=True)
p.add_argument('--port',type=int,default=8772)
a=p.parse_args()
root=a.site.resolve()
if not (root/'index.html').is_file():raise SystemExit('Missing built workbench')
class Handler(SimpleHTTPRequestHandler):
 def end_headers(self):
  if urlsplit(self.path).path.startswith('/private-studio/'):
   self.send_header('Cache-Control','no-store')
   self.send_header('Cross-Origin-Resource-Policy','same-origin')
  super().end_headers()
 def send_head(self):
  if self.headers.get('Host')!=f'127.0.0.1:{a.port}':
   self.send_error(403);return
  raw=unquote(urlsplit(self.path).path).lstrip('/') or 'index.html'
  original=root/raw
  target=original.resolve()
  if root not in target.parents or not target.is_file() or any(part.startswith('.') for part in Path(raw).parts):
   self.send_error(404);return
  return super().send_head()
class Server(ThreadingHTTPServer):
 request_queue_size=64
with Server(('127.0.0.1',a.port),lambda *args,**kwargs:Handler(*args,directory=str(root),**kwargs)) as server:
 print(f'Preview http://127.0.0.1:{a.port}/',flush=True)
 server.serve_forever()
