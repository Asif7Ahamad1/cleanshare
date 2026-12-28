from pathlib import Path
from playwright.sync_api import sync_playwright,expect
from PIL import Image
import os,subprocess,tempfile,time,urllib.request,hashlib
root=Path(__file__).resolve().parents[1];base='http://127.0.0.1:8791';server=subprocess.Popen(['python',str(root/'serve.py'),'--port','8791'],cwd=root,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
try:
 for _ in range(100):
  try:urllib.request.urlopen(base+'/security-tools.html',timeout=1).close();break
  except Exception:time.sleep(.1)
 else:raise RuntimeError('Server failed.')
 with tempfile.TemporaryDirectory() as d,sync_playwright() as p:
  tmp=Path(d);b=p.chromium.launch(executable_path=os.environ['CHROMIUM_PATH'],headless=True)
  sender=b.new_context(accept_downloads=True,service_workers='block',viewport={'width':1280,'height':900})
  receiver=b.new_context(accept_downloads=True,service_workers='block',viewport={'width':390,'height':844},is_mobile=True,has_touch=True)
  req=[];errs=[]
  for ctx in (sender,receiver):ctx.on('request',lambda r:req.append(r.url))
  a=sender.new_page();z=receiver.new_page()
  for page in (a,z):page.on('pageerror',lambda e:errs.append(str(e)));resp=page.goto(base+'/security-tools.html');assert "connect-src 'none'" in resp.headers['content-security-policy']
  expect(a.get_by_role('button',name='Lock a file',exact=True)).to_be_visible();expect(a.get_by_role('button',name='Unlock a file',exact=True)).to_be_visible()
  expect(a.locator('#security-advanced')).not_to_have_attribute('open','');expect(a.locator('#security-confirm-wrap')).to_be_visible()
  expect(a.locator('#security-protect')).to_be_disabled();assert z.evaluate('document.documentElement.scrollWidth <= innerWidth')
  start=len(req);sender.set_offline(True);receiver.set_offline(True)
  pw='unique synthetic test passphrase 927!'
  for typ in ['jpg','png']:
   original=root/'tests'/ 'fixtures'/('with_metadata.'+typ)
   a.get_by_role('button',name='Lock a file',exact=True).click()
   a.locator('#security-file').set_input_files(str(original));expect(a.locator('#security-status')).to_contain_text('ready.',timeout=30000)
   expect(a.locator('#security-selected-name')).to_contain_text(original.name);expect(a.locator('#security-protect')).to_be_disabled()
   a.locator('#security-password').fill(pw);a.locator('#security-confirm').fill(pw);a.locator('#security-protect').click();expect(a.locator('#security-crypto-status')).to_contain_text('Encrypted successfully',timeout=30000)
   with a.expect_download() as dl:a.locator('#security-output').click()
   locked=tmp/(typ+'.cse');dl.value.save_as(locked);assert locked.read_bytes().startswith(b'CSENC01\x00') and original.read_bytes() not in locked.read_bytes()
   # Completely separate browser context, no sender state or other access.
   z.get_by_role('button',name='Lock a file',exact=True).click()
   z.locator('#security-file').set_input_files(str(locked));expect(z.locator('#security-status')).to_contain_text('ready.',timeout=30000)
   expect(z.get_by_role('button',name='Unlock a file',exact=True)).to_have_attribute('aria-pressed','true');expect(z.locator('#security-confirm-wrap')).to_be_hidden();expect(z.locator('#security-mode-heading')).to_have_text('Choose your locked file')
   z.locator('#security-password').fill('wrong password');z.locator('#security-protect').click();expect(z.locator('#security-crypto-status')).to_contain_text('Authentication failed',timeout=30000);expect(z.locator('#security-output-wrap')).to_be_hidden()
   z.locator('#security-password').fill(pw);z.locator('#security-protect').click();expect(z.locator('#security-crypto-status')).to_contain_text('Authentication passed',timeout=30000)
   with z.expect_download() as dl:z.locator('#security-output').click()
   assert dl.value.suggested_filename=='cleanshare-unlocked.'+typ
   out=tmp/('restored.'+typ);dl.value.save_as(out);assert out.read_bytes()==original.read_bytes();Image.open(out).load()
   z.locator('#security-clear').click();expect(z.locator('#security-output-wrap')).to_be_hidden();assert z.evaluate('document.documentElement.scrollWidth <= innerWidth')
   print('PASS independent sender/receiver',typ, 'bit-exact image, auto unlock, wrong password and direct usable filename',flush=True)
  malformed=tmp/'not-valid.cse';malformed.write_bytes(b'CSENC01\x00'+b'truncated')
  z.locator('#security-file').set_input_files(str(malformed));expect(z.locator('#security-status')).to_contain_text('Choose a valid locked .cse file',timeout=30000)
  z.locator('#security-password').fill(pw);expect(z.locator('#security-protect')).to_be_disabled();expect(z.locator('#security-output-wrap')).to_be_hidden()
  assert not [u for u in req[start:] if u.startswith(('http:','https:'))],req[start:];assert not errs,errs
  b.close();print('PASS no network during lock/unlock, separate contexts, mobile width')
finally:server.terminate();server.wait(timeout=5)
