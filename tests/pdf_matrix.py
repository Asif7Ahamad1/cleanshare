from playwright.sync_api import sync_playwright,expect
from pathlib import Path
from pypdf import PdfReader
import fitz,subprocess,os,time,urllib.request,tempfile,json
root=Path(__file__).resolve().parents[1];server=subprocess.Popen(['python',str(root/'serve.py'),'--port','8770'],cwd=root,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
try:
 for _ in range(80):
  try:urllib.request.urlopen('http://127.0.0.1:8770/pdf.html',timeout=1).close();break
  except Exception:time.sleep(.1)
 else:raise RuntimeError('server failed')
 with sync_playwright() as p:
  b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/tmp/chromium'),headless=True);ctx=b.new_context(accept_downloads=True,service_workers='block',viewport={'width':1280,'height':900});page=ctx.new_page();req=[];ctx.on('request',lambda r:req.append((r.method,r.url)));page.goto('http://127.0.0.1:8770/pdf.html')
  # scanned page including actual OCR/QR; prepare all packages before source file.
  page.locator('#prepare').click();expect(page.locator('#status')).to_contain_text('PDF and smart scan ready',timeout=90000);start=len(req);ctx.set_offline(True);page.locator('#file').set_input_files(str(root/'tests/fixtures/scanned.pdf'));expect(page.locator('#status')).to_contain_text('Ready to review',timeout=30000);page.locator('#scan').click();expect(page.locator('#scan-status')).to_contain_text('Scan complete',timeout=90000);expect(page.locator('#page-risks')).to_contain_text('Email address');expect(page.locator('#page-risks')).to_contain_text('QR code');page.locator('#redact-all').click();page.locator('#review').check();page.locator('#save-page').click();expect(page.locator('#scan-status')).to_contain_text('Cleaned page re-scan',timeout=110000);expect(page.locator('#export')).to_be_enabled();page.locator('#export').click();expect(page.locator('#output-status')).to_contain_text('Verified raster-only PDF',timeout=30000);assert not [r for r in req[start:] if r[1].startswith(('http:','https:'))];print('PASS scanned PDF / OCR and QR / output re-scan / offline',flush=True);ctx.set_offline(False);page.locator('#clear').click();page.locator('#smart').uncheck()
  # correct output dimensions of rotated and object stream PDFs.
  for filename in ['rotated.pdf','object-stream.pdf']:
   page.locator('#prepare').click();expect(page.locator('#status')).to_contain_text('workspace ready',timeout=30000);start=len(req);page.locator('#file').set_input_files(str(root/'tests/fixtures'/filename));expect(page.locator('#status')).to_contain_text('Ready to review',timeout=30000);page.locator('#review').check();page.locator('#save-page').click();expect(page.locator('#page-chip')).to_contain_text('reviewed',timeout=30000);page.locator('#next').click();expect(page.locator('#page-chip')).to_contain_text('Page 2 of 2');page.locator('#review').check();page.locator('#save-page').click();expect(page.locator('#export')).to_be_enabled(timeout=30000);page.locator('#export').click();expect(page.locator('#output-status')).to_contain_text('Verified raster-only PDF',timeout=30000)
   with page.expect_download() as d:page.locator('#download').click()
   with tempfile.TemporaryDirectory() as tmp:
    out=Path(tmp)/'out.pdf';d.value.save_as(out);r=PdfReader(out,strict=True);assert len(r.pages)==2;assert tuple(map(float,r.pages[0].mediabox[2:]))==(200.,300.);assert tuple(map(float,r.pages[1].mediabox[2:]))==(300.,200.);assert not any(x.extract_text().strip() for x in r.pages)
   assert not [r for r in req[start:] if r[1].startswith(('http:','https:'))];print('PASS',filename,'rotation, page count, no source text, no HTTP',flush=True);page.locator('#clear').click()
  for filename,pattern in [('encrypted.pdf','Encrypted'),('too-many-pages.pdf','1–12'),('truncated.pdf','Invalid PDF end'),('trailing.pdf','Invalid PDF end'),('huge-page.pdf','page dimensions'),('huge-image.pdf','maximum allowed size'),('huge-image-indirect.pdf','unsupported content')]:
   page.locator('#prepare').click();expect(page.locator('#status')).to_contain_text('workspace ready',timeout=30000);page.locator('#file').set_input_files(str(root/'tests/fixtures'/filename));expect(page.locator('#status')).to_contain_text(pattern,timeout=40000);expect(page.locator('#export')).to_be_disabled();expect(page.locator('#download')).to_be_disabled();print('PASS reject',filename, page.locator('#status').inner_text(),flush=True);page.locator('#clear').click()
  b.close();print('PASS PDF representative format matrix',flush=True)
finally:server.terminate();server.wait(timeout=5)
