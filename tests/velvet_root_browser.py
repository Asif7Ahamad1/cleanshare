from pathlib import Path
from playwright.sync_api import sync_playwright,expect
from PIL import Image,ImageDraw
from pypdf import PdfReader
from zipfile import ZipFile
import os,subprocess,tempfile,time,urllib.request,json
root=Path(__file__).resolve().parents[1];base='http://127.0.0.1:8810';server=subprocess.Popen(['python',str(root/'serve.py'),'--port','8810'],cwd=root,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
try:
 for _ in range(100):
  try:urllib.request.urlopen(base+'/').close();break
  except Exception:time.sleep(.1)
 else:raise RuntimeError('Server failed')
 with tempfile.TemporaryDirectory() as t,sync_playwright() as p:
  tmp=Path(t);b=p.chromium.launch(executable_path=os.environ['CHROMIUM_PATH'],headless=True)
  c=b.new_context(accept_downloads=True,service_workers='block',viewport={'width':1440,'height':1000});q=c.new_page();requests=[];errors=[];c.on('request',lambda r:requests.append(r.url));q.on('pageerror',lambda e:errors.append(str(e)))
  q.goto(base+'/');expect(q.get_by_role('heading',name='Prepare files with confidence.')).to_be_visible();expect(q.locator('.tool-card')).to_have_count(16)
  assert q.evaluate('document.documentElement.scrollWidth <= innerWidth')
  if os.environ.get('CS_HOME_SCREENSHOT'):q.screenshot(path=os.environ['CS_HOME_SCREENSHOT'])
  q.locator('#tool-search').fill('password');assert 1<=q.locator('.tool-card').count()<16
  q.locator('#tool-search').fill('');q.get_by_role('button',name='Media',exact=True).click();expect(q.locator('.tool-card')).to_have_count(1);q.get_by_role('button',name='All tools',exact=True).click();expect(q.locator('.tool-card')).to_have_count(16)
  q.locator('.tool-card').filter(has_text='Two-version sharing').click();q.wait_for_url('**/dual-share.html');expect(q.get_by_role('heading',name='One public copy. One private original.')).to_be_visible()
  q.wait_for_load_state('networkidle');start=len(requests);c.set_offline(True)
  public=tmp/'clean.png';im=Image.new('RGB',(40,30),(28,190,105));ImageDraw.Draw(im).rectangle((4,4,15,15),fill='black');im.save(public)
  original=root/'tests/fixtures/with_metadata.png';pw='synthetic testing passphrase 778'
  assert q.locator('#public-file').evaluate('e=>typeof e.onchange')=='function', (errors,requests[-10:]);q.locator('#public-file').set_input_files(str(public));expect(q.locator('#public-status')).to_contain_text('PNG container checks passed',timeout=30000)
  q.locator('#original-file').set_input_files(str(original));q.locator('#password').fill(pw);q.locator('#confirm').fill(pw);expect(q.locator('#build')).to_be_disabled();q.locator('#review').check();q.locator('#build').click();expect(q.locator('#status')).to_contain_text('Both versions ready',timeout=30000)
  with q.expect_download() as dl:q.locator('#download-both').click()
  out=tmp/'dual.zip';dl.value.save_as(out)
  with ZipFile(out) as z:assert z.testzip() is None and z.namelist()==['public-preview.png','private-original.cse'];assert z.read('public-preview.png')==public.read_bytes();cipher=z.read('private-original.cse');assert cipher.startswith(b'CSENC01\x00') and original.read_bytes() not in cipher
  assert not [u for u in requests[start:] if u.startswith(('http:','https:'))]
  q.locator('#clear').click();expect(q.locator('#output')).to_be_hidden()
  c.set_offline(False);q.goto(base+'/reports.html');q.wait_for_load_state('networkidle');start=len(requests);c.set_offline(True)
  f=tmp/'receipt.json';f.write_text(json.dumps({'app':'CleanShare','format':'PNG','bytes':12345,'risks':{'metadata':[{'category':'Location (GPS)','status':'removed from verified output'},{'category':'SECRET-RAW-123','status':'hidden'}],'visible':[{'category':'Email address','status':'needs review'}]},'filename':'PERSONAL_FILE.txt'}))
  q.locator('#file').set_input_files(str(f));expect(q.locator('#kind')).to_have_text('Image privacy receipt');expect(q.locator('#rows')).to_contain_text('Location (GPS)');expect(q.locator('#rows')).not_to_contain_text('SECRET-RAW-123')
  with q.expect_download() as dl:q.locator('#download').click()
  pdf=tmp/'report.pdf';dl.value.save_as(pdf);r=PdfReader(pdf,strict=True);txt=' '.join(x.extract_text() for x in r.pages)
  assert 'Location (GPS)' in txt and 'Needs review' in txt and 'SECRET-RAW-123' not in txt and 'PERSONAL_FILE' not in txt
  assert not [u for u in requests[start:] if u.startswith(('http:','https:'))];assert not errors, errors
  c.set_offline(False)
  mobile=b.new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True);mp=mobile.new_page()
  for route in ['/','/image-cleaner.html','/tools.html','/pdf.html','/pdf-tools.html','/compare.html','/pdf-extras.html','/documents.html','/text-tools.html','/security-tools.html','/protect-photo.html','/secure-archive.html','/integrity.html','/media.html','/workflow.html','/dual-share.html','/reports.html']:
   resp=mp.goto(base+route);assert resp.status==200 and "connect-src 'none'" in resp.headers['content-security-policy'];assert mp.evaluate('document.documentElement.scrollWidth <= innerWidth+1'),route
   expect(mp.locator('nav.toolnav a')).to_have_count(7)
   print('PASS mobile nav width',route,flush=True)
   if route=='/' and os.environ.get('CS_MOBILE_SCREENSHOT'):mp.screenshot(path=os.environ['CS_MOBILE_SCREENSHOT'])
  b.close();print('PASS dashboard filters, verified dual package, safe readable PDF report, offline workflow and all mobile routes',flush=True)
finally:server.terminate();server.wait(timeout=5)
