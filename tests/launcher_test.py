import json,re,subprocess,sys,time,unittest,urllib.request,socket
from pathlib import Path
from http.server import ThreadingHTTPServer,BaseHTTPRequestHandler
from threading import Thread
ROOT=Path(__file__).resolve().parents[1]
class Dummy(BaseHTTPRequestHandler):
 def do_GET(self):
  self.send_response(200);self.end_headers();self.wfile.write(b'OLD')
 def log_message(self,*a):pass
class Launcher(unittest.TestCase):
 def test_occupied_port_selects_new_server_without_stopping_old(self):
  old=ThreadingHTTPServer(('127.0.0.1',0),Dummy)
  port=old.server_port; t=Thread(target=old.serve_forever,daemon=True);t.start()
  p=None
  try:
   p=subprocess.Popen([sys.executable,'-u',str(ROOT/'serve.py'),'--port',str(port),'--launch','--no-browser'],cwd=ROOT,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True)
   line=p.stdout.readline();self.assertIn('http://127.0.0.1:',line,line)
   url=re.search(r'http://127\.0\.0\.1:\d+/',line).group(0);self.assertNotEqual(url,f'http://127.0.0.1:{port}/')
   with urllib.request.urlopen(url+'version.json',timeout=4) as r:
    self.assertEqual(json.load(r)['version'],'0.6.0');self.assertIn("connect-src 'none'",r.headers['content-security-policy'])
   with urllib.request.urlopen(url+'tools.html',timeout=4) as r:self.assertIn(b'Image tools',r.read())
   self.assertEqual(urllib.request.urlopen(f'http://127.0.0.1:{port}/',timeout=3).read(),b'OLD')
  finally:
   if p:p.terminate();p.wait(timeout=5);p.stdout.close()
   old.shutdown();old.server_close()
 def test_nonloopback_is_rejected(self):
  p=subprocess.run([sys.executable,str(ROOT/'serve.py'),'--host','0.0.0.0','--port','0','--no-browser'],cwd=ROOT,capture_output=True,text=True,timeout=5)
  self.assertNotEqual(p.returncode,0);self.assertIn('loopback',p.stderr)
if __name__=='__main__':unittest.main()
