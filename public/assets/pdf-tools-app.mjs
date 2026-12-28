import * as engine from './pdf-tools-engine.mjs';
import {PDF_MAX,PDF_PAGES,PDF_PAGE_PIXELS,PDF_TOTAL_PIXELS} from './pdf-core.mjs';
import {validateSettings,validateMark,targetBytes,parsePageSelection,layoutDims,rotatedDimensions,drawSheet,blankSuggestion} from './pdf-tools-core.mjs';
import {rasterFingerprint,duplicateMatches} from './pdf-extras-core.mjs';
const $=id=>document.getElementById(id);
let busy=false,generation=0,worker=null,workerReady=false,job=0,timer=null,pages=[],sources=0,totalBytes=0,sourceIndicators=new Set(),idx=0,out=[],receipt=null,urls=[],signatureStrokes=[],stroke=null,pointer=null;
const preview=$('preview'),sign=$('signature');
const mobile=()=>matchMedia('(pointer: coarse)').matches||innerWidth<=850;
const size=n=>n<1000?`${n} B`:n<1e6?`${(n/1000).toFixed(2)} KB`:`${(n/1e6).toFixed(2)} MB`;
function status(message,error=false){$('status').textContent=message;$('status').classList.toggle('error',error);}
function outputStatus(message,error=false){$('output-status').textContent=message;$('output-status').classList.toggle('error',error);}
function lock(v){
 busy=v;const p=pages[idx],has=!!p,prepared=engine.isReady()&&workerReady;
 $('prepare').disabled=v||prepared;$('files').disabled=v||!prepared||sources>=3||pages.length>=PDF_PAGES;
 for(const id of ['up','down','rotate','remove','add-mark','undo-mark','build'])$(id).disabled=v||!has;
 $('up').disabled||=idx<=0;$('down').disabled||=idx>=pages.length-1;$('undo-mark').disabled||=!p?.marks.length;$('build').disabled||=!prepared;
 for(const id of ['format','selection','paper','orientation','custom-w','custom-h','nup','target','booklet','mark-type','mark-size','mark-text','mark-x','mark-y','clear-signature','watermark','opacity','cleanup','deskew','crop'])$(id).disabled=v;
 $('target').disabled||=$('format').value!=='pdf';$('nup').disabled||=$('booklet').checked||$('format').value==='split';$('booklet').disabled||=$('format').value==='split';
 for(const b of $('pages').querySelectorAll('button'))b.disabled=v;
 $('review').disabled=v||!out.length;
 const ok=!v&&!!out.length&&$('review').checked;$('download').disabled=!ok;$('receipt').disabled=!ok||!receipt;
 for(const b of $('result-files').querySelectorAll('button'))b.disabled=!ok;
}
function clearOutput(){
 out=[];receipt=null;for(const u of urls)URL.revokeObjectURL(u);urls=[];$('result-files').replaceChildren();$('results').hidden=true;$('review').checked=false;
 outputStatus('Choose pages and settings, then build a new preview.');lock(busy);
}
function resetSignature(){
 signatureStrokes=[];stroke=null;pointer=null;const x=sign.getContext('2d');x.clearRect(0,0,sign.width,sign.height);x.fillStyle='#fff';x.fillRect(0,0,sign.width,sign.height);
}
function dispose(){
 generation++;job++;clearTimeout(timer);timer=null;try{worker?.terminate();}catch{}worker=null;workerReady=false;engine.clearEngine();
 for(const p of pages){p.canvas.width=1;p.canvas.height=1;}pages=[];sources=0;totalBytes=0;sourceIndicators.clear();idx=0;$('files').value='';$('selection').value='';$('mark-text').value='';$('watermark').value='';$('mark-type').value='text';$('mark-type').onchange?.();$('target').value='';$('paper').value='original';$('orientation').value='original';$('nup').value='1';$('booklet').checked=false;$('format').value='pdf';$('cleanup').value='none';$('deskew').value='0';$('crop').value='0';$('opacity').value='18';$('mark-size').value='4';$('mark-x').value='10';$('mark-y').value='20';$('custom').hidden=true;$('pages').replaceChildren();preview.width=1;preview.height=1;resetSignature();clearOutput();refreshPages();lock(false);status('Prepare the workspace first.');
}
function readSettings(){return validateSettings({
 paper:$('paper').value,orientation:$('orientation').value,custom:{width:$('custom-w').valueAsNumber,height:$('custom-h').valueAsNumber},
 n:Number($('nup').value),booklet:$('booklet').checked,cleanup:$('cleanup').value,deskew:$('deskew').valueAsNumber,crop:$('crop').valueAsNumber,
 watermark:$('watermark').value,opacity:$('opacity').valueAsNumber/100
});}
function refreshPages(){
 $('source-info').hidden=!sources;$('source-count').textContent=String(sources);$('source-bytes').textContent=size(totalBytes);$('source-pages').textContent=String(pages.length);$('source-warnings').replaceChildren();for(const c of sourceIndicators){const li=document.createElement('li');li.textContent=c;$('source-warnings').append(li);}
 $('pages').replaceChildren();const matches=duplicateMatches(pages.map(p=>p.fingerprint||''));pages.forEach((p,i)=>{const li=document.createElement('li'),b=document.createElement('button'),small=document.createElement('small');b.type='button';b.setAttribute('aria-selected',String(i===idx));b.textContent=`${i+1}. ${p.name} · p.${p.sourcePage}`;small.textContent=`${p.rotation}° · ${p.marks.length} mark(s)${p.blank?' · possibly blank':''}${matches[i].length?' · same original raster as page '+matches[i].map(j=>j+1).join(', '):''}`;if(p.blank||matches[i].length)small.className='pd-page-warning';b.append(small);b.onclick=()=>{if(!busy){idx=i;refreshPages();draw();}};li.append(b);$('pages').append(li);});
 $('page-chip').textContent=pages.length?`Page ${idx+1} of ${pages.length}`:'No document';$('mark-count').textContent=`${pages[idx]?.marks.length??0} marks`;$('editing').hidden=!pages.length;$('empty').hidden=!!pages.length;lock(busy);
}
function draw(){
 const p=pages[idx];if(!p){preview.width=1;preview.height=1;return;}
 try{const settings=readSettings(),d=layoutDims('original','original',null,2_000_000,rotatedDimensions(p.pointWidth,p.pointHeight,p.rotation));drawSheet(preview,pages,[idx],settings,1,d);}
 catch(e){status(`Preview unavailable: ${e.message}`,true);}
}
function modified(){clearOutput();refreshPages();draw();}
function sampleBlank(canvas){
 const c=new OffscreenCanvas(320,320),x=c.getContext('2d',{alpha:false,willReadFrequently:true});try{x.drawImage(canvas,0,0,320,320);return blankSuggestion(x.getImageData(0,0,320,320).data);}finally{c.width=1;c.height=1;}
}
function makeWorker(g){
 return new Promise((resolve,reject)=>{
  if(worker)worker.terminate();workerReady=false;
  const w=new Worker('/assets/pdf-tools-worker.mjs',{type:'module'});worker=w;
  const start=setTimeout(()=>reject(Error('Output worker timed out.')),15000);
  w.onmessage=e=>{if(g!==generation||worker!==w)return;const m=e.data;if(m.type==='ready'&&m.id===0){clearTimeout(start);workerReady=true;resolve();return;}if(m.id!==job)return;
   if(m.type==='progress')outputStatus(m.text);
   if(m.type==='error'){clearTimeout(timer);timer=null;clearOutput();lock(false);outputStatus(`Output blocked: ${m.message}`,true);}
   if(m.type==='result'){clearTimeout(timer);timer=null;try{showOutput(m.files,m.target);lock(false);}catch(e){clearOutput();lock(false);outputStatus(`Output blocked: ${e.message}`,true);}}
  };
  w.onerror=()=>{clearTimeout(start);if(g!==generation||worker!==w)return;workerReady=false;clearTimeout(timer);clearOutput();lock(false);status('Output worker stopped. Prepare again before exporting.',true);reject(Error('Output worker could not load.'));};
 });
}
$('prepare').onclick=async()=>{
 const g=generation;lock(true);status('Preparing the local parser and output worker…');
 try{await Promise.all([engine.prepareEngine(),makeWorker(g)]);if(g===generation)status('PDF toolbox ready. Choose one or more PDFs.');}
 catch(e){if(g===generation){engine.clearEngine();worker?.terminate();worker=null;workerReady=false;status(`Preparation failed. Try reloading this page. ${e.message}`,true);}}
 finally{if(g===generation)lock(false);}
};
async function choose(files){
 if(busy||!files.length||!engine.isReady()||!workerReady)return;const g=generation,stage=[],stageIndicators=new Set();let stageBytes=0,stagePixels=0;lock(true);clearOutput();
 try{
  if(files.length>3-sources||files.some(f=>!(f instanceof Blob)||f.size>PDF_MAX||f.size<12))throw Error('Choose at most three PDFs total, each up to 12 MiB.');
  const maxPixels=mobile()?12_000_000:PDF_TOTAL_PIXELS,usedPixels=pages.reduce((n,p)=>n+p.canvas.width*p.canvas.height,0);
  for(let i=0;i<files.length;i++){
   const f=files[i];status(`Inspecting PDF ${i+1} of ${files.length}…`);
   const info=await engine.openPdf(f,mobile());if(g!==generation)return;for(const c of info.indicators)stageIndicators.add(c);
   if(pages.length+stage.length+info.pages.length>PDF_PAGES)throw Error('Total page count exceeds 12.');
   stagePixels+=info.pages.reduce((n,p)=>n+p.width*p.height,0);if(usedPixels+stagePixels>maxPixels)throw Error('Combined page pixel budget exceeded. Split or select smaller PDFs.');
   for(let j=0;j<info.pages.length;j++){
    status(`Rendering PDF ${i+1}, page ${j+1}/${info.pages.length}…`);
    const c=await engine.renderPdfPage(j,info.pages[j]);if(g!==generation){c.width=1;c.height=1;return;}
    const d=info.pages[j];try{const pixels=c.getContext('2d',{alpha:false,willReadFrequently:true}).getImageData(0,0,c.width,c.height).data;const fingerprint=await rasterFingerprint(pixels,c.width,c.height);if(g!==generation){c.width=1;c.height=1;return;}stage.push({canvas:c,pointWidth:d.pointWidth,pointHeight:d.pointHeight,rotation:0,marks:[],name:f.name||`PDF ${sources+i+1}`,sourcePage:j+1,blank:sampleBlank(c),fingerprint});}
    catch(e){c.width=1;c.height=1;throw e;}
   }
   stageBytes+=f.size;await engine.closePdf();if(g!==generation)return;
  }
  pages.push(...stage);stage.length=0;sources+=files.length;totalBytes+=stageBytes;for(const c of stageIndicators)sourceIndicators.add(c);idx=0;$('selection').value='';modified();status(`Ready · ${pages.length} page(s) rendered locally. Review and arrange them.`);
 }catch(e){if(g===generation){engine.clearEngine();status(`File rejected: ${e.message}. Previously opened pages are unchanged; prepare again.`,true);}}
 finally{for(const p of stage){p.canvas.width=1;p.canvas.height=1;}if(g===generation){$('files').value='';lock(false);refreshPages();}}
}
$('files').onchange=e=>choose(Array.from(e.target.files??[]));$('drop').addEventListener('dragover',e=>e.preventDefault());$('drop').addEventListener('drop',e=>{e.preventDefault();choose(Array.from(e.dataTransfer.files??[]));});
$('up').onclick=()=>{if(!busy&&idx>0){[pages[idx-1],pages[idx]]=[pages[idx],pages[idx-1]];idx--;modified();}};
$('down').onclick=()=>{if(!busy&&idx<pages.length-1){[pages[idx+1],pages[idx]]=[pages[idx],pages[idx+1]];idx++;modified();}};
$('rotate').onclick=()=>{if(!busy&&pages[idx]){pages[idx].rotation=(pages[idx].rotation+90)%360;modified();}};
$('remove').onclick=()=>{if(busy||!pages[idx])return;const [p]=pages.splice(idx,1);p.canvas.width=1;p.canvas.height=1;idx=Math.min(idx,Math.max(0,pages.length-1));$('selection').value='';modified();};
$('mark-type').onchange=()=>{$('mark-text-box').hidden=$('mark-type').value!=='text';$('signature-box').hidden=$('mark-type').value!=='signature';};
function eventPoint(e,c){const r=c.getBoundingClientRect();return [Math.max(0,Math.min(1,(e.clientX-r.left)/r.width)),Math.max(0,Math.min(1,(e.clientY-r.top)/r.height))];}
preview.addEventListener('click',e=>{if(!busy&&pages[idx]){const [x,y]=eventPoint(e,preview);$('mark-x').value=Math.min(99.9,x*100).toFixed(1);$('mark-y').value=Math.min(99.9,y*100).toFixed(1);}});
function drawSignature(){const ctx=sign.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,sign.width,sign.height);ctx.strokeStyle='#163e6a';ctx.lineWidth=3;ctx.lineCap='round';ctx.lineJoin='round';for(const path of signatureStrokes){ctx.beginPath();path.forEach(([x,y],i)=>i?ctx.lineTo(x*sign.width,y*sign.height):ctx.moveTo(x*sign.width,y*sign.height));if(path.length===1)ctx.lineTo(path[0][0]*sign.width+.01,path[0][1]*sign.height+.01);ctx.stroke();}}
sign.addEventListener('pointerdown',e=>{if(busy||e.button!==0||signatureStrokes.length>=100)return;e.preventDefault();stroke=[eventPoint(e,sign)];pointer=e.pointerId;signatureStrokes.push(stroke);sign.setPointerCapture(pointer);drawSignature();});
sign.addEventListener('pointermove',e=>{if(stroke&&pointer===e.pointerId&&signatureStrokes.reduce((n,s)=>n+s.length,0)<4096){stroke.push(eventPoint(e,sign));drawSignature();}});
for(const type of ['pointerup','pointercancel'])sign.addEventListener(type,e=>{if(pointer===e.pointerId){stroke=null;pointer=null;}});$('clear-signature').onclick=resetSignature;
$('add-mark').onclick=()=>{if(busy||!pages[idx])return;try{const p=pages[idx];if(p.marks.length>=60)throw Error('Limit of 60 marks per page.');p.marks.push(validateMark({type:$('mark-type').value,text:$('mark-text').value,strokes:signatureStrokes,x:$('mark-x').valueAsNumber/100,y:$('mark-y').valueAsNumber/100,size:$('mark-size').valueAsNumber/100}));modified();status('Mark added. Check the preview; marks near the edges may be partly clipped.');}catch(e){status(e.message,true);}};
$('undo-mark').onclick=()=>{if(!busy&&pages[idx]?.marks.length){pages[idx].marks.pop();modified();}};
for(const id of ['watermark','opacity','cleanup','deskew','crop'])$(id).addEventListener('change',modified);
for(const id of ['selection','target','orientation','custom-w','custom-h'])$(id).addEventListener('input',clearOutput);
$('paper').onchange=()=>{$('custom').hidden=$('paper').value!=='custom';clearOutput();};
$('nup').onchange=clearOutput;$('booklet').onchange=()=>{if($('booklet').checked){$('nup').value='2';if($('paper').value==='original')$('paper').value='a4';$('orientation').value='landscape';$('custom').hidden=$('paper').value!=='custom';}clearOutput();};
$('format').onchange=()=>{if($('format').value==='split'){$('nup').value='1';$('booklet').checked=false;}clearOutput();};
async function build(){
 if(busy||!pages.length||!workerReady)return;const g=generation;lock(true);clearOutput();const transfer=[];let posted=false;
 try{
  const settings=readSettings(),selection=$('selection').value.trim()?parsePageSelection($('selection').value,pages.length):pages.map((_,i)=>i),format=$('format').value;
  const target=format==='pdf'&&$('target').value.trim()!==''?$('target').valueAsNumber:null;if(target!==null)targetBytes(target);
  // Clone only pages included in selection; compact indexes preserve user order.
  const packed=[];for(const i of selection){const p=pages[i],bitmap=await createImageBitmap(p.canvas);if(g!==generation){bitmap.close();return;}transfer.push(bitmap);packed.push({bitmap,pointWidth:p.pointWidth,pointHeight:p.pointHeight,rotation:p.rotation,marks:p.marks});}
  const m={type:'build',id:++job,pages:packed,selection:selection.map((_,i)=>i),format,target,settings,mobile:mobile()};
  worker.postMessage(m,transfer);posted=true;outputStatus('Building and verifying local output…');
  timer=setTimeout(()=>{if(g!==generation)return;worker?.terminate();worker=null;workerReady=false;clearOutput();lock(false);outputStatus('Output timed out. Prepare again and use fewer pages or smaller paper dimensions.',true);},180000);
 }catch(e){if(g===generation){clearOutput();lock(false);outputStatus(`Output blocked: ${e.message}`,true);}}
 finally{if(!posted)for(const b of transfer)try{b.close();}catch{}}
}
function download(blob,name){
 if(busy||!$('review').checked)return;const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);
}
function showOutput(files,target){
 if(!Array.isArray(files)||!files.length||files.length>PDF_PAGES||files.some(f=>!(f.blob instanceof Blob)||f.blob.size!==f.bytes||!Array.isArray(f.views)||!f.views.length))throw Error('Invalid output result.');
 if(target!==null&&files[0].bytes>target)throw Error('Verified output exceeds requested target.');
 out=files;receipt={app:'CleanShare',tool:'PDF toolbox',format:files[0].blob.type,inputBytes:totalBytes,sourceIndicators:[...sourceIndicators].map(category=>({category,status:'Source structures not copied; visible content requires review.'})),outputBytes:files.reduce((n,f)=>n+f.bytes,0),targetBytes:target,files:files.map(f=>({name:f.name,bytes:f.bytes,pages:f.pages??1,sha256:f.sha256??null,rasterResolutionPercent:f.scale??100,dimensions:f.views.map(v=>[v.width,v.height])})),limits:'Raster only. Source annotations, metadata, original text, signatures and active objects not preserved. No antivirus or privacy clearance. Review all visible output. Image previews and JPEG encoding may be lossy.'};
 $('result-files').replaceChildren();files.forEach((f,i)=>{const card=document.createElement('section');card.className='pd-output-card';const h=document.createElement('h3');h.textContent=f.name;const p=document.createElement('p');p.className='fine';p.textContent=`${size(f.bytes)} · ${f.pages??1} page(s)${f.scale!==undefined?` · ${f.scale}% raster resolution`:''}${f.sha256?' · verified PDF raster hashes':''}`;card.append(h,p);
  f.views.forEach((v,j)=>{const d=document.createElement('details'),s=document.createElement('summary'),img=document.createElement('img');d.open=j===0;s.textContent=`Preview ${j+1} · ${v.width} × ${v.height} px`;const url=URL.createObjectURL(v.blob);urls.push(url);img.src=url;img.alt=`Output ${i+1}, sheet ${j+1}`;img.loading='lazy';d.append(s,img);card.append(d);});
  const b=document.createElement('button');b.className='secondary';b.type='button';b.textContent=`Download ${files.length===1?'file':`file ${i+1}`}`;b.onclick=()=>download(f.blob,f.name);card.append(b);$('result-files').append(card);
 });
 $('review').checked=false;$('results').hidden=false;$('download').textContent=files.length===1?'Download verified output':'Download first file';
 const sum=receipt.outputBytes;
 outputStatus(`${files.length} file(s) ready · ${size(sum)}${target!==null?` · measured within target of ${size(target)}`:''}. Check every preview before download.`);
}
$('build').onclick=build;$('review').onchange=()=>lock(busy);$('download').onclick=()=>out[0]&&download(out[0].blob,out[0].name);$('receipt').onclick=()=>receipt&&download(new Blob([JSON.stringify(receipt,null,2)],{type:'application/json'}),'cleanshare-pdf-toolbox-report.json');
$('clear').onclick=dispose;addEventListener('pagehide',dispose);resetSignature();refreshPages();lock(false);
