from pathlib import Path
from playwright.sync_api import sync_playwright,expect
from PIL import Image
import os,subprocess,time,urllib.request,tempfile,json
root=Path(__file__).resolve().parents[1];base='http://127.0.0.1:8787';server=subprocess.Popen(['python',str(root/'serve.py'),'--port','8787'],cwd=root,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
try:
 for _ in range(100):
  try:urllib.request.urlopen(base+'/',timeout=1).close();break
  except Exception:time.sleep(.1)
 else:raise RuntimeError('Server failed')
 with tempfile.TemporaryDirectory() as t,sync_playwright() as p:
  tmp=Path(t);b=p.chromium.launch(executable_path=os.environ['CHROMIUM_PATH'],headless=True);ctx=b.new_context(accept_downloads=True,service_workers='block');page=ctx.new_page();req=[];errors=[];ctx.on('request',lambda r:req.append(r.url));page.on('pageerror',lambda e:errors.append(str(e)))
  page.goto(base+'/image-cleaner.html');expect(page.locator('#status')).to_contain_text('Ready',timeout=30000);start=len(req);ctx.set_offline(True)
  f=root/'tests/fixtures/with_metadata.png';page.locator('#file').set_input_files(str(f));expect(page.locator('#status')).to_contain_text('Ready')
  page.get_by_text('Precise region controls').click();page.locator('#x').fill('4');page.locator('#y').fill('4');page.locator('#w').fill('10');page.locator('#h').fill('8');page.locator('#add-mask').click()
  page.get_by_text('Reusable redaction template').click()
  with page.expect_download() as d:page.locator('#save-mask-template').click()
  preset=tmp/'template.json';d.value.save_as(preset);data=json.loads(preset.read_text());assert set(data)=={'version','width','height','masks'} and len(data['masks'])==1
  page.locator('#undo').click();expect(page.locator('#selection-count')).to_contain_text('0 redactions')
  page.locator('#load-mask-template').set_input_files(str(preset));expect(page.locator('#template-status')).to_contain_text('Imported 1');expect(page.locator('#selection-count')).to_contain_text('1 redaction')
  expect(page.locator('#export')).to_be_disabled();page.locator('#review').check();page.locator('#export').click();expect(page.locator('#result-status')).to_contain_text('Verified output',timeout=30000)
  with page.expect_download() as d:page.locator('#download').click()
  png=tmp/'out.png';d.value.save_as(png);im=Image.open(png).convert('RGB');assert im.getpixel((4,4))==(0,0,0) and im.getpixel((25,20))==(28,190,105)
  bad=tmp/'wrong-layout.json';bad.write_text(json.dumps({**data,'height':60}));page.locator('#load-mask-template').set_input_files(str(bad));expect(page.locator('#template-status')).to_contain_text('layout aspect ratio');expect(page.locator('#selection-count')).to_contain_text('1 redaction')
  assert not [u for u in req[start:] if u.startswith(('http:','https:'))];assert not errors,errors
  b.close();print('PASS mask template geometry-only export/import, wrong layout refused, actual opaque pixel verified, no HTTP after readiness')
finally:server.terminate();server.wait(timeout=5)
