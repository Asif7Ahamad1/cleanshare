from playwright.sync_api import sync_playwright,expect
from pypdf import PdfReader
from pathlib import Path
import fitz,subprocess,time,urllib.request,os,tempfile,json
root=Path(__file__).resolve().parents[1]
server=subprocess.Popen(['python',str(root/'serve.py'),'--port','8768'],cwd=root,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
try:
 for _ in range(80):
  try:urllib.request.urlopen('http://127.0.0.1:8768/pdf.html',timeout=1).close();break
  except Exception:time.sleep(.1)
 else:raise RuntimeError('server failed')
 with sync_playwright() as p:
  b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/tmp/chromium'),headless=True);ctx=b.new_context(accept_downloads=True,service_workers='block',viewport={'width':1280,'height':900});page=ctx.new_page();requests=[];errors=[];ctx.on('request',lambda r:requests.append((r.method,r.url)));page.on('pageerror',lambda e:errors.append(str(e)));page.on('dialog',lambda d:(_ for _ in ()).throw(RuntimeError('Unexpected executed PDF alert')))
  page.goto('http://127.0.0.1:8768/pdf.html');page.locator('#smart').uncheck();page.locator('#prepare').click();expect(page.locator('#status')).to_contain_text('workspace ready',timeout=25000)
  start=len(requests);ctx.set_offline(True);page.locator('#file').set_input_files(str(root/'tests/fixtures/privacy.pdf'));expect(page.locator('#status')).to_contain_text('Ready to review',timeout=30000);expect(page.locator('#doc-risks')).to_contain_text('Possible active actions');expect(page.locator('#doc-risks')).to_contain_text('Possible embedded files');expect(page.locator('#doc-risks')).to_contain_text('Antivirus');expect(page.locator('#export')).to_be_disabled();expect(page.locator('#pages')).to_have_text('2')
  page.get_by_text('Precise region controls (rendered pixels)').click();page.locator('#x').fill('30');page.locator('#y').fill('20');page.locator('#w').fill('400');page.locator('#h').fill('60');page.locator('#add-mask').click();expect(page.locator('#mask-count')).to_have_text('1 redactions');page.locator('#review').check();page.locator('#save-page').click();expect(page.locator('#page-chip')).to_contain_text('reviewed',timeout=30000);expect(page.locator('#export')).to_be_disabled();page.locator('#next').click();expect(page.locator('#page-chip')).to_contain_text('Page 2 of 2',timeout=30000);page.locator('#review').check();page.locator('#save-page').click();expect(page.locator('#export')).to_be_enabled(timeout=30000);page.locator('#export').click();expect(page.locator('#output-status')).to_contain_text('Verified raster-only PDF',timeout=30000)
  with page.expect_download() as d:page.locator('#download').click()
  with tempfile.TemporaryDirectory() as tmp:
   f=Path(tmp)/'clean.pdf';d.value.save_as(f);raw=f.read_bytes();assert b'HIDDEN_AUTHOR_CANARY' not in raw and b'ATTACHMENT_PRIVATE_CANARY' not in raw and b'/JavaScript' not in raw and b'/EmbeddedFile' not in raw
   r=PdfReader(f,strict=True);assert len(r.pages)==2;assert all(not x.extract_text().strip() for x in r.pages);assert '/Names' not in r.trailer['/Root'];assert '/OpenAction' not in r.trailer['/Root'];assert not r.metadata
   with fitz.open(f) as pdf:
    pix=pdf[0].get_pixmap(matrix=fitz.Matrix(2,2));assert pix.width==600 and pix.height==400;assert pix.pixel(50,30)==(0,0,0);assert pix.pixel(400,310)==(0,153,76) or all(abs(a-b)<=2 for a,b in zip(pix.pixel(400,310),(0,153,76)))
  with page.expect_download() as d:page.locator('#receipt').click()
  with tempfile.TemporaryDirectory() as tmp:
   f=Path(tmp)/'receipt.json';d.value.save_as(f);r=json.loads(f.read_text());assert r['antivirus']=='not performed';assert r['pages'][0]['masks']==1 and r['pages'][1]['masks']==0;assert 'CANARY' not in f.read_text()
  assert not [x for x in requests[start:] if x[1].startswith(('http:','https:'))],requests[start:];assert not errors,errors
  page.screenshot(path=str(root/'tests/pdf-desktop.png'),full_page=True)
  page.locator('#prev').click();expect(page.locator('#page-chip')).to_contain_text('Page 1',timeout=30000);page.locator('#undo').click();expect(page.locator('#download')).to_be_disabled();expect(page.locator('#export')).to_be_disabled();ctx.set_offline(False);page.locator('#clear').click();page.locator('#prepare').click();expect(page.locator('#status')).to_contain_text('workspace ready',timeout=25000);page.locator('#file').set_input_files(str(root/'tests/fixtures/encrypted.pdf'));expect(page.locator('#status')).to_contain_text('Encrypted PDFs',timeout=30000)
  b.close();print('PASS: PDF worker, two-page mandatory review, no source objects, opaque redaction, strict independent pypdf and MuPDF inspection, offline/no HTTP, private receipt, editing invalidation and encryption rejection')
finally:server.terminate();server.wait(timeout=5)
