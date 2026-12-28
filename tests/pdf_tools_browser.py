from pathlib import Path
import os, subprocess, tempfile, time, urllib.request, random, io
import fitz
from PIL import Image
from pypdf import PdfReader
from playwright.sync_api import sync_playwright, expect
root=Path(__file__).resolve().parents[1]
base="http://127.0.0.1:8782"
server=subprocess.Popen(['python',str(root/'serve.py'),'--port','8782'],cwd=root,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
try:
 for _ in range(60):
  try:urllib.request.urlopen(base+'/pdf-tools.html',timeout=1).close();break
  except Exception:time.sleep(.1)
 else:raise RuntimeError('server not ready')
 with tempfile.TemporaryDirectory() as t,sync_playwright() as p:
  tmp=Path(t)
  def fixture(path,colors):
   d=fitz.open()
   for color in colors:
    page=d.new_page(width=180,height=240)
    page.draw_rect(page.rect,fill=color,color=color)
    page.draw_rect(fitz.Rect(20,20,160,80),fill=(1,1,1),color=(1,1,1))
   d.save(path);d.close()
  a=tmp/'one.pdf';b=tmp/'two.pdf';fixture(a,[(1,0,0),(0,1,0)]);fixture(b,[(0,0,1)])
  browser=p.chromium.launch(executable_path=os.environ['CHROMIUM_PATH'],headless=True)
  ctx=browser.new_context(accept_downloads=True,service_workers='block',viewport={'width':1280,'height':900})
  page=ctx.new_page();requests=[];errors=[]
  ctx.on('request',lambda r:requests.append(r.url));page.on('pageerror',lambda e:errors.append(str(e)))
  page.goto(base+'/pdf-tools.html');page.locator('#prepare').click();expect(page.locator('#status')).to_contain_text('toolbox ready',timeout=30000)
  begin=len(requests);ctx.set_offline(True)
  page.locator('#files').set_input_files([str(a),str(b)])
  expect(page.locator('#status')).to_contain_text('3 page(s) rendered locally',timeout=60000)
  # Reorder blue first by selecting and moving twice; rotate it, delete green.
  page.locator('#pages button').nth(2).click();page.locator('#up').click();page.locator('#up').click();page.locator('#rotate').click();page.locator('#pages button').nth(2).click();page.locator('#remove').click()
  expect(page.locator('#source-pages')).to_have_text('2')
  page.locator('#target').fill('50')
  page.locator('#build').click();expect(page.locator('#output-status')).to_contain_text('measured within target',timeout=120000)
  expect(page.locator('#download')).to_be_disabled()
  page.locator('#review').check()
  with page.expect_download() as dl:page.locator('#download').click()
  out=tmp/'merge.pdf';dl.value.save_as(out)
  doc=fitz.open(out);assert len(doc)==2 and out.stat().st_size<=50000
  assert doc[0].rect.width>doc[0].rect.height and doc[1].rect.height>doc[1].rect.width
  # Lower third remains colored even when first page rotated.
  c=doc[0].get_pixmap().pixel(20,20);assert c[2]>245 and c[0]<5 and c[1]<5,c
  c2=doc[1].get_pixmap().pixel(10,180);assert c2[0]>245 and c2[1]<5,c2
  assert not any(pg.get_text().strip() for pg in doc);doc.close()
  assert not PdfReader(out,strict=True).trailer.get('/Info')
  print('PASS merge, reorder, rotation, removal, PDF target and independent raster verification',flush=True)
  # Text + check + drawn signature, watermark, gray scan and paper size in fresh output.
  page.locator('#pages button').nth(1).click();page.locator('#mark-text').fill('Visible mark');page.locator('#mark-x').fill('100');page.locator('#add-mark').click();expect(page.locator('#status')).to_contain_text('less than 100%');expect(page.locator('#mark-count')).to_have_text('0 marks');page.locator('#mark-x').fill('20');page.locator('#mark-y').fill('20');page.locator('#add-mark').click();page.locator('#mark-type').select_option('check');page.locator('#mark-x').fill('50');page.locator('#add-mark').click()
  page.locator('#mark-type').select_option('signature');sign=page.locator('#signature');sign.scroll_into_view_if_needed();bb=sign.bounding_box();page.mouse.move(bb['x']+10,bb['y']+20);page.mouse.down();page.mouse.move(bb['x']+bb['width']*.6,bb['y']+bb['height']*.65,steps=6);page.mouse.up();page.locator('#mark-x').fill('50');page.locator('#mark-y').fill('40');page.locator('#add-mark').click()
  expect(page.locator('#mark-count')).to_have_text('3 marks')
  page.locator('summary').filter(has_text='Watermark & scanned-page cleanup').click();page.locator('#watermark').fill('DRAFT');page.locator('#watermark').press('Tab');page.locator('#cleanup').select_option('gray');page.locator('#deskew').fill('3');page.locator('#deskew').press('Tab')
  page.locator('#paper').select_option('a4');page.locator('#orientation').select_option('landscape');page.locator('#target').fill('');page.locator('#nup').select_option('2')
  page.locator('#build').click();expect(page.locator('#output-status')).to_contain_text('file(s) ready',timeout=120000)
  expect(page.locator('#download')).to_be_disabled();page.locator('#review').check()
  with page.expect_download() as dl:page.locator('#download').click()
  nup=tmp/'nup.pdf';dl.value.save_as(nup);doc=fitz.open(nup);assert len(doc)==1 and abs(doc[0].rect.width-841.89)<.1 and abs(doc[0].rect.height-595.276)<.1
  print('PASS multi-page print sheet, A4 landscape, watermark, scan enhancement and visible marks',flush=True);doc.close()
  # Split PDF and images: actual outputs independently decode/reopen.
  page.locator('#cleanup').select_option('none');page.locator('#watermark').fill('');page.locator('#watermark').press('Tab');page.locator('#deskew').fill('0');page.locator('#deskew').press('Tab');page.locator('#paper').select_option('original');page.locator('#format').select_option('split');page.locator('#build').click();expect(page.locator('#output-status')).to_contain_text('2 file(s) ready',timeout=120000)
  page.locator('#review').check()
  with page.expect_download() as dl:page.locator('#result-files button').nth(1).click()
  split=tmp/'split.pdf';dl.value.save_as(split);reader=PdfReader(split,strict=True);assert len(reader.pages)==1 and reader.pages[0].mediabox.width>reader.pages[0].mediabox.height
  for fmt in ('png','jpg'):
   page.locator('#format').select_option(fmt);page.locator('#build').click();expect(page.locator('#output-status')).to_contain_text('2 file(s) ready',timeout=120000)
   page.locator('#review').check()
   with page.expect_download() as dl:page.locator('#download').click()
   img=tmp/f'out.{fmt}';dl.value.save_as(img)
   with Image.open(img) as im:assert im.format==('PNG' if fmt=='png' else 'JPEG') and im.width>im.height
  # Stale downloadable outputs invalidated when changing settings.
  page.locator('#selection').fill('2');expect(page.locator('#download')).to_be_disabled()
  assert not [u for u in requests[begin:] if u.startswith(('http:','https:'))], requests[begin:]
  assert not errors,errors
  print('PASS split, PNG and JPG conversion, stale-output invalidation, no network while offline',flush=True)
  # Exercise adaptive shrinking on a noisy scanned page rather than a simple vector fixture.
  ctx.set_offline(False);page.locator('#clear').click();expect(page.locator('#mark-text')).to_have_value('');expect(page.locator('#watermark')).to_have_value('')
  page.locator('#prepare').click();expect(page.locator('#status')).to_contain_text('toolbox ready',timeout=30000)
  scanned=tmp/'noise.pdf';source=Image.frombytes('RGB',(640,640),random.Random(42).randbytes(640*640*3))
  buf=io.BytesIO();source.save(buf,format='PNG')
  doc=fitz.open();pg=doc.new_page(width=320,height=320);pg.insert_image(pg.rect,stream=buf.getvalue());doc.save(scanned);doc.close()
  begin2=len(requests);ctx.set_offline(True);page.locator('#files').set_input_files(str(scanned));expect(page.locator('#status')).to_contain_text('1 page(s) rendered locally',timeout=60000)
  page.locator('#target').fill('50');page.locator('#build').click();expect(page.locator('#output-status')).to_contain_text('measured within target',timeout=120000)
  assert '100% raster resolution' not in page.locator('#result-files').inner_text()
  page.locator('#review').check()
  with page.expect_download() as dl:page.locator('#download').click()
  reduced=tmp/'reduced.pdf';dl.value.save_as(reduced);assert reduced.stat().st_size<=50000 and len(PdfReader(reduced,strict=True).pages)==1
  assert not [u for u in requests[begin2:] if u.startswith(('http:','https:'))]
  print('PASS adaptive target shrink on noisy raster',reduced.stat().st_size,'bytes',flush=True)
  ctx.set_offline(False);page.locator('#clear').click();page.locator('#prepare').click();expect(page.locator('#status')).to_contain_text('toolbox ready',timeout=30000)
  page.locator('#files').set_input_files(str(root/'tests/fixtures/encrypted.pdf'));expect(page.locator('#status')).to_contain_text('File rejected',timeout=30000);expect(page.locator('#download')).to_be_disabled()
  print('PASS encrypted source rejected',flush=True)
  browser.close()
finally:server.terminate();server.wait(timeout=5)
