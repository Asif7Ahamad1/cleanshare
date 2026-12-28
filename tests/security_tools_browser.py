from pathlib import Path
from playwright.sync_api import sync_playwright, expect
import subprocess, time, urllib.request, tempfile, os, hashlib, json

root=Path(__file__).resolve().parents[1]
port=8784
base='http://127.0.0.1:'+str(port)
server=subprocess.Popen(['python',str(root/'serve.py'),'--port',str(port)],cwd=root,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
def wait_status(page):
    expect(page.locator('#security-status')).to_contain_text('ready.',timeout=30000)
try:
    for _ in range(80):
        try:urllib.request.urlopen(base+'/security-tools.html',timeout=1).close();break
        except Exception:time.sleep(.1)
    else:raise RuntimeError('Server failed to serve security workspace')
    with tempfile.TemporaryDirectory() as d,sync_playwright() as p:
        tmp=Path(d)
        browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),headless=True)
        ctx=browser.new_context(accept_downloads=True,service_workers='block',viewport={'width':1280,'height':900})
        page=ctx.new_page();requests=[];errors=[]
        ctx.on('request',lambda req:requests.append(req.url));page.on('pageerror',lambda e:errors.append(str(e)))
        response=page.goto(base+'/security-tools.html')
        assert "connect-src 'none'" in response.headers.get('content-security-policy','')
        expect(page.get_by_role('heading',name='Lock a file. Share privately.')).to_be_visible()
        page.locator('#security-advanced summary').click();start=len(requests);ctx.set_offline(True)
        source=root/'tests/fixtures/with_metadata.jpg'
        page.locator('#security-file').set_input_files(str(source));wait_status(page)
        expect(page.locator('#security-type')).to_have_text('JPEG image')
        expect(page.locator('#security-extension')).to_have_text('Matches signature')
        expect(page.locator('#security-categories')).to_contain_text('Location (GPS)')
        expect(page.locator('#security-origin')).to_contain_text('origin unverified')
        d=hashlib.sha256(source.read_bytes()).hexdigest()
        expect(page.locator('#security-digest')).to_have_value(d)
        page.locator('#security-expected').fill(d.upper());page.locator('#security-compare').click()
        expect(page.locator('#security-compare-result')).to_contain_text('Hash match:')
        page.locator('#security-expected').fill('0'*64);page.locator('#security-compare').click()
        expect(page.locator('#security-compare-result')).to_contain_text('Hash mismatch:')
        page.locator('#security-check-visible').check()
        with page.expect_download() as dl:page.locator('#security-receipt').click()
        rec=tmp/'receipt.json';dl.value.save_as(rec)
        data=json.loads(rec.read_text());assert data['checklist']['reviewedVisible'] and not data['checklist']['reviewedMetadata']
        assert data['certifiedSafe'] is False and 'sha256' not in data and 'filename' not in data
        assert 'PRIVATE_AUTHOR' not in rec.read_text()
        fake=tmp/'fake.png';fake.write_bytes(source.read_bytes())
        page.locator('#security-file').set_input_files(str(fake));wait_status(page)
        expect(page.locator('#security-extension')).to_have_text('Mismatch — review')
        print('PASS: byte signature, JPEG metadata categories, mismatch, SHA-256 match/mismatch, privacy receipt',flush=True)
        plain=tmp/'private-original.dat';plain.write_bytes(bytes(range(256))*4097)
        pw='example long passphrase for testing'
        page.locator('#security-file').set_input_files(str(plain));wait_status(page)
        page.locator('#security-password').fill(pw);page.locator('#security-confirm').fill('different-confirmation')
        page.locator('#security-protect').click();expect(page.locator('#security-crypto-status')).to_contain_text('do not match')
        expect(page.locator('#security-output-wrap')).to_be_hidden()
        page.locator('#security-password').fill(pw);page.locator('#security-confirm').fill(pw);page.locator('#security-protect').click()
        expect(page.locator('#security-crypto-status')).to_contain_text('Encrypted successfully',timeout=30000)
        expect(page.locator('#security-password')).to_have_value('')
        with page.expect_download() as dl:page.locator('#security-output').click()
        encrypted=tmp/'cipher.cse';dl.value.save_as(encrypted)
        assert b'private-original.dat' not in encrypted.read_bytes()
        assert encrypted.read_bytes().startswith(b'CSENC01\0')
        # Invalid multi-file drop must purge the previous valid file, hash, report and output.
        page.locator('#security-drop').dispatch_event('drop', {
            'dataTransfer': page.evaluate_handle("() => {const d=new DataTransfer();d.items.add(new File(['a'],'a.txt'));d.items.add(new File(['b'],'b.txt'));return d}")
        })
        expect(page.locator('#security-status')).to_contain_text('Drop exactly one file')
        expect(page.locator('#security-digest')).to_have_value('')
        expect(page.locator('#security-report')).to_be_hidden()
        expect(page.locator('#security-output-wrap')).to_be_hidden()
        assert page.locator('#security-output').get_attribute('href') is None
        for id in ['compare','copy','protect','receipt']:
            expect(page.locator('#security-'+id)).to_be_disabled()
        page.locator('#security-file').set_input_files(str(encrypted));wait_status(page)
        expect(page.locator('#security-structure-detail')).to_contain_text('not checked until password')
        page.locator('#security-decrypt-mode').click()
        page.locator('#security-password').fill('incorrect password');page.locator('#security-protect').click()
        expect(page.locator('#security-crypto-status')).to_contain_text('Authentication failed',timeout=30000)
        expect(page.locator('#security-output-wrap')).to_be_hidden()
        page.locator('#security-password').fill(pw);page.locator('#security-protect').click()
        expect(page.locator('#security-crypto-status')).to_contain_text('Authentication passed',timeout=30000)
        expect(page.locator('#security-recovered-name')).to_contain_text('private-original.dat')
        with page.expect_download() as dl:page.locator('#security-output').click()
        assert dl.value.suggested_filename=='cleanshare-decrypted.bin'
        decrypted=tmp/'decrypted.bin';dl.value.save_as(decrypted)
        assert decrypted.read_bytes()==plain.read_bytes()
        bad=tmp/'tampered.cse';b=bytearray(encrypted.read_bytes());b[-1]^=1;bad.write_bytes(b)
        page.locator('#security-file').set_input_files(str(bad));wait_status(page)
        page.locator('#security-password').fill(pw);page.locator('#security-protect').click()
        expect(page.locator('#security-crypto-status')).to_contain_text('Authentication failed',timeout=30000)
        expect(page.locator('#security-output-wrap')).to_be_hidden()
        page.locator('#security-password').fill(pw);page.locator('#security-protect').click()
        page.locator('#security-clear').click();expect(page.locator('#security-status')).to_contain_text('Session cleared')
        expect(page.locator('#security-report')).to_be_hidden();expect(page.locator('#security-digest')).to_have_value('')
        expect(page.locator('#security-protect')).to_be_disabled();expect(page.locator('#security-output-wrap')).to_be_hidden()
        expect(page.locator('#security-file')).to_be_enabled(timeout=30000)
        expect(page.locator('#security-copy')).to_be_disabled()
        assert not [u for u in requests[start:] if u.startswith(('http:','https:'))],requests[start:]
        assert not errors,errors
        assert page.get_by_role('link',name='Open Velvet Transfer').get_attribute('rel')=='noopener noreferrer'
        print('PASS: offline AES-GCM .cse round trip (1 MiB+), wrong password, ciphertext tampering, clear during crypto, no HTTP requests',flush=True)
        ctx.set_offline(False)
        # Simulate BFCache restoration after pagehide, including a browser-restored input.
        page.locator('#security-file').set_input_files(str(source));wait_status(page)
        page.evaluate("() => {window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}));document.querySelector('#security-password').value='restored simulated password';document.querySelector('#security-expected').value='restored simulated hash';window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}));}")
        expect(page.locator('#security-password')).to_have_value('')
        expect(page.locator('#security-expected')).to_have_value('')
        expect(page.locator('#security-digest')).to_have_value('')
        expect(page.locator('#security-report')).to_be_hidden()
        expect(page.locator('#security-protect')).to_be_disabled()
        # Real navigation back exercises either actual BFCache or history reload.
        page.locator('#security-file').set_input_files(str(source));wait_status(page)
        page.locator('#security-password').fill('private password before leaving')
        page.locator('#security-expected').fill('private hash before leaving')
        page.goto(base+'/pdf.html');page.go_back()
        expect(page.locator('#security-password')).to_have_value('')
        expect(page.locator('#security-expected')).to_have_value('')
        expect(page.locator('#security-digest')).to_have_value('')
        expect(page.locator('#security-file')).to_have_value('')
        expect(page.locator('#security-report')).to_be_hidden()
        expect(page.locator('#security-protect')).to_be_disabled()
        print('PASS: invalid multi-file drop clears stale outputs; simulated persisted restore and real history navigation clear private inputs',flush=True)
        page.set_viewport_size({'width':390,'height':844})
        assert page.locator('main').evaluate('(e)=>e.scrollWidth<=e.clientWidth+2')
        print('PASS: mobile viewport main workspace fits',flush=True)
        browser.close()
finally:
    server.terminate()
    try:server.wait(5)
    except subprocess.TimeoutExpired:server.kill();server.wait()
