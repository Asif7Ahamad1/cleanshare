from pathlib import Path
from playwright.sync_api import sync_playwright,expect
from zipfile import ZipFile
import os,subprocess,tempfile,time,urllib.request,json
root=Path(__file__).resolve().parents[1];server=subprocess.Popen(['python',str(root/'serve.py'),'--port','8785'],cwd=root,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
base='http://127.0.0.1:8785'
try:
 for _ in range(100):
  try:urllib.request.urlopen(base+'/workflow.html',timeout=1).close();break
  except Exception:time.sleep(.1)
 else:raise RuntimeError('Server failed.')
 with sync_playwright() as p,tempfile.TemporaryDirectory() as tmp:
  tmp=Path(tmp)
  b=p.chromium.launch(executable_path=os.environ['CHROMIUM_PATH'],headless=True)
  c=b.new_context(accept_downloads=True,service_workers='block',viewport={'width':1280,'height':900})
  page=c.new_page();req=[];errs=[];c.on('request',lambda r:req.append(r.url));page.on('pageerror',lambda e:errs.append(str(e)))
  resp=page.goto(base+'/workflow.html');assert "connect-src 'none'" in resp.headers['content-security-policy']
  expect(page.locator('#pack-status')).to_contain_text('Ready',timeout=30000);start=len(req);c.set_offline(True)
  page.locator('#workflow-name').fill('University forms')
  page.locator('#step-picker').select_option('clean-image');page.locator('#add-step').click();expect(page.locator('#steps-list li')).to_have_count(5)
  page.locator('#steps-list li').last.get_by_role('button',name='Up').click()
  with page.expect_download() as dl:page.locator('#save-preset').click()
  preset=tmp/'settings.json';dl.value.save_as(preset);r=json.loads(preset.read_text());assert r['name']=='University forms' and r['steps'][-2]=='clean-image'
  page.locator('#template').select_option('privacy');page.locator('#load-preset').set_input_files(str(preset));expect(page.locator('#workflow-name')).to_have_value('University forms')
  bad=tmp/'bad.json';bad.write_text('{"name":"bad","steps":["https://evil.test"]}');page.locator('#load-preset').set_input_files(str(bad));expect(page.locator('#workflow-status')).to_contain_text('Invalid')
  f=[root/'tests/fixtures/with_metadata.jpg',root/'tests/fixtures/privacy.pdf']
  page.locator('#files').set_input_files([str(x) for x in f]);expect(page.locator('#pack-status')).to_contain_text('Files inspected',timeout=30000)
  page.locator('#file-list .pack-row').first.locator('select').select_option('Photo');page.locator('#file-list .pack-row').last.locator('select').select_option('Marksheet')
  page.locator('#prefix').fill('Exam 2026')
  expect(page.locator('#zip-run')).to_be_disabled();page.locator('#pack-reviewed').check();page.locator('#zip-run').click();expect(page.locator('#pack-status')).to_contain_text('Verified ZIP ready',timeout=30000)
  with page.expect_download() as dl:page.locator('#zip-download').click()
  output=tmp/'application.zip';dl.value.save_as(output)
  with ZipFile(output) as z:
   assert z.testzip() is None;assert z.namelist()==['Exam-2026-Photo-01.jpg','Exam-2026-Marksheet-02.pdf'];assert [z.read(x) for x in z.namelist()]==[x.read_bytes() for x in f]
  page.locator('#prefix').fill('Updated');expect(page.locator('#zip-download')).to_be_disabled()
  page.locator('#files').set_input_files(str(f[0]));expect(page.locator('#pack-status')).to_contain_text('Files inspected');page.locator('#pack-reviewed').check()
  with page.expect_download() as dl:page.locator('#rename-download').click()
  rfile=tmp/dl.value.suggested_filename;dl.value.save_as(rfile);assert rfile.read_bytes()==f[0].read_bytes()
  page.locator('#files').set_input_files(str(root/'tests/fixtures/unsupported.svg'));expect(page.locator('#pack-status')).to_contain_text('PDF',timeout=20000);expect(page.locator('#zip-run')).to_be_disabled()
  assert not [u for u in req[start:] if u.startswith(('http:','https:'))],req[start:];assert not errs,errs
  c.set_offline(False)
  mobile=b.new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True);m=mobile.new_page();m.goto(base+'/workflow.html');expect(m.locator('#pack-status')).to_contain_text('Ready',timeout=30000);assert m.evaluate('document.documentElement.scrollWidth <= innerWidth')
  b.close();print('PASS workflow settings import/export, invalid link refusal, independent ZIP names and unchanged bytes, rename, review/clear gating, offline and mobile layout')
finally:server.terminate();server.wait(timeout=5)
