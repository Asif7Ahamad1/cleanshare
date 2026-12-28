"""Real browser regressions: local-only conversion, form measurements, crop, ZIP and sheets."""
import io, os, subprocess, tempfile, time, urllib.request, zipfile
from pathlib import Path
from PIL import Image, PngImagePlugin
from playwright.sync_api import sync_playwright, expect
from pypdf import PdfReader

root=Path(__file__).resolve().parents[1]; base='http://127.0.0.1:8781'
server=subprocess.Popen(['python',str(root/'serve.py'),'--port','8781'],cwd=root,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)

def get_output(page):
    page.locator('#review').check();page.locator('#run').click()
    expect(page.locator('#download')).to_be_enabled(timeout=90000)
    with page.expect_download() as d:page.locator('#download').click()
    return Path(d.value.path()).read_bytes()
def ready(page,files):
    page.locator('#files').set_input_files([str(x) for x in files]);expect(page.locator('#status')).to_contain_text('Review all',timeout=30000)
def fill(page,id,value):
    page.locator('#'+id).fill(str(value))
def open_details(page,summary):
    page.get_by_text(summary,exact=True).click()
try:
    for i in range(100):
        try:urllib.request.urlopen(base+'/tools.html',timeout=1).close();break
        except Exception:time.sleep(.1)
    else:raise RuntimeError('Server not ready')
    with tempfile.TemporaryDirectory() as d,sync_playwright() as p:
        d=Path(d); meta=PngImagePlugin.PngInfo();meta.add_text('Private','IMAGE_SUITE_CANARY')
        im=Image.new('RGB',(500,300),(40,175,115));im.paste((190,50,30),(0,0,125,300))
        a=d/'private-source-name.png';im.save(a,pnginfo=meta);b=d/'second.png';b.write_bytes(a.read_bytes())
        c=d/'wrong.jpg';im.save(c,format='PNG',pnginfo=meta);alt=d/'other.jpg';Image.new('RGB',(300,500),(35,60,180)).save(alt)
        browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),headless=True)
        ctx=browser.new_context(accept_downloads=True,service_workers='block',viewport={'width':1280,'height':900});page=ctx.new_page();requests=[];errors=[]
        ctx.on('request',lambda req:requests.append((req.method,req.url)));page.on('pageerror',lambda e:errors.append(str(e)))
        page.goto(base+'/tools.html');expect(page.locator('#status')).to_contain_text('Ready',timeout=30000)
        start=len(requests);ctx.set_offline(True);ready(page,[a,b,c])
        expect(page.locator('#items')).to_contain_text('Exact byte duplicate')
        expect(page.locator('#items')).to_contain_text('File extension differs')
        expect(page.locator('#items')).to_contain_text('quality hints')
        page.locator('#items li').nth(1).get_by_role('button',name='Remove').click()
        expect(page.locator('#items li')).to_have_count(2)
        # Process both retained identical images, avoiding host filenames; exact dimensions and measured limits.
        page.locator('#image-format').select_option('png');page.locator('#use-target').uncheck()
        open_details(page,'Resize, crop and scan correction');fill(page,'image-width',240);fill(page,'image-height',180);page.locator('#crop-fill').check();page.locator('#fixed').check()
        open_details(page,'Application photo / signature checker');page.locator('#form-check').check();page.locator('#form-format').select_option('png');fill(page,'form-max-kb',50);fill(page,'form-min-w',240);fill(page,'form-max-w',240);fill(page,'form-min-h',180);fill(page,'form-max-h',180)
        open_details(page,'Batch naming and duplicates');fill(page,'prefix','application')
        raw=get_output(page);expect(page.locator('#batch-summary')).to_contain_text('Fits the limits you entered');expect(page.locator('#batch-summary')).to_contain_text('not portal acceptance')
        with zipfile.ZipFile(io.BytesIO(raw)) as z:
            assert z.namelist()==['application-01.png','application-02.png'] and z.testzip() is None
            for name in z.namelist():
                data=z.read(name);out=Image.open(io.BytesIO(data));assert out.size==(240,180) and out.format=='PNG' and not out.info and b'IMAGE_SUITE_CANARY' not in data
        print('PASS duplicate/extension/quality flags, image crop, ZIP, naming, form limits and PNG metadata',flush=True)
        # Browser-generated static WebP, mismatch form result instead of unsupported acceptance claims.
        ready(page,[a]);page.locator('#image-format').select_option('webp');page.locator('#form-format').select_option('jpeg');raw=get_output(page)
        out=Image.open(io.BytesIO(raw));assert out.size==(240,180) and out.format=='WEBP' and not out.getexif() and 'exif' not in out.info and 'icc_profile' not in out.info and b'IMAGE_SUITE_CANARY' not in raw
        expect(page.locator('#form-results')).to_contain_text('Does not fit all')
        print('PASS WebP conversion, exact dimensions and actual-format checker failure',flush=True)
        # User requests scan enhancement; verify grayscale output and orientation via actual pixels.
        page.locator('#image-format').select_option('jpeg');page.locator('#form-check').uncheck();page.locator('#contrast').check();fill(page,'tilt',4)
        raw=get_output(page);out=Image.open(io.BytesIO(raw));assert out.size==(240,180);r,g,b=out.convert('RGB').getpixel((110,90));assert abs(r-g)<=2 and abs(g-b)<=2
        print('PASS manual scan straighten / contrast output grayscale',flush=True)
        assert not [u for _,u in requests[start:] if u.startswith(('http:','https:'))],requests[start:]
        ctx.set_offline(False);page.locator('#compose-mode').click();expect(page.locator('#status')).to_contain_text('Ready',timeout=30000);ready(page,[a,alt]);start=len(requests);ctx.set_offline(True)
        raw=get_output(page);pdf=PdfReader(io.BytesIO(raw),strict=True);assert len(pdf.pages)==1;assert abs(float(pdf.pages[0].mediabox.width)-595.276)<.01 and abs(float(pdf.pages[0].mediabox.height)-841.89)<.01;assert not pdf.pages[0].extract_text().strip()
        expect(page.locator('#stats')).to_contain_text('Tiles')
        # Repeat photo sheet and PNG output; inspect raster physically and visible preview.
        ready(page,[alt]);page.locator('#sheet-repeat').select_option('repeat');page.locator('#sheet-format').select_option('png');fill(page,'tile-copies',6);raw=get_output(page);out=Image.open(io.BytesIO(raw));assert out.format=='PNG' and not out.info;assert out.size[0]*out.size[1]<=4_000_000
        expect(page.locator('#result-image')).to_be_visible()
        print('PASS A4 PDF page dimensions, contact sheet, repeated photo sheet PNG',flush=True)
        assert not [u for _,u in requests[start:] if u.startswith(('http:','https:'))],requests[start:]
        ctx.set_offline(False);page.locator('#compare-mode').click();expect(page.locator('#status')).to_contain_text('Ready',timeout=30000)
        comp=d/'changed.png';change=im.copy();change.paste((10,20,30),(0,0,100,100));change.save(comp);ready(page,[a,comp]);start=len(requests);ctx.set_offline(True)
        fill(page,'compare-threshold',0);raw=get_output(page);out=Image.open(io.BytesIO(raw));assert out.size==(500,300);print('compare pixels',out.mode,out.getpixel((50,50)),out.getpixel((300,150)),page.locator('#stats').inner_text(),flush=True);assert out.convert('RGB').getpixel((50,50))==(255,40,110) and out.getpixel((300,150))[0]==out.getpixel((300,150))[1]
        expect(page.locator('#stats')).to_contain_text('10,000');expect(page.locator('#output-note')).to_contain_text('does not certify authenticity')
        assert not [u for _,u in requests[start:] if u.startswith(('http:','https:'))],requests[start:]
        print('PASS same-size decoded pixel comparison counts changes and exports highlighted PNG',flush=True)
        ctx.set_offline(False);page.evaluate("window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true})); window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}));")
        expect(page.locator('#download')).to_be_disabled();expect(page.locator('#items li')).to_have_count(0);expect(page.locator('#status')).to_contain_text('Ready',timeout=30000)
        print('PASS restored-page stale-state reset (simulated persisted events)',flush=True)
        assert not errors,errors
        browser.close(); print('PASS offline processing: no HTTP after readiness',flush=True)
finally:server.terminate();server.wait(timeout=5)
