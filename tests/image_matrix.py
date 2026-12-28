from playwright.sync_api import sync_playwright,expect
from pathlib import Path
from PIL import Image
import subprocess,time,urllib.request,os,tempfile
root=Path(__file__).resolve().parents[1];server=subprocess.Popen(['python',str(root/'serve.py'),'--port','8771'],cwd=root,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
try:
 for _ in range(80):
  try:urllib.request.urlopen('http://127.0.0.1:8771/',timeout=1).close();break
  except Exception:time.sleep(.1)
 else:raise RuntimeError('server failed')
 with sync_playwright() as p:
  b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/tmp/chromium'),headless=True);ctx=b.new_context(accept_downloads=True,service_workers='block',viewport={'width':1280,'height':900});page=ctx.new_page();req=[];ctx.on('request',lambda r:req.append((r.method,r.url)));page.goto('http://127.0.0.1:8771/image-cleaner.html');expect(page.locator('#status')).to_contain_text('Ready',timeout=20000);start=len(req);ctx.set_offline(True)
  for name in ['transparent.png','palette.png','gray16.png','ordinary.jpg','progressive.jpg','with_metadata.jpg','ai-marker.png']:
   page.locator('#file').set_input_files(str(root/'tests/fixtures'/name));expect(page.locator('#status')).to_contain_text('Ready',timeout=20000);expect(page.locator('#image-security-status')).to_contain_text('validated');expect(page.locator('#image-security')).to_contain_text('Antivirus: not performed');
   if name=='ai-marker.png':expect(page.locator('#origin-status')).to_contain_text('Possible AI-generation metadata')
   if name=='ordinary.jpg':expect(page.locator('#origin-status')).to_have_text('Unknown')
   page.locator('#review').check();page.locator('#export').click();expect(page.locator('#result-status')).to_contain_text('Verified output',timeout=30000)
   with page.expect_download() as d:page.locator('#download').click()
   with tempfile.TemporaryDirectory() as tmp:
    out=Path(tmp)/'out.png';d.value.save_as(out);im=Image.open(out);assert not im.info;assert b'PRIVATE_ALPHA_CANARY' not in out.read_bytes();rgb=im.convert('RGB')
    if name in ['transparent.png','palette.png']:assert rgb.getpixel((0,0))==(255,255,255);assert rgb.getpixel((45,15))[1]>100
   print('PASS',name,flush=True)
  for name in ['unsupported.webp','unsupported.gif','unsupported.tiff','unsupported.svg','unsupported.heic','animated.png','privacy.pdf']:
   page.locator('#file').set_input_files(str(root/'tests/fixtures'/name));expect(page.locator('#image-security-status')).to_contain_text('Warning',timeout=20000);expect(page.locator('#download')).to_be_disabled();print('PASS reject',name,flush=True)
  assert not [r for r in req[start:] if r[1].startswith(('http:','https:'))];b.close();print('PASS image format matrix and offline security assessment',flush=True)
finally:server.terminate();server.wait(timeout=5)
