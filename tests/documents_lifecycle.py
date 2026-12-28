from pathlib import Path
from playwright.sync_api import sync_playwright, expect
import os, subprocess, tempfile, time, urllib.request
root=Path(__file__).resolve().parents[1];base='http://127.0.0.1:8788'
server=subprocess.Popen(['python',str(root/'serve.py'),'--port','8788'],cwd=root,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
try:
 for _ in range(80):
  try:urllib.request.urlopen(base+'/documents.html',timeout=1).close();break
  except Exception:time.sleep(.1)
 else:raise RuntimeError('Server failed')
 with tempfile.TemporaryDirectory() as tmp,sync_playwright() as p:
  path=Path(tmp)/'synthetic.csv';path.write_text('header,private\nvalue,PRIVATE\n')
  b=p.chromium.launch(executable_path=os.environ['CHROMIUM_PATH']);page=b.new_page()
  page.goto(base+'/documents.html');expect(page.locator('#status')).to_contain_text('Ready',timeout=30000)
  page.locator('#mode-csv').click();page.locator('#csv-file').set_input_files(str(path));page.locator('#csv-load').click();expect(page.locator('#csv-summary')).to_contain_text('2 columns')
  page.locator('#csv-export').click();expect(page.locator('#csv-download')).to_be_enabled()
  # A simulated persisted transition calls the exact event handlers used by BFCache.
  page.evaluate("""() => {document.getElementById('ocr-output').value='SYNTHETIC OCR';document.getElementById('qr-output').value='SYNTHETIC QR';window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}));}""")
  expect(page.locator('#csv-file')).to_have_value('');expect(page.locator('#csv-columns')).to_be_empty();expect(page.locator('#csv-download')).to_be_disabled();expect(page.locator('#ocr-output')).to_have_value('');expect(page.locator('#qr-output')).to_have_value('')
  page.evaluate("window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}))")
  expect(page.locator('#status')).to_contain_text('Ready',timeout=30000)
  page.locator('#mode-qr').click();page.locator('#qr-input').fill('restored');page.locator('#qr-generate').click();expect(page.locator('#status')).to_contain_text('QR generated and verified',timeout=30000)
  page.locator('#clear').click();expect(page.locator('#qr-input')).to_have_value('');expect(page.locator('#qr-result')).to_be_hidden()
  b.close();print('PASS persisted page lifecycle clears private references and restarts worker')
finally:server.terminate();server.wait(5)
