from playwright.sync_api import sync_playwright, expect
from PIL import Image
from pathlib import Path
import os, tempfile, subprocess, time, urllib.request
root=Path(__file__).resolve().parents[1]
server=subprocess.Popen(['python',str(root/'serve.py'),'--port','8765','--host','127.0.0.1'],cwd=root,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
try:
 for i in range(50):
  try: urllib.request.urlopen('http://127.0.0.1:8765/',timeout=1).close();break
  except Exception: time.sleep(.1)
 else: raise RuntimeError('Preview server not ready')
 with sync_playwright() as p:
  browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),headless=True)
  ctx=browser.new_context(accept_downloads=True,service_workers='block',viewport={'width':1280,'height':900}); page=ctx.new_page(); requests=[];errors=[]
  ctx.on('request',lambda r:requests.append((r.method,r.url)));page.on('pageerror',lambda e:errors.append(str(e)))
  resp=page.goto('http://127.0.0.1:8765/image-cleaner.html'); assert "connect-src 'none'" in resp.headers['content-security-policy']
  expect(page.get_by_role('heading',name='Share less. Stay private.')).to_be_visible()
  page.locator('#file').set_input_files(str(root/'tests/fixtures/with_metadata.png'))
  expect(page.locator('#status')).to_contain_text('Ready',timeout=12000)
  expect(page.locator('#metadata')).to_contain_text('Text metadata')
  assert page.locator('#dim').inner_text()=='40 × 30 px'
  page.get_by_text('Precise region controls').click()
  page.locator('#x').fill('4');page.locator('#y').fill('4');page.locator('#w').fill('10');page.locator('#h').fill('8');page.get_by_role('button',name='Add redaction').click()
  expect(page.locator('#selection-count')).to_contain_text('1 redaction')
  page.locator('#x').fill('2');page.locator('#y').fill('2');page.locator('#w').fill('32');page.locator('#h').fill('24');page.get_by_role('button',name='Set crop',exact=True).click()
  expect(page.locator('#selection-count')).to_contain_text('crop')
  # Worker and scripts fully loaded. App must work offline.
  start=len(requests);ctx.set_offline(True)
  page.locator('#review').check();page.get_by_role('button',name='Create clean copy').click()
  expect(page.locator('#result-status')).to_contain_text('Verified output',timeout=15000)
  with page.expect_download() as d:page.get_by_role('button',name='Download PNG').click()
  download=d.value; assert download.suggested_filename=='cleanshare-image.png'
  with tempfile.TemporaryDirectory() as tmp:
   f=Path(tmp)/'out.png';download.save_as(f);im=Image.open(f);assert im.size==(32,24);assert im.convert('RGB').getpixel((2,2))==(0,0,0);assert im.convert('RGB').getpixel((22,10))==(28,190,105); assert b'SYNTHETIC_PRIVATE_CANARY' not in f.read_bytes(); assert not im.info, im.info
  assert not [r for r in requests[start:] if r[1].startswith(('http:','https:'))],requests[start:]
  ctx.set_offline(False)
  page.get_by_role('button',name='Clear session').click();expect(page.locator('#download')).to_be_disabled()
  page.locator('#file').set_input_files(str(root/'tests/fixtures/animated.png'));expect(page.locator('#status')).to_contain_text('Animated PNG',timeout=10000)
  page.locator('#file').set_input_files(str(root/'tests/fixtures/with_metadata.jpg'));expect(page.locator('#status')).to_contain_text('Ready',timeout=12000);expect(page.locator('#metadata')).to_contain_text('Location (GPS)'); assert page.locator('#dim').inner_text()=='30 × 40 px'
  page.locator('#review').check();page.get_by_role('button',name='Create clean copy').click();expect(page.locator('#result-status')).to_contain_text('Verified output',timeout=15000)
  page.get_by_role('button',name='Clear session').click();expect(page.locator('#download')).to_be_disabled()
  page.locator('#file').set_input_files(str(root/'tests/fixtures/large.png'));expect(page.locator('#status')).to_contain_text('Ready',timeout=15000); assert page.locator('#dim').inner_text()=='4000 × 3000 px'
  cv=page.locator('#preview');cv.scroll_into_view_if_needed();rect=cv.bounding_box();page.mouse.move(rect['x']+rect['width']*.10,rect['y']+rect['height']*.10);page.mouse.down();page.mouse.move(rect['x']+rect['width']*.30,rect['y']+rect['height']*.30,steps=10);page.mouse.up();expect(page.locator('#selection-count')).to_contain_text('1 redaction')
  page.locator('#review').check();t=time.monotonic();page.get_by_role('button',name='Create clean copy').click();expect(page.locator('#result-status')).to_contain_text('Verified output',timeout=90000);print(f'12 MP output verified in {time.monotonic()-t:.2f} seconds')
  with page.expect_download() as d:page.get_by_role('button',name='Download PNG').click()
  with tempfile.TemporaryDirectory() as tmp:
   f=Path(tmp)/'large-out.png';d.value.save_as(f);im=Image.open(f).convert('RGB');assert im.size==(4000,3000);assert im.getpixel((800,600))==(0,0,0);assert im.getpixel((3000,1500))==(28,190,105);assert b'SYNTHETIC_LARGE_PRIVATE_CANARY' not in f.read_bytes()
  page.get_by_role('button',name='Undo').click();expect(page.locator('#download')).to_be_disabled();expect(page.locator('#review')).not_to_be_checked();page.get_by_role('button',name='Clear session').click()
  assert not errors,errors
  assert not any(not url.startswith(('http://127.0.0.1:8765/','blob:','data:')) for _,url in requests),requests
  page.screenshot(path=str(root/'tests/desktop.png'),full_page=True)
  mobile=browser.new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True,device_scale_factor=2,service_workers='block');mp=mobile.new_page();mp.goto('http://127.0.0.1:8765/image-cleaner.html');expect(mp.get_by_role('heading',name='Share less. Stay private.')).to_be_visible();assert mp.evaluate('document.documentElement.scrollWidth <= innerWidth');mp.locator('#file').set_input_files(str(root/'tests/fixtures/with_metadata.png'));expect(mp.locator('#status')).to_contain_text('Ready',timeout=12000);mp.screenshot(path=str(root/'tests/mobile.png'),full_page=True); mp.get_by_role('button',name='Clear session').click();mp.locator('#file').set_input_files(str(root/'tests/fixtures/large.png'));expect(mp.locator('#status')).to_contain_text('pixel limits',timeout=12000); browser.close();print('PASS: Chromium real browser / metadata, crop, opaque mask, independent Pillow output inspection, offline export, no post-load requests, rejected APNG, orientation, clear and responsive mobile viewport')
finally: server.terminate();server.wait(timeout=5)
