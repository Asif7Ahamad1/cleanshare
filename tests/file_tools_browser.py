from pathlib import Path
from playwright.sync_api import sync_playwright, expect
from PIL import Image
from pypdf import PdfReader
import fitz, os, tempfile, subprocess, time, urllib.request, random
root=Path(__file__).resolve().parents[1]
server=subprocess.Popen(['python',str(root/'serve.py'),'--port','8774'],cwd=root,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
base='http://127.0.0.1:8774'
try:
 for _ in range(80):
  try:urllib.request.urlopen(base+'/tools.html',timeout=1).close();break
  except Exception:time.sleep(.1)
 else:raise RuntimeError('server failed')
 with tempfile.TemporaryDirectory() as tmp,sync_playwright() as p:
  tmp=Path(tmp)
  r=random.Random(42)
  noisy=Image.frombytes('RGB',(1200,900),r.randbytes(1200*900*3));noisy.save(tmp/'noisy.jpg',quality=96,comment=b'PRIVATE_SYNTHETIC_CANARY')
  Image.new('RGB',(240,120),(230,50,30)).save(tmp/'red.png')
  Image.new('RGB',(120,240),(20,60,220)).save(tmp/'blue.png')
  browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),headless=True)
  ctx=browser.new_context(accept_downloads=True,service_workers='block',viewport={'width':1280,'height':900})
  page=ctx.new_page();requests=[];errors=[]
  ctx.on('request',lambda req:requests.append((req.method,req.url)));page.on('pageerror',lambda e:errors.append(str(e)))
  page.goto(base+'/image-cleaner.html');page.get_by_role('link',name='Image tools').click()
  expect(page.locator('#status')).to_contain_text('Ready',timeout=30000)
  start=len(requests);ctx.set_offline(True)
  page.locator('#files').set_input_files(str(tmp/'noisy.jpg'))
  expect(page.locator('#status')).to_contain_text('Review all',timeout=30000)
  expect(page.locator('#run')).to_be_disabled();page.locator('#review').check()
  for kb in (10,50,100,137):
   if kb==137:page.locator('#target').fill(str(kb))
   else:page.get_by_role('button',name=f'{kb} KB',exact=True).click()
   expect(page.locator('#download')).to_be_disabled()
   page.locator('#run').click();expect(page.locator('#result-status')).to_contain_text('Target met',timeout=120000)
   with page.expect_download() as d:page.locator('#download').click()
   out=tmp/f'out-{kb}.jpg';d.value.save_as(out)
   assert out.stat().st_size<=kb*1000, (kb,out.stat().st_size)
   im=Image.open(out);im.load();assert im.format=='JPEG' and not im.getexif() and not im.info
   assert abs(im.width/im.height-4/3)<.05
   assert b'PRIVATE_SYNTHETIC_CANARY' not in out.read_bytes()
   print(f'PASS {kb} KB target: {out.stat().st_size} bytes, {im.size}',flush=True)
  page.locator('#target').fill('9');page.locator('#run').click();expect(page.locator('#status')).to_contain_text('between 10');expect(page.locator('#download')).to_be_disabled()
  assert not [x for x in requests[start:] if x[1].startswith(('http:','https:'))],requests[start:]
  ctx.set_offline(False)
  page.locator('#clear').click();expect(page.locator('#status')).to_contain_text('Ready',timeout=30000)
  page.locator('#files').set_input_files(str(root/'tests/fixtures/with_metadata.jpg'))
  expect(page.locator('#items')).to_contain_text('30 × 40 px');expect(page.locator('#items')).to_contain_text('Location (GPS)')
  page.locator('#review').check();page.locator('#target').fill('50');page.locator('#run').click();expect(page.locator('#result-status')).to_contain_text('Target met',timeout=30000)
  with page.expect_download() as d:page.locator('#download').click()
  out=tmp/'rotated.jpg';d.value.save_as(out);assert Image.open(out).size==(30,40);assert not Image.open(out).info
  page.locator('#files').set_input_files(str(root/'tests/fixtures/animated.png'));expect(page.locator('#status')).to_contain_text('Animated PNG');expect(page.locator('#download')).to_be_disabled()
  page.locator('#pdf-mode').click();expect(page.locator('#status')).to_contain_text('Ready',timeout=30000)
  start=len(requests);ctx.set_offline(True)
  page.locator('#files').set_input_files([str(tmp/'red.png'),str(tmp/'blue.png'),str(root/'tests/fixtures/with_metadata.jpg')]);expect(page.locator('#items').locator('li')).to_have_count(3,timeout=30000)
  page.locator('#items').locator('li').nth(1).get_by_role('button',name='Move up').click()
  expect(page.locator('#items').locator('li').first).to_contain_text('blue.png')
  page.locator('#review').check();page.locator('#run').click();expect(page.locator('#result-status')).to_contain_text('Verified PDF',timeout=120000)
  with page.expect_download() as d:page.locator('#download').click()
  out=tmp/'out.pdf';d.value.save_as(out)
  check=PdfReader(out,strict=True);assert len(check.pages)==3;assert all(not x.extract_text().strip() for x in check.pages)
  assert b'PRIVATE_SYNTHETIC_CANARY' not in out.read_bytes()
  doc=fitz.open(out)
  assert doc[0].rect.height>doc[0].rect.width and doc[1].rect.width>doc[1].rect.height
  img=doc[0].get_pixmap();assert img.pixel(img.width//2,img.height//2)==(20,60,220)
  img=doc[1].get_pixmap();assert img.pixel(img.width//2,img.height//2)==(230,50,30)
  assert not [x for x in requests[start:] if x[1].startswith(('http:','https:'))]
  print('PASS reordered 3-page PDF, pypdf/PyMuPDF independent check, preserved orientation, offline',flush=True)
  ctx.set_offline(False);page.locator('#clear').click();expect(page.locator('#download')).to_be_disabled()
  mobile=browser.new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True,device_scale_factor=2,service_workers='block')
  mp=mobile.new_page();mp.goto(base+'/tools.html');expect(mp.locator('#status')).to_contain_text('Ready',timeout=30000)
  assert mp.evaluate('document.documentElement.scrollWidth <= innerWidth')
  mp.locator('#files').set_input_files(str(tmp/'noisy.jpg'));expect(mp.locator('#status')).to_contain_text('Review all',timeout=30000)
  mp.locator('#review').check();mp.get_by_role('button',name='50 KB',exact=True).click();mp.locator('#run').click();expect(mp.locator('#result-status')).to_contain_text('Target met',timeout=120000)
  assert mp.evaluate('document.documentElement.scrollWidth <= innerWidth')
  assert not errors,errors
  browser.close();print('PASS mobile viewport and compression; invalid target, malformed file, clear and no network',flush=True)
finally:server.terminate();server.wait(timeout=5)
