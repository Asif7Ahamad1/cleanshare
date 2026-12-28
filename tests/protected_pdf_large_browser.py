from pathlib import Path
from playwright.sync_api import sync_playwright,expect
from PIL import Image,ImageDraw,ImageFont
import fitz,os,subprocess,tempfile,time,urllib.request
root=Path(__file__).resolve().parents[1];base='http://127.0.0.1:8795';server=subprocess.Popen(['python',str(root/'serve.py'),'--port','8795'],cwd=root,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
try:
 for _ in range(100):
  try:urllib.request.urlopen(base+'/protect-photo.html',timeout=1).close();break
  except Exception:time.sleep(.1)
 else:raise RuntimeError('Server failed')
 with tempfile.TemporaryDirectory() as t,sync_playwright() as p:
  tmp=Path(t);sample=tmp/'synthetic-photo-example.png';im=Image.new('RGB',(1600,1000));d=ImageDraw.Draw(im)
  for y in range(1000):d.line([(0,y),(1600,y)],fill=(17+int(y*.039),85+int(y*.061),82+int(y*.034)))
  d.rounded_rectangle((100,120,1500,880),radius=50,fill=(247,250,247))
  fnt=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',96);body=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',40)
  d.text((170,230),'CleanShare',font=fnt,fill=(8,119,107));d.text((175,390),'Password-protected photo example',font=body,fill=(23,51,48));d.text((175,495),'You unlocked this PDF correctly.',font=body,fill=(23,51,48));d.text((175,720),'Synthetic demonstration • no personal data',font=body,fill=(89,110,104));im.save(sample)
  b=p.chromium.launch(executable_path=os.environ['CHROMIUM_PATH'],headless=True);ctx=b.new_context(accept_downloads=True,service_workers='block',viewport={'width':1440,'height':990})
  page=ctx.new_page();req=[];ctx.on('request',lambda r:req.append(r.url));page.goto(base+'/protect-photo.html');expect(page.locator('#status')).to_contain_text('Ready.',timeout=60000);start=len(req);ctx.set_offline(True)
  pw='CleanShare-demo-2026!'
  for name,source in [('sample',sample),('12MP',root/'tests/fixtures/large.png')]:
   page.locator('#file').set_input_files(str(source));expect(page.locator('#status')).to_contain_text('Photo ready',timeout=45000);page.locator('#review').check();page.locator('#password').fill(pw);page.locator('#confirm').fill(pw);page.locator('#protect').click();expect(page.locator('#status')).to_contain_text('Protected PDF verified',timeout=150000)
   with page.expect_download() as d:page.locator('#download').click()
   out=tmp/(name+'.pdf');d.value.save_as(out)
   with fitz.open(out) as doc:assert doc.needs_pass and doc.authenticate('')==0 and doc.authenticate(pw)>0 and len(doc)==1
   if name=='sample' and os.environ.get('CS_SAMPLE_PATH'):Path(os.environ['CS_SAMPLE_PATH']).write_bytes(out.read_bytes())
   print('PASS',name,'actual output',out.stat().st_size,'bytes',page.locator('#selected-details').inner_text(),flush=True)
   if name=='sample' and os.environ.get('CS_SCREENSHOT_PATH'):page.screenshot(path=os.environ['CS_SCREENSHOT_PATH'])
  assert not [u for u in req[start:] if u.startswith(('http:','https:'))],req[start:];b.close()
finally:server.terminate();server.wait(timeout=5)
