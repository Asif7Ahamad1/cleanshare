"""Real Chromium end-to-end integrity workspace using temporary test files."""
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
import subprocess,time,urllib.request,tempfile,os,hashlib,json,zipfile

root=Path(__file__).resolve().parents[1]
port=int(os.environ.get('INTEGRITY_TEST_PORT','8805'))
base='http://127.0.0.1:'+str(port)
server=subprocess.Popen(['python',str(root/'serve.py'),'--port',str(port)],cwd=root,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
def download(page,path):
    with page.expect_download() as d:page.locator('#integrity-download').click()
    d.value.save_as(path)
def done(page,text):
    expect(page.locator('#integrity-summary')).to_contain_text(text,timeout=45000)
def ready(page):
    expect(page.locator('#integrity-status')).to_contain_text('Ready.',timeout=30000)
try:
    for _ in range(80):
        try:urllib.request.urlopen(base+'/integrity.html',timeout=1).close();break
        except Exception:time.sleep(.1)
    else:raise RuntimeError('Server did not start')
    with tempfile.TemporaryDirectory() as d,sync_playwright() as p:
        tmp=Path(d)
        a=tmp/'private-name.dat';a.write_bytes(bytes(range(256))*11000)
        b=tmp/'second.txt';b.write_text('one other file')
        pw='test long password for local backup'
        browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),headless=True)
        ctx=browser.new_context(accept_downloads=True,service_workers='block',viewport={'width':1280,'height':900})
        page=ctx.new_page();requests=[];errors=[]
        ctx.on('request',lambda req:requests.append(req.url));page.on('pageerror',lambda e:errors.append(str(e)))
        response=page.goto(base+'/integrity.html');ready(page)
        assert "connect-src 'none'" in response.headers.get('content-security-policy','')
        start=len(requests);ctx.set_offline(True)
        page.locator('#manifest-files').set_input_files([str(a),str(b)]);page.locator('#manifest-run').click();done(page,'2 file(s) hashed')
        manifest=tmp/'manifest.json';download(page,manifest);m=json.loads(manifest.read_text())
        assert not m['names'] and 'private-name' not in manifest.read_text()
        assert m['entries'][0]['sha256']==hashlib.sha256(a.read_bytes()).hexdigest()
        page.locator('#manifest-action').select_option('verify');expect(page.locator('#integrity-result')).to_be_hidden()
        page.locator('#manifest-reference').set_input_files(str(manifest));page.locator('#manifest-files').set_input_files([str(b),str(a)])
        page.locator('#manifest-run').click();done(page,'All selected files match')
        page.locator('#manifest-files').set_input_files([str(a)]);page.locator('#manifest-run').click();done(page,'do not fully match')
        assert '1' in page.locator('#integrity-table-body').inner_text()
        print('PASS: offline multi-chunk SHA-256 manifest, default names omitted, order-independent verification and missing file',flush=True)
        page.locator('#mode-audit').click()
        src=root/'tests/fixtures/with_metadata.jpg';page.locator('#audit-files').set_input_files([str(src),str(b)])
        page.locator('#audit-run').click();done(page,'2 selected file(s) inspected')
        expect(page.locator('#integrity-table-body')).to_contain_text('Location (GPS)')
        audit=tmp/'audit.json';download(page,audit)
        assert 'with_metadata.jpg' not in audit.read_text() and 'second.txt' not in audit.read_text()
        page.locator('#mode-upload').click();page.locator('#upload-files').set_input_files(str(src))
        page.locator('#upload-format').select_option('jpeg');page.locator('#upload-each').fill('20000');page.locator('#upload-total').fill('20000')
        page.locator('#upload-run').click();done(page,'Meets the entered technical limits')
        page.locator('#upload-format').select_option('pdf');expect(page.locator('#integrity-result')).to_be_hidden()
        page.locator('#upload-run').click();done(page,'Does not meet')
        print('PASS: offline category-only folder audit, actual-prefix upload limits and stale result invalidation',flush=True)
        page.locator('#mode-backup').click();page.locator('#backup-files').set_input_files([str(a),str(b)])
        page.locator('#backup-password').fill(pw);page.locator('#backup-confirm').fill(pw);page.locator('#backup-reviewed').check()
        page.locator('#backup-run').click();done(page,'Encrypted backup created')
        expect(page.locator('#backup-password')).to_have_value('')
        encrypted=tmp/'backup.cse';download(page,encrypted)
        assert encrypted.read_bytes().startswith(b'CSENC01\0') and b'private-name.dat' not in encrypted.read_bytes()
        page.locator('#backup-action').select_option('restore');page.locator('#backup-source').set_input_files(str(encrypted))
        page.locator('#backup-password').fill('incorrect test password');page.locator('#backup-reviewed').check();page.locator('#backup-run').click()
        expect(page.locator('#integrity-status')).to_contain_text('Authentication failed',timeout=45000)
        expect(page.locator('#integrity-download')).to_be_disabled()
        page.locator('#backup-password').fill(pw);page.locator('#backup-run').click();done(page,'Backup authenticated')
        expect(page.locator('#integrity-download')).to_be_disabled();page.locator('#integrity-accept-output').check()
        restored=tmp/'restored.zip';download(page,restored)
        with zipfile.ZipFile(restored) as z:
            assert z.testzip() is None
            assert z.namelist()==['file-001.dat','file-002.txt']
            assert z.read('file-001.dat')==a.read_bytes() and z.read('file-002.txt')==b.read_bytes()
        print('PASS: offline portable CSE backup, wrong password blocked, restored ZIP CRC and exact bytes verified',flush=True)
        page.locator('#mode-dashboard').click();page.locator('#release-file').set_input_files(str(a))
        page.locator('#release-sha').fill(hashlib.sha256(a.read_bytes()).hexdigest());page.locator('#release-run').click();done(page,'Release bytes match')
        page.locator('#release-sha').fill('0'*64);expect(page.locator('#integrity-result')).to_be_hidden();page.locator('#release-run').click();done(page,'SHA-256 mismatch')
        assert not [u for u in requests[start:] if u.startswith(('http:','https:'))],requests[start:]
        assert not errors,errors
        ctx.set_offline(False)
        page.evaluate("""()=>{window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}));document.querySelector('#release-sha').value='restored sensitive value';window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}));}""")
        ready(page);expect(page.locator('#release-sha')).to_have_value('');expect(page.locator('#integrity-result')).to_be_hidden()
        page.set_viewport_size({'width':390,'height':844})
        assert page.locator('main').evaluate('(e)=>e.scrollWidth<=e.clientWidth+2')
        print('PASS: offline release verification match/mismatch and no HTTP requests, sensitive state cleared on BFCache restoration, mobile fit',flush=True)
        browser.close()
finally:
    server.terminate()
    try:server.wait(5)
    except subprocess.TimeoutExpired:server.kill();server.wait()
