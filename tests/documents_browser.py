from pathlib import Path
from playwright.sync_api import sync_playwright, expect
from PIL import Image, ImageDraw, ImageFont
import os, tempfile, subprocess, time, urllib.request, zipfile, json, csv
root=Path(__file__).resolve().parents[1]
port=8783
base=f'http://127.0.0.1:{port}'
server=subprocess.Popen(['python',str(root/'serve.py'),'--port',str(port)],cwd=root,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
try:
 for i in range(60):
  try: urllib.request.urlopen(base+'/documents.html',timeout=1).close();break
  except Exception:time.sleep(.1)
 else:raise RuntimeError('Document server failed')
 with tempfile.TemporaryDirectory() as tmp,sync_playwright() as p:
  tmp=Path(tmp)
  xlsx=tmp/'fixture.xlsx'
  with zipfile.ZipFile(xlsx,'w',zipfile.ZIP_DEFLATED) as z:
   z.writestr('[Content_Types].xml','<Types/>');z.writestr('docProps/core.xml','<cp:coreProperties><dc:creator>PRIVATE_AUTHOR_CANARY</dc:creator></cp:coreProperties>');z.writestr('xl/workbook.xml','<workbook><sheet state="veryHidden"/></workbook>');z.writestr('xl/worksheets/sheet1.xml','<worksheet><c><f>PRIVATE_FORMULA_CANARY</f></c></worksheet>');z.writestr('xl/comments1.xml','<comments><comment>PRIVATE_COMMENT_CANARY</comment></comments>')
  csvfile=tmp/'fixture.csv';csvfile.write_text('Name,Private,Score\nAlice,SECRET_CELL,=1+2\nBob,HIDDEN_CELL,42\n',encoding='utf8')
  image=tmp/'ocr-test.png';im=Image.new('RGB',(1000,360),'white');draw=ImageDraw.Draw(im);font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',60);draw.text((50,60),'Synthetic Invoice 12345',font=font,fill='black');draw.text((50,160),'LOCAL DOCUMENT TEST',font=font,fill='black');im.save(image)
  pdf=tmp/'ocr-test.pdf';im.save(pdf,'PDF',resolution=100)
  browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/tmp/chromium'),headless=True)
  ctx=browser.new_context(accept_downloads=True,service_workers='block',viewport={'width':1280,'height':900});page=ctx.new_page();requests=[];errors=[];ctx.on('request',lambda r:requests.append(r.url));page.on('pageerror',lambda e:errors.append(str(e)))
  page.goto(base+'/documents.html');expect(page.locator('#status')).to_contain_text('Ready',timeout=30000)
  page.locator('#ocr-prepare').click();expect(page.locator('#status')).to_contain_text('Ready. Choose a file',timeout=90000)
  start=len(requests);ctx.set_offline(True)
  page.locator('#ocr-file').set_input_files(str(image));page.locator('#ocr-run').click();expect(page.locator('#status')).to_contain_text('Text extraction complete',timeout=120000);text=page.locator('#ocr-output').input_value();assert '12345' in text and 'DOCUMENT' in text,text
  with page.expect_download() as d:page.locator('#ocr-download').click()
  out=tmp/'text.txt';d.value.save_as(out);assert '12345' in out.read_text()
  print('PASS local image OCR text and download',repr(text),flush=True)
  page.locator('#ocr-file').set_input_files(str(root/'tests/fixtures/hindi.png'));page.locator('#ocr-run').click();expect(page.locator('#status')).to_contain_text('Text extraction complete',timeout=120000);hindi=page.locator('#ocr-output').input_value();assert any('\u0900'<=ch<='\u097f' for ch in hindi),hindi
  print('PASS Hindi OCR returns Devanagari text',flush=True)
  # OCR assets remain local; now switch to QR, Office, CSV while offline.
  page.locator('#mode-qr').click();page.locator('#qr-input').fill('https://example.org/clean');page.locator('#qr-generate').click();expect(page.locator('#status')).to_contain_text('QR generated and verified',timeout=30000)
  with page.expect_download() as d:page.locator('#qr-download').click()
  qr=tmp/'qr.png';d.value.save_as(qr);assert Image.open(qr).size[0]>=290;assert not Image.open(qr).info
  page.locator('#qr-file').set_input_files(str(qr));page.locator('#qr-read').click();expect(page.locator('#qr-output')).to_have_value('https://example.org/clean',timeout=30000);expect(page.locator('#qr-kind')).to_contain_text('HTTPS URL');assert page.url==base+'/documents.html'
  print('PASS QR generate / download / inspect exact payload offline',flush=True)
  page.locator('#mode-office').click();page.locator('#office-file').set_input_files(str(xlsx));page.locator('#office-run').click();expect(page.locator('#status')).to_contain_text('Office inspection complete',timeout=30000);expect(page.locator('#office-list')).to_contain_text('Hidden sheets');expect(page.locator('#office-list')).to_contain_text('Comments / notes');expect(page.locator('#office-list')).to_contain_text('Formulas')
  with page.expect_download() as d:page.locator('#office-download').click()
  report=tmp/'report.json';d.value.save_as(report);r=report.read_text();assert not any(x in r for x in ['PRIVATE_AUTHOR_CANARY','PRIVATE_FORMULA_CANARY','PRIVATE_COMMENT_CANARY']);assert json.loads(r)['kind']=='Excel'
  print('PASS Office inspection categories-only report',flush=True)
  page.locator('#mode-csv').click();page.locator('#csv-file').set_input_files(str(csvfile));page.locator('#csv-load').click();expect(page.locator('#csv-summary')).to_contain_text('3 columns');page.locator('#csv-columns input').nth(1).uncheck();page.locator('#csv-export').click();expect(page.locator('#csv-result')).to_contain_text('1 formula-like cells')
  with page.expect_download() as d:page.locator('#csv-download').click()
  cleaned=tmp/'cleaned.csv';d.value.save_as(cleaned);rows=list(csv.reader(cleaned.open()));assert rows==[['Name','Score'],['Alice',"'=1+2"],['Bob','42']],rows;assert 'SECRET_CELL' not in cleaned.read_text()
  assert not [r for r in requests[start:] if r.startswith(('http:','https:'))],requests[start:]
  print('PASS selected-column CSV, formula neutralization, no post-preparation HTTP',flush=True)
  ctx.set_offline(False)
  page.locator('#mode-ocr').click();page.locator('#ocr-source').select_option('pdf');page.locator('#ocr-prepare').click();expect(page.locator('#status')).to_contain_text('Ready. Choose a file',timeout=90000)
  start=len(requests);ctx.set_offline(True);page.locator('#ocr-file').set_input_files(str(pdf));page.locator('#ocr-run').click();expect(page.locator('#status')).to_contain_text('Text extraction complete',timeout=120000);text=page.locator('#ocr-output').input_value();assert '12345' in text and 'Page 1' in text,text;assert not [r for r in requests[start:] if r.startswith(('http:','https:'))],requests[start:]
  print('PASS PDF raster OCR offline',repr(text),flush=True)
  ctx.set_offline(False)
  page.evaluate("window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}))")
  expect(page.locator('#ocr-output')).to_have_value('');expect(page.locator('#ocr-file')).to_have_value('');expect(page.locator('#ocr-download')).to_be_disabled()
  page.evaluate("window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}))")
  expect(page.locator('#status')).to_contain_text('Ready',timeout=30000);expect(page.locator('#ocr-prepare')).to_be_enabled()
  page.locator('#mode-qr').click();page.locator('#qr-input').fill('restored workspace');page.locator('#qr-generate').click();expect(page.locator('#status')).to_contain_text('QR generated and verified',timeout=30000)
  page.locator('#clear').click();expect(page.locator('#qr-input')).to_have_value('');expect(page.locator('#qr-result')).to_be_hidden()
  print('PASS pagehide clears private references, persisted pageshow recreates a functional worker',flush=True)
  assert not errors,errors
  browser.close()
finally:server.terminate();server.wait(5)
