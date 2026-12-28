"""PDF pair comparison using the actual route and independent image checks."""
from pathlib import Path
import os, io, json, subprocess, tempfile, time, urllib.request
import fitz
from PIL import Image
from playwright.sync_api import sync_playwright, expect
root=Path(__file__).resolve().parents[1];base='http://127.0.0.1:8786'
server=subprocess.Popen(['python',str(root/'serve.py'),'--port','8786'],cwd=root,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
try:
    for _ in range(100):
        try:urllib.request.urlopen(base+'/compare.html',timeout=1).close();break
        except Exception:time.sleep(.1)
    else:raise RuntimeError('Server not ready')
    with tempfile.TemporaryDirectory() as tmp,sync_playwright() as p:
        tmp=Path(tmp);a=tmp/'private-original.pdf';b=tmp/'private-revised.pdf'
        for dest,revised in [(a,False),(b,True)]:
            doc=fitz.open()
            pg=doc.new_page(width=200,height=300);pg.draw_rect(fitz.Rect(20,40,80,120),color=None,fill=(1,0,0) if revised else (0,0,1))
            pg=doc.new_page(width=300 if revised else 200,height=200);pg.draw_rect(fitz.Rect(4,4,30,30),color=None,fill=(0,1,0))
            if revised:doc.new_page(width=200,height=300)
            doc.save(dest);doc.close()
        browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),headless=True)
        ctx=browser.new_context(accept_downloads=True,service_workers='block',viewport={'width':1200,'height':850});page=ctx.new_page();requests=[];errors=[]
        ctx.on('request',lambda req:requests.append((req.method,req.url)));page.on('pageerror',lambda err:errors.append(str(err)))
        page.goto(base+'/compare.html');page.locator('#prepare').click();expect(page.locator('#status')).to_contain_text('Ready',timeout=60000)
        start=len(requests);ctx.set_offline(True)
        page.locator('#original').set_input_files(str(a));page.locator('#revised').set_input_files(str(b));page.locator('#threshold').fill('0');page.locator('#compare').click()
        expect(page.locator('#status')).to_contain_text('completed locally',timeout=120000);expect(page.locator('#summary')).to_contain_text('2 original pages');expect(page.locator('#summary')).to_contain_text('3 revised pages');expect(page.locator('#page-status')).to_contain_text('rendered pixels differ')
        with page.expect_download() as d:page.locator('#save-diff').click()
        png=Image.open(d.value.path()).convert('RGB');assert png.getpixel((60,100))==(255,40,110);grey=png.getpixel((200,200));assert grey[0]==grey[1]==grey[2]
        with page.expect_download() as d:page.locator('#save-report').click()
        raw=Path(d.value.path()).read_text();out=json.loads(raw);assert out['originalPageCount']==2 and out['revisedPageCount']==3 and out['pages'][0]['changed']>0 and out['pages'][1]['status']=='size mismatch' and out['pages'][2]['status']=='only revised';assert 'private-original' not in raw and 'private-revised' not in raw
        page.locator('#next').click();expect(page.locator('#page-status')).to_contain_text('sizes differ');expect(page.locator('#save-diff')).to_be_disabled()
        page.locator('#next').click();expect(page.locator('#page-status')).to_contain_text('only in the revised PDF');expect(page.locator('#save-diff')).to_be_disabled()
        assert not [u for _,u in requests[start:] if u.startswith(('http:','https:'))],requests[start:]
        # Reject invalid PDF without stale download, offline after a valid pair.
        bad=tmp/'wrong.pdf';bad.write_bytes(b'not-a-valid-pdf!')
        page.locator('#original').set_input_files(str(bad));expect(page.locator('#save-report')).to_be_disabled();page.locator('#compare').click();expect(page.locator('#status')).to_contain_text('blocked',timeout=30000);expect(page.locator('#save-report')).to_be_disabled()
        assert not errors,errors
        print('PASS offline PDF comparison, actual changed pixels, mismatched size, extra page, report, invalid input clears result',flush=True)
        browser.close()
finally:server.terminate();server.wait(timeout=5)
