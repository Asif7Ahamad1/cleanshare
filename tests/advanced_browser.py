from playwright.sync_api import sync_playwright,expect
from pathlib import Path
from PIL import Image
import os,json,subprocess,time,urllib.request,tempfile
root=Path(__file__).resolve().parents[1]
server=subprocess.Popen(['python',str(root/'serve.py'),'--port','8766'],cwd=root,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
try:
 for _ in range(80):
  try:urllib.request.urlopen('http://127.0.0.1:8766/',timeout=1).close();break
  except Exception:time.sleep(.1)
 else:raise RuntimeError('server failed')
 with sync_playwright() as p:
  b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/tmp/chromium'),headless=True)
  ctx=b.new_context(accept_downloads=True,service_workers='block',viewport={'width':1280,'height':900});page=ctx.new_page();requests=[];errors=[];ctx.on('request',lambda req:requests.append((req.method,req.url)));page.on('pageerror',lambda err:errors.append(str(err)))
  page.goto('http://127.0.0.1:8766/image-cleaner.html');expect(page.get_by_role('button',name='Prepare smart scan')).to_be_enabled(timeout=20000)
  page.get_by_role('button',name='Prepare smart scan').click();expect(page.locator('#scan-status')).to_contain_text('Ready',timeout=90000)
  start=len(requests);ctx.set_offline(True)
  page.locator('#file').set_input_files([str(root/'tests/fixtures/smart.png'),str(root/'tests/fixtures/with_metadata.jpg')]);expect(page.locator('#batch-status')).to_contain_text('1 of 2');expect(page.locator('#scan-status')).to_contain_text('Scan complete',timeout=90000);expect(page.locator('#risks')).to_contain_text('Email address');expect(page.locator('#risks')).to_contain_text('Possible credential');expect(page.locator('#risks')).to_contain_text('QR code');assert page.locator('#risks li').filter(has_text='QR code').count()==2;expect(page.locator('#risks')).to_contain_text('Text metadata');expect(page.locator('#risks')).not_to_contain_text('alice@example.test')
  page.get_by_role('button',name='Redact all suggestions').click();expect(page.locator('#risks')).to_contain_text('selected for redaction');page.locator('#review').check();page.get_by_role('button',name='Create clean copy').click();expect(page.locator('#result-status')).to_contain_text('Verified output',timeout=90000);expect(page.locator('#risks')).to_contain_text('removed from verified output');expect(page.locator('#risks')).to_contain_text('covered in verified output');expect(page.locator('#output-scan')).to_contain_text('Output scan complete',timeout=90000)
  with page.expect_download() as d:page.get_by_role('button',name='Download report').click()
  with tempfile.TemporaryDirectory() as tmp:
   f=Path(tmp)/'report.json';d.value.save_as(f);raw=f.read_text();r=json.loads(raw);assert 'alice@example.test' not in raw and 'FAKE-SECRET' not in raw and 'SYNTHETIC-PRIVATE-QR' not in raw;assert r['risks']['metadata'][0]['status']=='removed from verified output';assert any(v['status']=='covered in verified output' for v in r['risks']['visible'])
  with page.expect_download() as d:page.get_by_role('button',name='Download PNG').click()
  with tempfile.TemporaryDirectory() as tmp:
   out=Path(tmp)/'out.png';d.value.save_as(out);im=Image.open(out);assert im.size==(1080,500);assert not im.info;assert b'SYNTHETIC_PRIVATE_CANARY' not in out.read_bytes();assert im.convert('RGB').getpixel((820,80))==(0,0,0);assert im.convert('RGB').getpixel((820,330))==(0,0,0);assert im.convert('RGB').getpixel((30,230))==(255,255,255)
  page.get_by_role('button',name='Next image').click();expect(page.locator('#batch-status')).to_contain_text('2 of 2');expect(page.locator('#scan-status')).to_contain_text('Scan complete',timeout=90000);expect(page.locator('#risks')).to_contain_text('Location (GPS)');expect(page.locator('#download')).to_be_disabled();assert not [r for r in requests[start:] if r[1].startswith(('http:','https:'))],requests[start:]; assert not errors,errors
  ctx.set_offline(False);page.once('dialog',lambda d:d.accept());page.get_by_role('button',name='Next image').click();expect(page.locator('#batch')).not_to_be_visible();start_online=len(requests);page.locator('#file').set_input_files(str(root/'tests/fixtures/hindi.png'));expect(page.locator('#scan-status')).to_contain_text('Scan complete',timeout=90000);print('Hindi fixture findings:',page.locator('#risk-summary').inner_text());expect(page.locator('#risks')).to_contain_text('Possible identity number');expect(page.locator('#risks')).to_contain_text('Possible credential');assert not [r for r in requests[start_online:] if r[1].startswith(('http:','https:'))],requests[start_online:];page.screenshot(path=str(root/'tests/advanced-desktop.png'),full_page=True);b.close();print('PASS: actual OCR + local offline batch + verified risk receipt + post-export re-scan; zero HTTP requests after preparation')
finally:server.terminate();server.wait(timeout=5)
