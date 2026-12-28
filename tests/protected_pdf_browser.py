from pathlib import Path
from playwright.sync_api import sync_playwright,expect
from pypdf import PdfReader
import fitz,os,subprocess,tempfile,time,urllib.request
root=Path(__file__).resolve().parents[1];base='http://127.0.0.1:8794';server=subprocess.Popen(['python',str(root/'serve.py'),'--port','8794'],cwd=root,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
try:
 for _ in range(100):
  try:urllib.request.urlopen(base+'/protect-photo.html',timeout=1).close();break
  except Exception:time.sleep(.1)
 else:raise RuntimeError('Server failed')
 with tempfile.TemporaryDirectory() as t,sync_playwright() as p:
  tmp=Path(t);b=p.chromium.launch(executable_path=os.environ['CHROMIUM_PATH'],headless=True);ctx=b.new_context(accept_downloads=True,service_workers='block',viewport={'width':1280,'height':900})
  page=ctx.new_page();req=[];err=[];ctx.on('request',lambda r:req.append(r.url));page.on('pageerror',lambda e:err.append(str(e)))
  page.goto(base+'/security-tools.html');page.get_by_role('link',name='Lock photo as PDF',exact=False).click();expect(page.locator('#status')).to_contain_text('Ready.',timeout=60000);start=len(req);ctx.set_offline(True)
  pw='example secure passphrase #93'
  for typ in ['png','jpg']:
   f=root/'tests/fixtures'/('with_metadata.'+typ);page.locator('#file').set_input_files(str(f));expect(page.locator('#status')).to_contain_text('Photo ready',timeout=45000);expect(page.locator('#protect')).to_be_disabled()
   page.locator('#review').check();page.locator('#password').fill(pw);page.locator('#confirm').fill('different passphrase');page.locator('#protect').click();expect(page.locator('#status')).to_contain_text('do not match');expect(page.locator('#output')).to_be_hidden()
   page.locator('#confirm').fill(pw);page.locator('#protect').click();expect(page.locator('#status')).to_contain_text('Protected PDF verified',timeout=120000)
   with page.expect_download() as d:page.locator('#download').click()
   output=tmp/(typ+'.pdf');d.value.save_as(output);a=output.read_bytes();assert a.startswith(b'%PDF-') and b'PRIVATE' not in a and pw.encode() not in a 
   reader=PdfReader(output,strict=True);assert reader.is_encrypted
   enc=reader.trailer['/Encrypt'];assert int(enc['/V'])==5 and int(enc['/R'])==6 and int(enc['/Length'])==256 and enc['/CF']['/StdCF']['/CFM']=='/AESV3'
   assert reader.decrypt('')==0 and reader.decrypt('incorrect password')==0 and reader.decrypt(pw)!=0;assert len(reader.pages)==1
   with fitz.open(output) as doc:
    assert doc.needs_pass and doc.authenticate('')==0 and doc.authenticate('wrong')==0 and doc.authenticate(pw)>0
    pix=doc[0].get_pixmap();assert pix.width>0 and pix.height>0
    if typ=='png':
     assert pix.width>pix.height
     expected=(28,190,105);actual=pix.pixel(pix.width//2,pix.height//2);assert all(abs(x-y)<=4 for x,y in zip(actual,expected)),actual
    else:assert pix.height>pix.width
   print('PASS',typ, 'R6 AESV3, wrong and missing password rejected by two independent PDF readers, correct password rendered, bytes',len(a),flush=True)
  page.locator('#file').set_input_files(str(root/'tests/fixtures/animated.png'));expect(page.locator('#status')).to_contain_text('Animated PNG',timeout=30000);expect(page.locator('#output')).to_be_hidden();expect(page.locator('#protect')).to_be_disabled()
  assert not [u for u in req[start:] if u.startswith(('http:','https:'))],req[start:];assert not err,err
  print('PASS offline/no HTTP, invalid input and stale output rejected')
  ctx.set_offline(False);m=b.new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True);mp=m.new_page();mp.goto(base+'/protect-photo.html');expect(mp.locator('#status')).to_contain_text('Ready.',timeout=60000);assert mp.evaluate('document.documentElement.scrollWidth <= innerWidth')
  b.close();print('PASS mobile viewport')
finally:server.terminate();server.wait(timeout=5)
