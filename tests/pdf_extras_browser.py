from pathlib import Path
import os, subprocess, tempfile, time, urllib.request
import fitz
from pypdf import PdfReader
from playwright.sync_api import sync_playwright, expect
root=Path(__file__).resolve().parents[1]
base='http://127.0.0.1:8802'
server=subprocess.Popen(['python',str(root/'serve.py'),'--port','8802'],cwd=root,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
try:
 for _ in range(80):
  try:urllib.request.urlopen(base+'/pdf-extras.html',timeout=1).close();break
  except Exception:time.sleep(.1)
 else:raise RuntimeError('Server not ready')
 with tempfile.TemporaryDirectory() as d,sync_playwright() as p:
  tmp=Path(d);source=tmp/'source.pdf';dups=tmp/'duplicates.pdf'
  doc=fitz.open();pg=doc.new_page(width=400,height=300);pg.insert_text((25,70),'VISIBLE TEST',fontsize=28);pg.insert_text((25,110),'PRIVATE HIDDEN CANARY',fontsize=20,render_mode=3);doc.save(source)
  dup=fitz.open();dup.insert_pdf(doc);dup.insert_pdf(doc);dup.save(dups);dup.close();doc.close()
  browser=p.chromium.launch(executable_path=os.environ['CHROMIUM_PATH'],headless=True)
  ctx=browser.new_context(accept_downloads=True,service_workers='block',viewport={'width':1280,'height':900});page=ctx.new_page();requests=[];errors=[]
  ctx.on('request',lambda r:requests.append(r.url));page.on('pageerror',lambda e:errors.append(str(e)))
  page.goto(base+'/pdf-tools.html');page.locator('#prepare').click();expect(page.locator('#status')).to_contain_text('toolbox ready',timeout=30000)
  begin=len(requests);ctx.set_offline(True);page.locator('#files').set_input_files(str(dups));expect(page.locator('#status')).to_contain_text('2 page(s) rendered',timeout=60000)
  expect(page.locator('#pages button').nth(0)).to_contain_text('same original raster as page 2');expect(page.locator('#pages button').nth(1)).to_contain_text('same original raster as page 1');expect(page.locator('#source-pages')).to_have_text('2')
  assert not [u for u in requests[begin:] if u.startswith(('http:','https:'))]
  print('PASS exact duplicate hints, no automatic deletion, offline',flush=True)
  ctx.set_offline(False);page.goto(base+'/pdf-extras.html');page.locator('#mode').select_option('inspect');page.locator('#prepare').click();expect(page.locator('#status')).to_contain_text('Ready. Choose',timeout=30000)
  begin=len(requests);ctx.set_offline(True);page.locator('#file').set_input_files(str(source));expect(page.locator('#status')).to_contain_text('Original text layer extracted',timeout=60000)
  assert 'PRIVATE HIDDEN CANARY' in page.locator('#hidden-text').input_value()
  expect(page.locator('#source-download')).to_be_disabled();page.locator('#source-review').check()
  with page.expect_download() as dl:page.locator('#source-download').click()
  read=tmp/'source.txt';dl.value.save_as(read);assert 'PRIVATE HIDDEN CANARY' in read.read_text()
  assert not [u for u in requests[begin:] if u.startswith(('http:','https:'))]
  print('PASS original text layer explicit hidden-content warning and separate local export',flush=True)
  ctx.set_offline(False);page.locator('#mode').select_option('search');assert 'PRIVATE HIDDEN' not in page.locator('#hidden-text').input_value()
  page.locator('#prepare').click();expect(page.locator('#status')).to_contain_text('Ready. Choose',timeout=120000)
  begin=len(requests);ctx.set_offline(True);page.locator('#file').set_input_files(str(source));expect(page.locator('#status')).to_contain_text('Rendered pages ready',timeout=60000);page.locator('#ocr').click();expect(page.locator('#status')).to_contain_text('OCR finished',timeout=90000)
  text=page.locator('#ocr-text').input_value();assert 'VISIBLE' in text.upper() and 'PRIVATE HIDDEN' not in text.upper(),repr(text)
  page.locator('#ocr-text').fill('VISIBLE TEST');page.locator('#bookmark').fill('Start');expect(page.locator('#build')).to_be_disabled();page.locator('#page-review').check();page.locator('#approve').click();page.locator('#build').click()
  expect(page.locator('#output-status')).to_contain_text('Verified authored PDF ready',timeout=90000)
  page.locator('#final-review').check()
  with page.expect_download() as dl:page.locator('#download').click()
  search=tmp/'search.pdf';dl.value.save_as(search)
  with fitz.open(search) as check:assert len(check)==1 and check[0].get_text().strip()=='VISIBLE TEST' and len(check[0].get_images())==1
  reader=PdfReader(search,strict=True);assert len(reader.outline)==1 and reader.outline[0].title=='Start'
  assert not [u for u in requests[begin:] if u.startswith(('http:','https:'))]
  print('PASS actual OCR, reviewed text search, invisible rendering, source hidden text not copied, bookmark verified, offline',flush=True)
  ctx.set_offline(False);page.locator('#mode').select_option('bookmarks');page.locator('#prepare').click();expect(page.locator('#status')).to_contain_text('Ready. Choose',timeout=30000)
  begin=len(requests);ctx.set_offline(True);page.locator('#file').set_input_files(str(source));expect(page.locator('#status')).to_contain_text('Rendered pages ready',timeout=60000)
  page.locator('#bookmark').fill('Raster section');page.locator('#page-review').check();page.locator('#approve').click();page.locator('#build').click();expect(page.locator('#output-status')).to_contain_text('Verified authored PDF ready',timeout=90000)
  page.locator('#final-review').check()
  with page.expect_download() as dl:page.locator('#download').click()
  bookmark=tmp/'bookmarks.pdf';dl.value.save_as(bookmark)
  with fitz.open(bookmark) as check:assert not check[0].get_text().strip()
  assert PdfReader(bookmark,strict=True).outline[0].title=='Raster section'
  assert not [u for u in requests[begin:] if u.startswith(('http:','https:'))]
  print('PASS bookmark-only raster copy, zero text layer, offline',flush=True)
  ctx.set_offline(False);page.locator('#mode').select_option('form');page.locator('#prepare').click();expect(page.locator('#status')).to_contain_text('Ready. Author',timeout=30000)
  begin=len(requests);ctx.set_offline(True);page.locator('#form-title').fill('Contact form');page.locator('#form-labels').fill('Full name\n[ ] I agree');page.locator('#build').click();expect(page.locator('#output-status')).to_contain_text('Verified authored PDF ready',timeout=90000)
  page.locator('#final-review').check()
  with page.expect_download() as dl:page.locator('#download').click()
  form=tmp/'form.pdf';dl.value.save_as(form);fields=PdfReader(form,strict=True).get_fields();assert len(fields)==2 and fields['field_01']['/FT']=='/Tx' and fields['field_02']['/FT']=='/Btn'
  assert not [u for u in requests[begin:] if u.startswith(('http:','https:'))]
  print('PASS authored blank text field and checkbox independently verified offline',flush=True)
  assert not errors,errors
  browser.close()
finally:server.terminate();server.wait(timeout=5)
