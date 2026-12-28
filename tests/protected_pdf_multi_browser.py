from pathlib import Path
from playwright.sync_api import sync_playwright,expect
from pypdf import PdfReader
import fitz,os,subprocess,tempfile,time,urllib.request
root=Path(__file__).resolve().parents[1];base='http://127.0.0.1:8801';server=subprocess.Popen(['python',str(root/'serve.py'),'--port','8801'],cwd=root,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
try:
 for _ in range(100):
  try:urllib.request.urlopen(base+'/protect-photo.html',timeout=1).close();break
  except Exception:time.sleep(.1)
 else:raise RuntimeError('Server failed')
 with tempfile.TemporaryDirectory() as t,sync_playwright() as p:
  tmp=Path(t);b=p.chromium.launch(executable_path=os.environ['CHROMIUM_PATH'],headless=True);ctx=b.new_context(accept_downloads=True,service_workers='block',viewport={'width':1280,'height':900})
  page=ctx.new_page();req=[];err=[];ctx.on('request',lambda r:req.append(r.url));page.on('pageerror',lambda e:err.append(str(e)))
  page.goto(base+'/protect-photo.html');expect(page.locator('#status')).to_contain_text('Ready.',timeout=60000);start=len(req);ctx.set_offline(True)
  pw='example unique password phrase 763!'
  for typ in ['privacy.pdf','rotated.pdf']:
   source=root/'tests/fixtures'/typ
   page.locator('#file').set_input_files(str(source));expect(page.locator('#status')).to_contain_text('PDF ready',timeout=120000)
   expect(page.locator('#page-number')).to_have_text('Page 1 of 2')
   page.locator('#password').fill(pw);page.locator('#confirm').fill(pw);page.locator('#review').check();expect(page.locator('#protect')).to_be_disabled()
   expect(page.locator('#review-progress')).to_have_text('1 / 2 page(s) reviewed')
   page.locator('#next-page').click();expect(page.locator('#page-number')).to_have_text('Page 2 of 2');expect(page.locator('#review')).not_to_be_checked();page.locator('#review').check()
   expect(page.locator('#protect')).to_be_enabled()
   page.locator('#prev-page').click();expect(page.locator('#review')).to_be_checked();page.locator('#review').uncheck();expect(page.locator('#protect')).to_be_disabled();page.locator('#review').check()
   page.locator('#protect').click();expect(page.locator('#status')).to_contain_text('Protected PDF verified',timeout=180000)
   with page.expect_download() as d:page.locator('#download').click()
   output=tmp/typ;d.value.save_as(output)
   reader=PdfReader(output,strict=True);assert reader.is_encrypted
   enc=reader.trailer['/Encrypt'];assert int(enc['/V'])==5 and int(enc['/R'])==6 and int(enc['/Length'])==256 and enc['/CF']['/StdCF']['/CFM']=='/AESV3'
   assert reader.decrypt('')==0 and reader.decrypt('wrong')==0 and reader.decrypt(pw)!=0;assert len(reader.pages)==2
   root_dict=reader.trailer['/Root'];assert '/OpenAction' not in root_dict and '/Names' not in root_dict and '/AcroForm' not in root_dict
   assert all('/Annots' not in pg and not pg.extract_text().strip() for pg in reader.pages)
   with fitz.open(output) as doc, fitz.open(source) as original:
    assert doc.needs_pass and doc.authenticate('')==0 and doc.authenticate('wrong')==0 and doc.authenticate(pw)>0
    for i in range(2):
     assert abs(doc[i].rect.width-original[i].rect.width)<.02 and abs(doc[i].rect.height-original[i].rect.height)<.02
     pix=doc[i].get_pixmap();assert pix.width and pix.height
   print('PASS',typ,'two pages manually reviewed, R6 AESV3, independent readers reject wrong passwords, correct renders and no actions/embedded names/forms/text',flush=True)
  page.locator('#file').set_input_files(str(root/'tests/fixtures/encrypted.pdf'));expect(page.locator('#status')).to_contain_text('Encrypted PDF',timeout=60000);expect(page.locator('#output')).to_be_hidden();expect(page.locator('#protect')).to_be_disabled()
  assert not [u for u in req[start:] if u.startswith(('http:','https:'))],req[start:];assert not err,err
  print('PASS encrypted sources rejected, no stale output and no post-preparation network',flush=True)
  b.close()
finally:server.terminate();server.wait(timeout=5)
