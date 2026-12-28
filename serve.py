from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit
from threading import Thread
import argparse, errno, os, socket, webbrowser

ROOT=Path(__file__).resolve().parent/'public'
HEADERS={}
for line in (ROOT/'_headers').read_text(encoding='utf-8').splitlines():
 if line.startswith('  '): k,v=line.strip().split(':',1);HEADERS[k]=v.strip()
ROUTES={'/','/index.html','/image-cleaner.html','/404.html','/robots.txt','/sitemap.xml','/pdf.html','/tools.html','/pdf-tools.html','/documents.html','/security-tools.html','/workflow.html','/compare.html','/protect-photo.html','/dashboard.html','/secure-archive.html','/text-tools.html','/pdf-extras.html','/integrity.html','/media.html','/dual-share.html','/reports.html','/version.json'}

class Handler(SimpleHTTPRequestHandler):
 def __init__(self,*args,**kwargs): super().__init__(*args,directory=str(ROOT),**kwargs)
 def end_headers(self):
  for k,v in HEADERS.items():self.send_header(k,v)
  super().end_headers()
 def list_directory(self,path): self.send_error(404);return None
 def _valid(self):
  port=self.server.server_port
  if self.headers.get('Host') not in (f'127.0.0.1:{port}',f'localhost:{port}'):
   self.send_error(403,'Loopback host required');return False
  try:path=urlsplit(self.path).path
  except ValueError:self.send_error(400);return False
  if path not in ROUTES and not path.startswith('/assets/'):
   self.send_error(404);return False
  return True
 def do_HEAD(self):
  if self._valid():super().do_HEAD()
 def do_GET(self):
  if self._valid():super().do_GET()
 def log_message(self,*args):pass

Handler.extensions_map={**Handler.extensions_map,'.mjs':'text/javascript','.svg':'image/svg+xml','.css':'text/css','.json':'application/json'}

class LoopbackServer(ThreadingHTTPServer):
 # Windows SO_REUSEADDR can allow competing listeners on the same address.
 # Exclusive bind avoids silently routing to the older version.
 allow_reuse_address=os.name!='nt'
 def server_bind(self):
  if os.name=='nt' and hasattr(socket,'SO_EXCLUSIVEADDRUSE'):
   self.socket.setsockopt(socket.SOL_SOCKET,socket.SO_EXCLUSIVEADDRUSE,1)
  super().server_bind()

def main():
 p=argparse.ArgumentParser()
 p.add_argument('--port',type=int,default=8765)
 p.add_argument('--host',default='127.0.0.1',help='loopback only')
 p.add_argument('--launch',action='store_true',help='open a browser after the new server is bound; use a free port if occupied')
 p.add_argument('--no-browser',action='store_true')
 a=p.parse_args()
 if a.host!='127.0.0.1':p.error('loopback host 127.0.0.1 only')
 if not 0<=a.port<=65535:p.error('port must be 0–65535')
 try:server=LoopbackServer(('127.0.0.1',a.port),Handler)
 except OSError as e:
  # Windows WSAEADDRINUSE and standard POSIX EADDRINUSE. Never terminate or reuse another process.
  if not a.launch or (e.errno not in (errno.EADDRINUSE,10048,10013) and getattr(e,'winerror',None) not in (10048,10013)):raise
  server=LoopbackServer(('127.0.0.1',0),Handler)
 url=f'http://127.0.0.1:{server.server_port}/'
 print(f'CleanShare v0.6.0: {url}',flush=True)
 print('Keep this window open while you use CleanShare. Ctrl+C stops only this server.',flush=True)
 if a.launch and not a.no_browser:
  Thread(target=lambda:webbrowser.open(url),daemon=True).start()
 try:server.serve_forever()
 except KeyboardInterrupt:pass
 finally:server.server_close()
if __name__=='__main__':main()
