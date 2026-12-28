"""Real Chromium: explicit paste event, actual format candidates, manual/suggested rectification."""
from pathlib import Path
import base64, io, os, subprocess, tempfile, time, urllib.request, re
from PIL import Image,ImageDraw
from playwright.sync_api import sync_playwright,expect
root=Path(__file__).resolve().parents[1];base='http://127.0.0.1:8804'
server=subprocess.Popen(['python',str(root/'serve.py'),'--port','8804'],cwd=root,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
try:
    for _ in range(80):
        try:urllib.request.urlopen(base+'/tools.html',timeout=1).close();break
        except Exception:time.sleep(.1)
    else:raise RuntimeError('Server not ready')
    with tempfile.TemporaryDirectory() as tmp,sync_playwright() as p:
        tmp=Path(tmp);doc=Image.new('RGB',(400,400),(22,22,22));draw=ImageDraw.Draw(doc)
        draw.polygon([(80,40),(320,80),(350,350),(40,320)],fill='white')
        draw.rectangle((125,140,275,160),fill=(40,120,190))
        src=tmp/'example.png';doc.save(src)
        b64=base64.b64encode(src.read_bytes()).decode()
        browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),headless=True)
        ctx=browser.new_context(accept_downloads=True,service_workers='block',viewport={'width':1280,'height':900});page=ctx.new_page();errors=[];requests=[]
        ctx.on('request',lambda r:requests.append((r.method,r.url)));page.on('pageerror',lambda e:errors.append(str(e)))
        page.goto(base+'/tools.html');expect(page.locator('#status')).to_contain_text('Ready',timeout=30000)
        start=len(requests);ctx.set_offline(True)
        page.locator('#paste-target').focus()
        # Dispatch a synthetic explicit user paste event. No background clipboard reads or privileges.
        page.evaluate("""b64=>{const bytes=Uint8Array.from(atob(b64),x=>x.charCodeAt(0)),dt=new DataTransfer();dt.items.add(new File([bytes],'private-original.png',{type:'image/png'}));document.querySelector('#paste-target').dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:dt}));}""",b64)
        expect(page.locator('#status')).to_contain_text('Review all',timeout=30000)
        expect(page.locator('#items')).to_contain_text('clipboard-image-1.png');expect(page.locator('#items')).not_to_contain_text('private-original')
        print('PASS explicit image paste event; checked PNG through existing validated source path',flush=True)
        page.get_by_role('button',name='50 KB',exact=True).click()
        page.get_by_text('Application photo / signature checker',exact=True).click();page.locator('#form-check').check();page.locator('#form-format').select_option('jpeg')
        page.locator('#review').check();page.locator('#recommend-format').click()
        expect(page.locator('#format-results')).to_contain_text('Recommended: JPEG',timeout=90000)
        text=page.locator('#format-results').inner_text();sizes={k:int(v) for k,v in re.findall(r'(JPEG|PNG|WEBP): (\d+) bytes',text)}
        assert set(sizes)=={'JPEG','PNG','WEBP'} and all(0<v<=50000 for v in sizes.values()),text
        page.get_by_role('button',name='Use JPEG',exact=True).click();expect(page.locator('#image-format')).to_have_value('jpeg')
        page.locator('#run').click();expect(page.locator('#result-status')).to_contain_text('Target met',timeout=90000)
        with page.expect_download() as d:page.locator('#download').click()
        raw=Path(d.value.path()).read_bytes();assert len(raw)==sizes['JPEG'];assert Image.open(io.BytesIO(raw)).format=='JPEG'
        # New input or settings invalidate recommendations and previous output.
        page.locator('#target').fill('100');expect(page.locator('#download')).to_be_disabled();expect(page.locator('#format-results')).to_be_hidden()
        print('PASS measured same-target JPEG/PNG/WebP candidates; form constraint respected; actual selected output byte count matches',sizes,flush=True)
        page.locator('#form-check').uncheck();page.locator('#image-format').select_option('png');page.locator('#use-target').uncheck()
        page.get_by_text('Resize, crop and scan correction',exact=True).click();page.locator('#perspective-check').check()
        expect(page.locator('#corner-preview')).to_be_visible(timeout=30000)
        expect(page.locator('#corner-suggest')).to_be_enabled();page.locator('#corner-suggest').click()
        # Suggested bounds come from a real contrasting document on grey background.
        assert 10<float(page.locator('#corner-x0').input_value())<35
        assert 5<float(page.locator('#corner-y0').input_value())<25
        for i,(x,y) in enumerate([(80,40),(320,80),(350,350),(40,320)]):
            page.locator('#corner-x'+str(i)).fill(str(round(x/399*100,1)));page.locator('#corner-y'+str(i)).fill(str(round(y/399*100,1)))
        page.locator('#review').check();page.locator('#run').click();expect(page.locator('#result-status')).to_contain_text('Verified PNG',timeout=90000)
        with page.expect_download() as d:page.locator('#download').click()
        out=Image.open(d.value.path()).convert('RGB');assert 310<=out.width<=316 and 280<=out.height<=288,out.size
        # The white page interior reaches all near-corner samples, and a blue mark remains visible.
        for x,y in [(10,10),(out.width-11,10),(10,out.height-11),(out.width-11,out.height-11)]:
            assert min(out.getpixel((x,y)))>210,(x,y,out.getpixel((x,y)))
        assert any(bl>170 and bl>r+50 for r,g,bl in out.getdata()),'document marker lost'
        expect(page.locator('#output-note')).to_contain_text('Perspective correction applied')
        # Attempt crossing quad; no previous download should remain.
        page.locator('#corner-x1').fill('0');page.locator('#corner-y1').fill('100');page.locator('#review').check();page.locator('#run').click()
        expect(page.locator('#status')).to_contain_text('non-crossing convex');expect(page.locator('#download')).to_be_disabled()
        assert not [u for _,u in requests[start:] if u.startswith(('http:','https:'))],requests[start:]
        assert not errors,errors
        print('PASS manual perspective correction (pixel verified), edge suggestion, crossing quad rejection, no HTTP after readiness',flush=True)
        browser.close()
finally:server.terminate();server.wait(timeout=5)
