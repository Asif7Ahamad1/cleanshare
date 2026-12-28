from pathlib import Path
from playwright.sync_api import sync_playwright,expect
import os,subprocess,tempfile,time,urllib.request,json
root=Path(__file__).resolve().parents[1];base='http://127.0.0.1:8788';server=subprocess.Popen(['python',str(root/'serve.py'),'--port','8788'],cwd=root,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
routes=['/','/image-cleaner.html','/pdf.html','/tools.html','/pdf-tools.html','/documents.html','/security-tools.html','/workflow.html','/compare.html','/protect-photo.html','/secure-archive.html','/text-tools.html','/pdf-extras.html','/integrity.html','/media.html','/dual-share.html','/reports.html']
try:
 for _ in range(100):
  try:urllib.request.urlopen(base+'/',timeout=1).close();break
  except Exception:time.sleep(.1)
 else:raise RuntimeError('Server failed.')
 with tempfile.TemporaryDirectory() as t,sync_playwright() as p:
  tmp=Path(t);b=p.chromium.launch(executable_path=os.environ['CHROMIUM_PATH'],headless=True);c=b.new_context(accept_downloads=True,service_workers='block',viewport={'width':390,'height':844},is_mobile=True,has_touch=True);page=c.new_page();errors=[];req=[];page.on('pageerror',lambda e:errors.append(str(e)));c.on('request',lambda r:req.append(r.url))
  for route in routes:
   resp=page.goto(base+route);assert resp.status==200 and "connect-src 'none'" in resp.headers['content-security-policy'];expect(page.locator('.app-version')).to_contain_text('v0.6.0');expect(page.locator('nav.toolnav a')).to_have_count(7);assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'),route
   print('PASS nav and mobile width',route,flush=True)
  assert not errors,errors
  assert not [u for u in req if not u.startswith((base+'/', 'blob:', 'data:'))],req
  c2=b.new_context(accept_downloads=True,service_workers='block',viewport={'width':1280,'height':900});q=c2.new_page();q.goto(base+'/tools.html');expect(q.locator('#status')).to_contain_text('Ready',timeout=30000)
  q.get_by_text('Reusable processing settings',exact=True).click();q.locator('#target').fill('137')
  with q.expect_download() as dl:q.locator('[data-tool-preset]').get_by_role('button',name='Download settings').click()
  f=tmp/'image-settings.json';dl.value.save_as(f);data=json.loads(f.read_text());assert data['values']['target']=='137' and 'prefix' not in data['values']
  q.locator('#target').fill('50');q.locator('[data-tool-preset] input[type=file]').set_input_files(f);expect(q.locator('#target')).to_have_value('137')
  q.get_by_role('link',name='PDF tools',exact=True).click();q.get_by_text('Reusable processing settings',exact=True).click()
  # Settings can be exported independently of the document. Prepare if controls locked.
  q.locator('#prepare').click();expect(q.locator('#status')).to_contain_text('toolbox ready',timeout=30000)
  q.locator('#target').fill('500')
  with q.expect_download() as dl:q.locator('[data-tool-preset]').get_by_role('button',name='Download settings').click()
  f2=tmp/'pdf-settings.json';dl.value.save_as(f2);assert json.loads(f2.read_text())['values']['target']=='500'
  q.locator('#target').fill('100');q.locator('[data-tool-preset] input[type=file]').set_input_files(f2);expect(q.locator('#target')).to_have_value('500')
  q.locator('[data-tool-preset] input[type=file]').set_input_files(f);expect(q.locator('[data-tool-preset] [role=status]')).to_contain_text('Unsupported')
  b.close();print('PASS reusable image and PDF settings, cross-tool mismatch blocked, unified nav',flush=True)
finally:server.terminate();server.wait(timeout=5)
