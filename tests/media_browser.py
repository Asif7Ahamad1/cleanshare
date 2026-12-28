"""Offline selected-file media reconstruction with independent PCM and ffprobe validation.
Optional video checks require ffmpeg/ffprobe; no network or audio capture.
"""
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
import json, os, shutil, struct, subprocess, tempfile, time, urllib.request, wave
root=Path(__file__).resolve().parents[1]
server=subprocess.Popen(['python',str(root/'serve.py'),'--port','8806'],cwd=root,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
base='http://127.0.0.1:8806'
chrome=os.environ.get('CHROMIUM_PATH','/workspace/scratch/373f6f0564a5/.test-browser-cache/chrome-headless-shell-linux64/chrome-headless-shell')
canary=b'PRIVATE_TEST_MEDIA_CANARY'
try:
 for _ in range(100):
  try:urllib.request.urlopen(base+'/',timeout=1).close();break
  except Exception:time.sleep(.1)
 else:raise RuntimeError('server failed')
 with tempfile.TemporaryDirectory() as td,sync_playwright() as p:
  tmp=Path(td);wav=tmp/'source.wav'
  with wave.open(str(wav),'wb') as f:
   f.setparams((1,2,8000,8000,'NONE','not compressed'))
   f.writeframes(struct.pack('<h',12000)*8000)
  metadata=b'INFOINAM'+struct.pack('<I',len(canary)+1)+canary+b'\0'
  metadata+=b'\0'*(len(metadata)%2)
  raw=bytearray(wav.read_bytes());raw.extend(b'LIST'+struct.pack('<I',len(metadata))+metadata);struct.pack_into('<I',raw,4,len(raw)-8);wav.write_bytes(raw)
  browser=p.chromium.launch(executable_path=chrome,headless=True,args=['--autoplay-policy=no-user-gesture-required'])
  ctx=browser.new_context(accept_downloads=True,service_workers='block',viewport={'width':1280,'height':900})
  page=ctx.new_page();requests=[];errors=[]
  ctx.on('request',lambda q:requests.append((q.method,q.url)));page.on('pageerror',lambda e:errors.append(str(e)))
  page.goto(base+'/media.html')
  expect(page.locator('#media-status')).to_contain_text('Ready',timeout=15000)
  start=len(requests);ctx.set_offline(True)
  page.locator('#media-files').set_input_files(str(wav))
  expect(page.locator('#media-status')).to_contain_text('Review',timeout=15000)
  expect(page.locator('#media-run')).to_be_disabled()
  page.locator('#audio-mute').select_option('range');page.locator('#mute-start').fill('0.25');page.locator('#mute-end').fill('0.75')
  page.locator('#media-review').check();page.locator('#media-run').click()
  expect(page.locator('#media-result-status')).to_contain_text('Verified WAV',timeout=30000)
  expect(page.locator('#media-download')).to_be_disabled()
  page.locator('#media-output-review').check()
  with page.expect_download() as d:page.locator('#media-download').click()
  cleaned=tmp/'cleaned.wav';d.value.save_as(cleaned)
  b=cleaned.read_bytes();assert canary not in b;assert b[12:16]==b'fmt ' and b[36:40]==b'data'
  with wave.open(str(cleaned),'rb') as f:
   assert f.getnchannels()==1 and f.getsampwidth()==2
   rate=f.getframerate();samples=struct.unpack('<'+'h'*f.getnframes(),f.readframes(f.getnframes()))
   assert abs(len(samples)/rate-1)<.01
   assert max(abs(x) for x in samples[int(rate*.30):int(rate*.70)])==0
   assert max(abs(x) for x in samples[int(rate*.08):int(rate*.18)])>4000
   assert max(abs(x) for x in samples[int(rate*.82):int(rate*.92)])>4000
  page.locator('#audio-mute').select_option('all');expect(page.locator('#media-download')).to_be_disabled();page.locator('#media-review').check();page.locator('#media-run').click();expect(page.locator('#media-result-status')).to_contain_text('Verified WAV',timeout=30000)
  page.locator('#media-output-review').check()
  with page.expect_download() as d:page.locator('#media-download').click()
  d.value.save_as(tmp/'all.wav')
  with wave.open(str(tmp/'all.wav'),'rb') as f:assert not any(f.readframes(f.getnframes()))
  print('PASS WAV canonical structure, exact duration, range/all mute, source metadata absent, explicit output review',flush=True)
  page.locator('#media-clear').click();expect(page.locator('#media-download')).to_be_disabled()
  # Optional real WebM source with a container tag and silent audio track. Output must have only the re-encoded video.
  if not shutil.which('ffmpeg') or not shutil.which('ffprobe'):raise RuntimeError('ffmpeg/ffprobe required for independent video verification')
  src=tmp/'source.webm'
  subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-f','lavfi','-i','color=c=red:s=160x120:r=15:d=2','-f','lavfi','-i','anullsrc=r=48000:cl=mono','-c:v','libvpx','-c:a','libopus','-t','2','-metadata','title='+canary.decode(),'-y',str(src)],check=True)
  assert canary in src.read_bytes()
  page.locator('#media-mode').select_option('video')
  page.locator('#media-files').set_input_files(str(src));expect(page.locator('#media-status')).to_contain_text('Review',timeout=15000)
  page.locator('#video-cover').check()
  for k,v in [('cover-x','25'),('cover-y','25'),('cover-width','50'),('cover-height','50')]:page.locator('#'+k).fill(v)
  page.locator('#media-review').check();page.locator('#media-run').click()
  expect(page.locator('#media-result-status')).to_contain_text('Rebuilding silent video',timeout=15000)
  assert not page.locator('#media-clear').is_enabled(), 'Clear must be disabled during a job; Cancel is the only interruption.'
  page.locator('#media-cancel').click();expect(page.locator('#media-result-status')).to_contain_text('Processing cancelled',timeout=15000)
  expect(page.locator('#media-download')).to_be_disabled();expect(page.locator('#media-clear')).to_be_enabled()
  page.locator('#media-run').click();expect(page.locator('#media-result-status')).to_contain_text('Verified WebM',timeout=45000)
  expect(page.locator('#media-download')).to_be_disabled();page.locator('#media-output-review').check()
  with page.expect_download() as d:page.locator('#media-download').click()
  out=tmp/'cleaned.webm';d.value.save_as(out)
  probe=json.loads(subprocess.run(['ffprobe','-v','error','-show_streams','-show_format','-of','json',str(out)],check=True,capture_output=True).stdout)
  assert len(probe['streams'])==1 and probe['streams'][0]['codec_type']=='video',probe
  assert probe['streams'][0]['width']==160 and probe['streams'][0]['height']==120
  assert canary not in out.read_bytes()
  packets=json.loads(subprocess.run(['ffprobe','-v','error','-select_streams','v','-show_packets','-show_entries','packet=pts_time','-of','json',str(out)],check=True,capture_output=True).stdout)['packets']
  times=[float(x['pts_time']) for x in packets if 'pts_time' in x];assert 1.5<max(times)-min(times)<2.5,times
  # Decode an actual frame; the cover must be baked into pixels, not a player overlay.
  frame=subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-ss','0.7','-i',str(out),'-frames:v','1','-f','rawvideo','-pix_fmt','rgb24','-'],check=True,capture_output=True).stdout
  assert len(frame)==160*120*3
  def px(x,y):return tuple(frame[(y*160+x)*3:(y*160+x)*3+3])
  assert max(px(80,60))<30,px(80,60)
  assert px(15,15)[0]>150 and px(15,15)[1]<70,px(15,15)
  print('PASS WebM video-only, dimensions, independent packet duration, actual baked opaque cover, source title absent',flush=True)
  assert not [q for q in requests[start:] if q[1].startswith(('http:','https:'))],requests[start:]
  assert not errors,errors
  page.locator('#media-clear').click();expect(page.locator('#media-download')).to_be_disabled()
  mobile=browser.new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True,service_workers='block')
  mp=mobile.new_page();mp.goto(base+'/media.html');expect(mp.locator('#media-status')).to_contain_text('Ready',timeout=15000)
  assert mp.evaluate('document.documentElement.scrollWidth <= innerWidth')
  browser.close();print('PASS offline processing without HTTP requests; clear session; mobile layout',flush=True)
finally:server.terminate();server.wait(timeout=5)
