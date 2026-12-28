from playwright.sync_api import sync_playwright,expect
from pathlib import Path
import subprocess,os,time,urllib.request,json,re,tempfile
root=Path(__file__).resolve().parents[1];data=Path(os.environ.get('CS_EVAL_DIR','/tmp/cs-detector/eval'));synthetic=Path(os.environ.get('CS_AI_DIR',str(root.parent/'lastlight/assets')))
server=subprocess.Popen(['python',str(root/'serve.py'),'--port','8769'],cwd=root,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
try:
 for _ in range(80):
  try:urllib.request.urlopen('http://127.0.0.1:8769/',timeout=1).close();break
  except Exception:time.sleep(.1)
 else:raise RuntimeError('server failed')
 with sync_playwright() as p:
  b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/tmp/chromium'),headless=True);ctx=b.new_context(viewport={'width':1280,'height':900},service_workers='block');page=ctx.new_page();requests=[];errors=[];ctx.on('request',lambda r:requests.append((r.method,r.url)));page.on('pageerror',lambda e:errors.append(str(e)));page.on('console',lambda e: print('console',e.type,e.text[:220],flush=True) if e.type=='error' else None)
  page.goto('http://127.0.0.1:8769/');expect(page.locator('#prepare-model')).to_be_enabled(timeout=20000);page.locator('#prepare-model').click();expect(page.locator('#model-setup-status')).to_contain_text('AI pixel model ready',timeout=250000)
  start=len(requests);ctx.set_offline(True);print('Model prepared; offline checks start',flush=True)
  files=[('AI',f) for f in sorted(synthetic.glob('shot[1-5].png'))]+[('AI',synthetic/'shot6.jpg')]+[('camera',f) for f in sorted(data.glob('*')) if f.suffix.lower() in ('.png','.jpg','.jpeg')]
  if os.environ.get('CS_MODEL_SMOKE_ONLY')=='1':files=[('AI',synthetic/'shot5.png'),('camera',data/'camera.png')]
  results=[]
  for label,f in files:
   if not f.is_file():continue
   page.locator('#file').set_input_files(str(f));expect(page.locator('#status')).to_contain_text('Ready',timeout=20000);expect(page.locator('#run-model')).to_be_enabled();t=time.monotonic();page.locator('#run-model').click();expect(page.locator('#model-result')).to_contain_text('model score',timeout=125000);s=page.locator('#model-result').inner_text();score=float(re.search(r'model score ([0-9.]+)%',s).group(1));r={'label':label,'file':f.name,'score':score,'result':s.split(' · ')[0],'seconds':round(time.monotonic()-t,2)};results.append(r);print(r,flush=True)
  assert len(results)>=2 and not errors,errors;assert not [r for r in requests[start:] if r[1].startswith(('http:','https:'))],requests[start:];
  Path(os.environ.get('CS_MODEL_RESULT','/tmp/cs-detector/smaug-browser-smoke.json')).write_text(json.dumps(results,indent=2));b.close();print('PASS: pinned pixel model actual offline browser inference; no HTTP after preparation; score is not proof',flush=True)
finally:server.terminate();server.wait(timeout=5)
