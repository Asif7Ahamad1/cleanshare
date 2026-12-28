import {installPasswordGenerator} from './password-generator.mjs';
import {validatePDFPassword} from './protected-pdf-core.mjs';
import {prepareVerifier,verifyProtectedPdf,disposeVerifier} from './protected-pdf-verifier.mjs';
import {prepareEngine,openPdf,renderPdfPage,closePdf,clearEngine,isReady} from './pdf-tools-engine.mjs';
import {packPage,PDF_MAX} from './pdf-core.mjs';
const $=id=>document.getElementById(id),mobile=matchMedia('(max-width:760px), (pointer:coarse)').matches;
let worker=null,ready=false,busy=false,seq=0,source=0,version=0,info=null,previewUrl=null,outputUrl=null,timer=null,pendingPassword='',pdfReview=null,pageIndex=0,reviewed=[];
const passwordGenerator=installPasswordGenerator({container:$('pdf-generator'),password:$('password'),repeat:$('confirm'),available:()=>!!info&&!busy});
function status(s,error=false){$('status').textContent=s;$('status').classList.toggle('error',error);}
function invalidate(){if(outputUrl)URL.revokeObjectURL(outputUrl);outputUrl=null;$('download').removeAttribute('href');$('output').hidden=true;}
function allReviewed(){return info&&reviewed.length===info.pages.length&&reviewed.every(Boolean)}
function controls(){const selected=ready&&!busy&&info; $('file').disabled=!ready||busy;$('password').disabled=!selected;$('confirm').disabled=!selected;$('review').disabled=!selected;$('protect').disabled=!selected||!allReviewed()||!$('password').value||!$('confirm').value;$('prev-page').disabled=!selected||pageIndex<=0;$('next-page').disabled=!selected||pageIndex>=info.pages.length-1;passwordGenerator.update();}
function resetData(){info=null;source=0;pendingPassword='';pdfReview=null;pageIndex=0;reviewed=[];clearTimeout(timer);invalidate();if(previewUrl)URL.revokeObjectURL(previewUrl);previewUrl=null;$('preview').removeAttribute('src');$('selected').hidden=true;$('selected-details').textContent='';$('metadata').textContent='';$('review-progress').textContent='';$('page-navigation').hidden=true;$('review').checked=false;$('password').type='password';$('confirm').type='password';passwordGenerator.hide();$('password').value='';$('confirm').value='';$('file').value='';controls();}
function abort(message){version++;worker?.terminate();worker=null;disposeVerifier();clearEngine();ready=false;busy=false;resetData();status(message,true);}
function showPage(){if(!info)return;if(previewUrl)URL.revokeObjectURL(previewUrl);const p=info.pages[pageIndex];previewUrl=URL.createObjectURL(p.preview);$('preview').src=previewUrl;$('preview').alt='Reconstructed preview, page '+(pageIndex+1);$('selected').hidden=false;$('page-navigation').hidden=info.pages.length===1;$('page-number').textContent='Page '+(pageIndex+1)+' of '+info.pages.length;$('review').checked=reviewed[pageIndex]===true;$('review-progress').textContent=reviewed.filter(Boolean).length+' / '+info.pages.length+' page(s) reviewed';$('selected-details').textContent=info.kind==='pdf'?info.pages.length+' page(s) → reconstructed image-only PDF · current raster '+p.width+' × '+p.height+' px':p.originalWidth+' × '+p.originalHeight+' px source → '+p.width+' × '+p.height+' px PDF raster';$('metadata').textContent=info.metadata.length?'Source indicators not copied: '+info.metadata.join(', '):'No listed source metadata; the output is rebuilt from visible pixels.';$('review-label').textContent=info.kind==='pdf'?'I inspected the visible content and readability on this page.':'I reviewed the selected photo. Create a new image-only PDF with the visible content.';controls();}
async function prepare(){
 version++;const v=version;worker?.terminate();disposeVerifier();clearEngine();ready=false;busy=true;resetData();status('Preparing local encryption and verification tools…');
 try{
  if(!crypto?.subtle||!('OffscreenCanvas' in self))throw Error('Use a recent secure browser.');
  const w=worker=new Worker('/assets/protected-photo-worker.js');
  const init=new Promise((resolve,reject)=>{const t=setTimeout(()=>reject(Error('Encryption workspace did not prepare.')),20000);
   w.onmessage=({data:m})=>{if(worker!==w)return;if(m.type==='ready'){clearTimeout(t);resolve();}else if(m.type==='fatal'){clearTimeout(t);reject(Error('Encryption library failed.'));}else handle(m);};
   w.onerror=()=>{clearTimeout(t);if(worker===w){reject(Error('Encryption workspace failed.'));if(ready)abort('Local encryption stopped. Clear the session to retry.');}};
  });
  await Promise.all([init,prepareVerifier(),prepareEngine()]);if(v!==version)return;ready=true;busy=false;status('Ready. Choose a photo or unencrypted PDF.');controls();
 }catch(e){if(v===version)abort(e.message||'Workspace unavailable. Reload and try again.');}
}
function startJob(type,data,transfer=[]){
 clearTimeout(timer);invalidate();busy=true;controls();const id=++seq;timer=setTimeout(()=>{if(id===seq&&busy)abort('Local processing timed out. Clear the session and try a smaller file.');},180000);
 worker.postMessage({type,id,...data},transfer);
}
async function handle(m){
 if(m.id!==seq)return;
 if(m.type==='inspected'){
  clearTimeout(timer);busy=false;source=m.id;
  if(m.details.kind==='pdf'){if(!pdfReview||m.details.pagesCount!==pdfReview.pages.length){abort('Invalid reconstructed PDF response.');return;}info=pdfReview;pdfReview=null;}
  else{info={kind:'photo',pages:[m.details],metadata:m.details.metadata};}
  pageIndex=0;reviewed=Array(info.pages.length).fill(false);showPage();
  status(info.kind==='pdf'?'PDF ready. Review every page individually, then choose a password.':'Photo ready. Review it, then create a password.');controls();
 }else if(m.type==='error'){clearTimeout(timer);busy=false;pendingPassword='';pdfReview=null;status(m.message,true);controls();}
 else if(m.type==='encrypted'){
  const v=version,pw=pendingPassword;pendingPassword='';status('Checking that a compatible PDF reader requires the password and renders every page…');
  try{
   await verifyProtectedPdf(m.bytes,pw,{pages:info.pages});
   if(v!==version)return;const blob=new Blob([m.bytes],{type:'application/pdf'});outputUrl=URL.createObjectURL(blob);$('download').href=outputUrl;$('output-size').textContent=blob.size.toLocaleString('en-US')+' bytes · '+info.pages.length+' page(s)';$('output').hidden=false;status('Protected PDF verified. Download and share it.');
  }catch(e){if(v===version)abort('Output blocked: '+e.message);}
  finally{m.bytes?.fill(0);if(v===version){clearTimeout(timer);busy=false;controls();}}
 }
}
function previewBlob(c){return new Promise((resolve,reject)=>c.toBlob(b=>b?resolve(b):reject(Error('Could not generate a page preview.')),'image/png'));}
async function reconstructPdf(f,v){
 if(f.size>PDF_MAX)throw Error('Choose an unencrypted PDF up to 12 MiB.');
 if(!isReady())throw Error('Source PDF workspace needs to be prepared. Clear the session and try again.');
 const opened=await openPdf(f,mobile);const expected=[],packed=[];
 try{
  for(let i=0;i<opened.pages.length;i++){
   if(v!==version)throw Error('Canceled.');
   status('Reconstructing page '+(i+1)+' of '+opened.pages.length+'…');
   const d=opened.pages[i];let c,preview;
   try{
    c=await renderPdfPage(i,d);if(v!==version)throw Error('Canceled.');
    const ctx=c.getContext('2d',{alpha:false,willReadFrequently:true});
    const p=await packPage(ctx.getImageData(0,0,c.width,c.height).data,c.width,c.height,d.pointWidth,d.pointHeight);
    const scale=Math.min(1,700/Math.max(c.width,c.height));preview=document.createElement('canvas');preview.width=Math.max(1,Math.round(c.width*scale));preview.height=Math.max(1,Math.round(c.height*scale));const pc=preview.getContext('2d',{alpha:false});pc.fillStyle='#fff';pc.fillRect(0,0,preview.width,preview.height);pc.drawImage(c,0,0,preview.width,preview.height);
    expected.push({preview:await previewBlob(preview),pointWidth:p.pointWidth,pointHeight:p.pointHeight,width:p.width,height:p.height});
    packed.push(p);if(packed.reduce((n,x)=>n+x.compressed.length,0)>31*1024*1024)throw Error('Reconstructed PDF exceeds the protection size budget. Split the document first.');
   }finally{if(c){c.width=1;c.height=1;}if(preview){preview.width=1;preview.height=1;}}
  }
 }finally{if(v===version&&isReady())await closePdf();}
 if(v!==version)throw Error('Canceled.');
 pdfReview={kind:'pdf',pages:expected,metadata:opened.indicators};
 status('Verifying reconstructed image-only PDF…');startJob('inspect-pdf',{pages:packed},packed.map(p=>p.compressed.buffer));
}
async function select(list){
 const files=Array.from(list);
 if(files.length!==1){if(busy){abort('Choose exactly one photo or PDF. Clear the session to retry.');return;}resetData();worker?.postMessage({type:'clear',id:++seq});status('Choose exactly one photo or PDF.',true);return;}
 if(!ready||busy)return;
 resetData();const f=files[0];
 if(f.size<1||f.size>20*1024*1024){worker?.postMessage({type:'clear',id:++seq});status('Choose a supported JPEG or PNG up to 20 MiB, or unencrypted PDF up to 12 MiB.',true);return;}
 const v=version;busy=true;controls();const id=++seq;timer=setTimeout(()=>{if(v===version&&id===seq&&busy)abort('Local source processing timed out. Clear the session and try a smaller file.');},180000);
 try{
  const b=new Uint8Array(await f.slice(0,5).arrayBuffer());if(v!==version)return;
  if(b.length===5&&String.fromCharCode(...b)==='%PDF-'){status('Checking source PDF…');await reconstructPdf(f,v);}
  else{status('Checking and rebuilding photo pixels…');startJob('inspect',{file:f,mobile});}
 }catch(e){if(v===version){if(!isReady()){abort('Source rejected: '+e.message+' Clear the session to try again.');return;}clearTimeout(timer);busy=false;pdfReview=null;worker?.postMessage({type:'clear',id:++seq});status(e.message,true);controls();}}
}
$('file').onchange=e=>select(e.target.files);$('drop').ondragover=e=>{e.preventDefault();if(!busy)$('drop').classList.add('drag');};$('drop').ondragleave=()=>$('drop').classList.remove('drag');$('drop').ondrop=e=>{e.preventDefault();$('drop').classList.remove('drag');select(e.dataTransfer.files);};
for(const id of ['password','confirm'])$(id).addEventListener('input',()=>{invalidate();controls();});
$('review').oninput=()=>{if(info&&!busy){reviewed[pageIndex]=$('review').checked;invalidate();$('review-progress').textContent=reviewed.filter(Boolean).length+' / '+info.pages.length+' page(s) reviewed';controls();}};
$('prev-page').onclick=()=>{if(info&&!busy&&pageIndex>0){pageIndex--;showPage();}};$('next-page').onclick=()=>{if(info&&!busy&&pageIndex<info.pages.length-1){pageIndex++;showPage();}};
$('protect').onclick=()=>{if(!info||busy||!allReviewed())return;let pw;try{pw=validatePDFPassword($('password').value,$('confirm').value);}catch(e){status(e.message,true);return;}pendingPassword=pw;$('password').value='';$('confirm').value='';status('Creating AES-256 password-protected PDF…');startJob('encrypt',{source,password:pw,repeat:pw});pw='';};
$('clear').onclick=prepare;
window.addEventListener('pagehide',()=>{version++;worker?.terminate();disposeVerifier();clearEngine();ready=false;busy=false;resetData();});
window.addEventListener('pageshow',e=>{if(e.persisted||performance.getEntriesByType('navigation')[0]?.type==='back_forward')prepare();});
prepare();
