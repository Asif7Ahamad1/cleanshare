from pathlib import Path
from playwright.sync_api import sync_playwright,expect
import os,subprocess,tempfile,time,urllib.request,pyzipper
root=Path(__file__).resolve().parents[1];base='http://127.0.0.1:8802';server=subprocess.Popen(['python',str(root/'serve.py'),'--port','8802'],cwd=root,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
try:
 for _ in range(100):
  try:urllib.request.urlopen(base+'/secure-archive.html',timeout=1).close();break
  except Exception:time.sleep(.1)
 else:raise RuntimeError('Server failed')
 with tempfile.TemporaryDirectory() as t,sync_playwright() as p:
  tmp=Path(t);b=p.chromium.launch(executable_path=os.environ['CHROMIUM_PATH'],headless=True);ctx=b.new_context(accept_downloads=True,service_workers='block',viewport={'width':1280,'height':900});page=ctx.new_page();req=[];err=[];ctx.on('request',lambda r:req.append(r.url));page.on('pageerror',lambda e:err.append(str(e)))
  page.goto(base+'/security-tools.html');page.locator('[data-generator=password]').click();password=page.locator('#security-password').input_value();assert len(password)==24;expect(page.locator('#security-confirm')).to_have_value(password);page.locator('[data-generator=show]').check();expect(page.locator('#security-password')).to_have_attribute('type','text');page.locator('#security-clear').click();expect(page.locator('#security-password')).to_have_value('');expect(page.locator('#security-password')).to_have_attribute('type','password')
  page.get_by_role('link',name='Lock multiple files',exact=False).click();expect(page.locator('#status')).to_contain_text('Ready.',timeout=60000);start=len(req);ctx.set_offline(True)
  a=tmp/'one.bin';a.write_bytes(bytes(range(256))*4097);c=tmp/'empty.txt';c.write_bytes(b'');d=tmp/'photo.png';d.write_bytes((root/'tests/fixtures/with_metadata.png').read_bytes())
  page.locator('#files').set_input_files([str(a),str(c),str(d)]);expect(page.locator('#status')).to_contain_text('Files ready')
  page.locator('[data-generator=phrase]').click();pw=page.locator('#password').input_value();assert len(pw.split('-'))==10;assert page.locator('#confirm').input_value()==pw;expect(page.locator('#protect')).to_be_disabled()
  page.locator('#review').check();page.locator('#protect').click();expect(page.locator('#status')).to_contain_text('Protected ZIP verified',timeout=120000)
  with page.expect_download() as dl:page.locator('#download').click()
  dest=tmp/'secure.zip';dl.value.save_as(dest)
  with pyzipper.AESZipFile(dest) as z:
   assert z.namelist()==['01-one.bin','02-empty.txt','03-photo.png']
   for entry in z.infolist():
    assert entry.wz_aes_strength==3 and entry.wz_aes_version==2 and entry.flag_bits&1
    try:z.read(entry,pwd=b'wrong')
    except (RuntimeError,ValueError):pass
    else:raise AssertionError('wrong password worked')
   for name,f in zip(z.namelist(),[a,c,d]):assert z.read(name,pwd=pw.encode())==f.read_bytes()
  assert pw.encode() not in dest.read_bytes()
  print('PASS standard WinZip AES-256 AE-2 for three entries including empty file; independent pyzipper rejects wrong passwords and restores exact original bytes',flush=True)
  page.locator('#files').set_input_files([{'name':f'{i}.bin','mimeType':'application/octet-stream','buffer':b'x'} for i in range(13)])
  expect(page.locator('#status')).to_contain_text('1–12');expect(page.locator('#output')).to_be_hidden();expect(page.locator('#protect')).to_be_disabled()
  assert not [u for u in req[start:] if u.startswith(('http:','https:'))],req[start:];assert not err,err
  ctx.set_offline(False);page.locator('#clear').click();expect(page.locator('#status')).to_contain_text('Ready.',timeout=30000);page.set_viewport_size({'width':390,'height':844});assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
  print('PASS generated password+passphrase, invalid selection clears stale ZIP, no post-preparation network, mobile viewport',flush=True);b.close()
finally:server.terminate();server.wait(timeout=5)
