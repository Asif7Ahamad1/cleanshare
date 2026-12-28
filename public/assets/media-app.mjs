import {MAX_AUDIO_SECONDS,MAX_VIDEO_OUTPUT_BYTES,validateMediaInput,validateMute,encodeCleanWav,verifyCleanWav,fitVideo,validateCover,inspectCleanWebm} from './media-core.mjs';
const $=id=>document.getElementById(id);
const mode=$('media-mode'),input=$('media-files'),status=$('media-status'),resultStatus=$('media-result-status'),run=$('media-run'),review=$('media-review'),outReview=$('media-output-review'),download=$('media-download');
const audio=$('media-audio-in'),video=$('media-video-in'),audioOut=$('media-audio-out'),videoOut=$('media-video-out'),canvas=$('media-cover-preview');
const settingIds=['audio-mute','mute-start','mute-end','video-cover','cover-x','cover-y','cover-width','cover-height'];
let source=null,sourceURL=null,outURL=null,done=null,operation=null,selection=0,busy=false;
const message=(s,text,error=false)=>{s.textContent=text;s.classList.toggle('error',error);};
const sec=n=>Number.isFinite(n)?n.toFixed(2)+' s':'Unavailable';
const num=id=>$(id).value.trim()===''?NaN:$(id).valueAsNumber;
function list(id,entries){
 const el=$(id);el.replaceChildren();
 for(const [k,v] of entries){
  const div=document.createElement('div'),dt=document.createElement('dt'),dd=document.createElement('dd');
  dt.textContent=k;dd.textContent=v;div.append(dt,dd);el.append(div);
 }el.hidden=false;
}
function detach(el){el.pause();el.removeAttribute('src');el.load();el.hidden=true;}
function clearOutput(){
 done=null;outReview.checked=false;download.disabled=true;detach(audioOut);detach(videoOut);
 if(outURL){URL.revokeObjectURL(outURL);outURL=null;}
 $('media-result').hidden=true;
}
function cancel(){operation?.abort();operation=null;}
function clearSource(){
 ++selection;cancel();source=null;clearOutput();detach(audio);detach(video);
 if(sourceURL){URL.revokeObjectURL(sourceURL);sourceURL=null;}
 canvas.hidden=true;$('media-source').hidden=true;$('media-empty').hidden=false;$('media-source-details').hidden=true;
 review.checked=false;review.disabled=true;input.value='';
}
function sync(){
 input.disabled=busy;mode.disabled=busy;$('media-clear').disabled=busy;run.disabled=busy||!source||!review.checked;review.disabled=busy||!source;
 download.disabled=busy||!done||!outReview.checked;outReview.disabled=busy||!done;$('media-cancel').hidden=!busy;
 for(const id of settingIds)$(id).disabled=busy;
 $('mute-range').hidden=$('audio-mute').value!=='range';
 $('cover-fields').hidden=!$('video-cover').checked;
}
function modeUI(){
 const isAudio=mode.value==='audio';$('audio-settings').hidden=!isAudio;$('video-settings').hidden=isAudio;
 input.accept=isAudio?'.wav,.mp3,.ogg,.m4a,.flac,.aac,audio/*':'.webm,.mp4,.m4v,video/webm,video/mp4';
 $('media-limits').textContent=isAudio?'WAV, MP3, OGG, M4A, FLAC, AAC • up to 25 MiB':'WebM, MP4, M4V • up to 25 MiB';
}
function ready(){
 clearSource();busy=false;modeUI();message(status,'Ready. Choose a supported local media file.');message(resultStatus,'Choose and review a media file first.');sync();
}
function abortError(){return new DOMException('Processing cancelled.','AbortError');}
function check(signal){if(signal?.aborted)throw abortError();}
function mediaEvent(el,type,{signal,timeout=12000,ready=()=>false}={}){
 check(signal);if(ready())return Promise.resolve();
 return new Promise((resolve,reject)=>{
  let timer;
  function cleanup(){clearTimeout(timer);el.removeEventListener(type,ok);el.removeEventListener('error',fail);signal?.removeEventListener('abort',stop);}
  function ok(){cleanup();resolve();}
  function fail(){cleanup();reject(new Error('Browser could not decode this media. Try a supported format or codec.'));}
  function stop(){cleanup();reject(abortError());}
  el.addEventListener(type,ok,{once:true});el.addEventListener('error',fail,{once:true});signal?.addEventListener('abort',stop,{once:true});
  timer=setTimeout(()=>{cleanup();reject(new Error('Media took too long to load. Try a shorter supported file.'));},timeout);
  if(el.error)fail();else if(ready())ok();else if(signal?.aborted)stop();
 });
}
function coverChoice(){return {enabled:$('video-cover').checked,x:num('cover-x'),y:num('cover-y'),width:num('cover-width'),height:num('cover-height')};}
function paintFrame(ctx,el,w,h,cover){
 ctx.drawImage(el,0,0,w,h);
 if(cover){ctx.fillStyle='#000';ctx.fillRect(cover.x,cover.y,cover.width,cover.height);}
}
function previewCover(){
 if(busy||mode.value!=='video'||!source||!$('video-cover').checked||video.readyState<2){canvas.hidden=true;return;}
 try{
  const {width:w,height:h}=source.geometry,cover=validateCover(coverChoice(),w,h);
  canvas.width=w;canvas.height=h;paintFrame(canvas.getContext('2d',{alpha:false}),video,w,h,cover);canvas.hidden=false;
 }catch{canvas.hidden=true;}
}
async function selectFile(){
 const file=input.files?.[0];clearSource();busy=false;sync();
 if(!file){ready();return;}
 const token=selection;let el;
 try{
  const kind=mode.value,mime=validateMediaInput(file,kind);
  message(status,'Inspecting media locally…');
  el=kind==='audio'?audio:video;el.preload='metadata';el.muted=kind==='video';
  sourceURL=URL.createObjectURL(new Blob([file],{type:mime}));el.src=sourceURL;el.hidden=false;el.load();
  await mediaEvent(el,'loadedmetadata',{ready:()=>el.readyState>=1});
  if(token!==selection)return;
  const duration=el.duration;let geometry=null;
  if(kind==='audio'){
   if(!Number.isFinite(duration)||duration<=0||duration>MAX_AUDIO_SECONDS)throw new Error('Audio duration must be positive and no longer than 120 seconds.');
   $('mute-end').value=String(duration);
  }else geometry=fitVideo(el.videoWidth,el.videoHeight,duration);
  source={file,kind,duration,geometry};
  $('media-empty').hidden=true;$('media-source').hidden=false;review.checked=false;
  list('media-source-details',[['Source size',(file.size/1024/1024).toFixed(2)+' MiB'],['Duration',sec(duration)],...(geometry?[['Source dimensions',el.videoWidth+' × '+el.videoHeight],['Output dimensions',geometry.width+' × '+geometry.height]]:[])]);
  message(status,'Review the original and select the content changes you want.');message(resultStatus,'Review and rebuild the media first.');
 }catch(error){
  if(token!==selection)return;
  clearSource();message(status,error.message,true);message(resultStatus,'No output. Choose a supported file.',true);
 }finally{if(token===selection)sync();else if(!busy)sync();}
}
function sourceChanged(){
 if(busy)return;
 clearOutput();review.checked=false;message(resultStatus,'Review the changed settings and rebuild first.');sync();previewCover();
}
async function rebuildAudio(current,signal){
 const AudioContext=window.AudioContext||window.webkitAudioContext;if(!AudioContext)throw new Error('Audio decoding is unavailable in this browser.');
 const choice={mode:$('audio-mute').value,from:num('mute-start'),to:num('mute-end')};
 validateMute(choice,current.duration);
 const context=new AudioContext({sampleRate:48000});
 try{
  const bytes=await current.file.arrayBuffer();check(signal);
  const decoded=await context.decodeAudioData(bytes);check(signal);
  const wav=encodeCleanWav(decoded,choice),info=verifyCleanWav(wav);
  return {blob:new Blob([wav],{type:'audio/wav'}),info,kind:'audio',note:'Canonical WAV verified: PCM fmt/data only, exact sample count and no extra metadata chunks. Original container was not copied. Audible identifiers remain outside deliberately muted samples.'};
 }finally{try{await context.close();}catch{}}
}
function recorderType(){
 if(typeof MediaRecorder!=='function'||typeof HTMLCanvasElement.prototype.captureStream!=='function')throw new Error('This browser does not support local video reconstruction.');
 const type=['video/webm;codecs=vp8','video/webm;codecs=vp9'].find(t=>MediaRecorder.isTypeSupported(t));
 if(!type)throw new Error('No supported VP8/VP9 WebM encoder in this browser.');
 return type;
}
async function rebuildVideo(current,signal){
 const type=recorderType();const {width:w,height:h}=current.geometry;
 const cover=validateCover(coverChoice(),w,h);
 video.pause();video.controls=false;video.muted=true;video.playbackRate=1;video.preload='auto';
 // Use only decoded canvas pixels. Audio, captions tracks and original container bytes never enter this stream.
 const c=document.createElement('canvas');c.width=w;c.height=h;
 const context=c.getContext('2d',{alpha:false});if(!context)throw new Error('Video canvas unavailable.');
 let stream,recorder,cancelFrame=()=>{},onVisibility=()=>{},onAbort=()=>{},deadline,ended,failed=null,chunks=[],total=0;
 const stopReason=e=>{failed=failed||e;if(recorder?.state!=='inactive'){try{recorder.stop();}catch{}}video.pause();};
 try{
  if(document.hidden)throw new Error('Keep the media tab visible during export.');
  if(video.readyState<2)await mediaEvent(video,'loadeddata',{signal,ready:()=>video.readyState>=2});
  if(video.currentTime>0){video.currentTime=0;await mediaEvent(video,'seeked',{signal,ready:()=>!video.seeking&&video.currentTime<.05});}
  check(signal);paintFrame(context,video,w,h,cover);
  stream=c.captureStream(15);if(stream.getAudioTracks().length||stream.getVideoTracks().length!==1)throw new Error('Unexpected canvas capture tracks.');
  recorder=new MediaRecorder(stream,{mimeType:type,videoBitsPerSecond:1500000});
  const stopped=new Promise(resolve=>recorder.addEventListener('stop',resolve,{once:true}));
  recorder.addEventListener('dataavailable',e=>{if(!e.data.size)return;total+=e.data.size;if(total>MAX_VIDEO_OUTPUT_BYTES)stopReason(new Error('Rebuilt video exceeds the 40 MiB export limit.'));else chunks.push(e.data);});
  recorder.addEventListener('error',()=>stopReason(new Error('Browser video recording failed.')));
  onAbort=()=>stopReason(abortError());signal.addEventListener('abort',onAbort,{once:true});
  onVisibility=()=>{if(document.hidden)stopReason(new Error('Export interrupted: keep the tab visible.'));};
  document.addEventListener('visibilitychange',onVisibility);
  ended=()=>{try{paintFrame(context,video,w,h,cover);}catch{}if(recorder.state!=='inactive')recorder.stop();};
  video.addEventListener('ended',ended,{once:true});
  const frame=()=>{
   if(!recorder||recorder.state==='inactive')return;
   try{paintFrame(context,video,w,h,cover);}catch{stopReason(new Error('Could not render decoded video frame.'));return;}
   message(resultStatus,'Rebuilding silent video… '+Math.min(current.duration,video.currentTime).toFixed(1)+' / '+current.duration.toFixed(1)+' s');
   if(typeof video.requestVideoFrameCallback==='function'){const id=video.requestVideoFrameCallback(frame);cancelFrame=()=>video.cancelVideoFrameCallback(id);}
   else{const id=requestAnimationFrame(frame);cancelFrame=()=>cancelAnimationFrame(id);}
  };
  recorder.start(250);frame();
  deadline=setTimeout(()=>stopReason(new Error('Video processing timed out. Try a shorter clip.')),(current.duration*2+6)*1000);
  try{await video.play();}catch{stopReason(new Error('Browser rejected video playback. Keep this tab visible and try again.'));}
  await stopped;check(signal);if(failed)throw failed;
  const blob=new Blob(chunks,{type:'video/webm'});if(!blob.size)throw new Error('No video frames were encoded.');
  const bytes=new Uint8Array(await blob.arrayBuffer());check(signal);const info=inspectCleanWebm(bytes,w,h,current.duration);
  return {blob,info,kind:'video',note:'Fresh WebM validated: one video-only track, consistent frame timestamps and dimensions; no tags, attachments or chapters. Encoder-generated container details remain. All sound omitted. Review every frame for remaining visible identifiers.'};
 }finally{
  clearTimeout(deadline);cancelFrame();document.removeEventListener('visibilitychange',onVisibility);signal.removeEventListener('abort',onAbort);
  if(ended)video.removeEventListener('ended',ended);
  if(recorder&&recorder.state!=='inactive'){try{recorder.stop();}catch{}}
  for(const t of stream?.getTracks()??[])t.stop();
  video.pause();video.controls=true;video.preload='metadata';chunks=[];
 }
}
async function start(){
 if(busy||!source||!review.checked)return;
 clearOutput();const current=source;const controller=new AbortController();operation=controller;busy=true;sync();
 audio.pause();video.pause();message(resultStatus,'Rebuilding locally…');
 try{
  const r=current.kind==='audio'?await rebuildAudio(current,controller.signal):await rebuildVideo(current,controller.signal);
  check(controller.signal);if(operation!==controller)return;
  outURL=URL.createObjectURL(r.blob);const el=r.kind==='audio'?audioOut:videoOut;el.src=outURL;el.hidden=false;el.load();
  await mediaEvent(el,'loadedmetadata',{signal:controller.signal,ready:()=>el.readyState>=1});
  if(r.kind==='video'&&(el.videoWidth!==r.info.width||el.videoHeight!==r.info.height))throw new Error('Decoded output dimensions do not match the verified WebM.');
  if(r.kind==='audio'&&(!Number.isFinite(el.duration)||Math.abs(el.duration-r.info.duration)>.02))throw new Error('Decoded output audio duration does not match verified WAV.');
  check(controller.signal);if(operation!==controller)return;
  done=r;const rows=[['New format',r.kind==='audio'?'WAV / PCM 16-bit':'WebM / silent'],['Output size',(r.blob.size/1024/1024).toFixed(2)+' MiB'],['Duration',sec(r.info.duration)]];
  if(r.kind==='audio')rows.push(['Channels',String(r.info.channels)],['Sample rate',String(r.info.sampleRate)+' Hz']);
  else{rows.push(['Dimensions',r.info.width+' × '+r.info.height],['Audio tracks','0'],['Frames verified',String(r.info.frames)]);rows[2][0]='Observed frame span';}
  list('media-output-details',rows);$('media-output-note').textContent=r.note;$('media-result').hidden=false;message(resultStatus,r.kind==='audio'?'Verified WAV. Preview and approve your rebuilt audio.':'Verified WebM. Preview and approve your silent video.');
 }catch(error){
  if(operation!==controller)return;
  clearOutput();message(resultStatus,error.name==='AbortError'?'Processing cancelled. No output retained.':error.message,true);
 }finally{
  if(operation===controller){operation=null;busy=false;sync();previewCover();}
 }
}
input.addEventListener('change',selectFile);mode.addEventListener('change',ready);$('media-clear').addEventListener('click',ready);
$('media-cancel').addEventListener('click',()=>operation?.abort());review.addEventListener('change',sync);outReview.addEventListener('change',sync);run.addEventListener('click',start);
for(const id of settingIds)$(id).addEventListener('input',sourceChanged);
for(const event of ['loadeddata','seeked','pause','timeupdate'])video.addEventListener(event,previewCover);
download.addEventListener('click',()=>{
 if(!done||!outURL||!outReview.checked||busy)return;
 const link=document.createElement('a');link.href=outURL;link.download=done.kind==='audio'?'cleanshare-audio.wav':'cleanshare-video.webm';document.body.append(link);link.click();link.remove();
});
window.addEventListener('pagehide',clearSource);
ready();
