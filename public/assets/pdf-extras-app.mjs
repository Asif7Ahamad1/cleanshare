import * as engine from './pdf-tools-engine.mjs';
import * as ocr from './documents-ocr.mjs';
import {PDF_MAX} from './pdf-core.mjs';
import {normalizeReviewedText,matchingText,reviewedBookmarks,parseFormLabels,validateTitle,sourceLines} from './pdf-extras-core.mjs';
const $=id=>document.getElementById(id),mobile=()=>matchMedia('(pointer: coarse)').matches||innerWidth<=850;
let mode='search',generation=0,busy=false,prepared=false,worker=null,seq=0,pending=null,pages=[],idx=0,out=null,urls=[],outUrls=[],expected=null,tagHint=null;
const notes={
 search:'Choose your FINAL cleaned or otherwise intended PDF. If you need redaction, use the PDF cleaner first. This mode OCRs only newly rendered pixels; it NEVER copies the original text layer, objects, attachments or signatures. Reviewed English/ASCII text is invisible but intentionally extractable. Do not use for privacy-only raster output.',
 bookmarks:'All source pages are freshly rendered, not copied. Add optional ASCII titles and review each page. Output bookmarks only point to those pages. Original text layers, active objects, attachments, form fields and signatures are not copied.',
 inspect:'This mode explicitly reads the original text layer. It may expose hidden, invisible, or previously covered text. It does NOT clean anything and is never used as input to the OCR authoring workflow. Use only for files you are authorized to inspect.',
 form:'Start with a blank page, not an uploaded PDF. Author text-field or checkbox labels locally. No submission actions, JavaScript, document encryption or third-party service.'};
function status(s,error=false){$('status').textContent=s;$('status').classList.toggle('error',error);}
function output(s,error=false){$('output-status').textContent=s;$('output-status').classList.toggle('error',error);}
function lock(v){
 busy=v;const p=pages[idx],has=!!p;
 $('prepare').disabled=v||prepared;$('mode').disabled=v;$('file').disabled=v||!prepared||mode==='form'||pages.length>0;
 $('ocr').disabled=v||!has||mode!=='search';$('ocr-text').disabled=v||!has||mode!=='search'||!p?.scanned;$('bookmark').disabled=v||!has||mode==='inspect';
 $('page-review').disabled=v||!has||mode==='inspect'||(mode==='search'&&!p?.scanned);$('approve').disabled=$('page-review').disabled||!$('page-review').checked;
 $('source-review').disabled=v||mode!=='inspect'||!has;$('source-download').disabled=$('source-review').disabled||!$('source-review').checked;
 $('form-title').disabled=v||mode!=='form';$('form-labels').disabled=v||mode!=='form';
 $('build').disabled=v||!prepared||mode==='inspect'||(mode!=='form'&&(!pages.length||pages.some(x=>!x.reviewed)));
 for(const b of $('pages').querySelectorAll('button'))b.disabled=v;
 $('final-review').disabled=v||!out;$('download').disabled=v||!out||!$('final-review').checked;
}
function invalidate(){
 out=null;expected=null;for(const u of outUrls)URL.revokeObjectURL(u);outUrls=[];$('results').hidden=true;$('result-pages').replaceChildren();$('report-info').textContent='';$('final-review').checked=false;output('Review pages or author labels first.');lock(busy);
}
function stopWorker(){
 worker?.terminate();worker=null;if(pending){clearTimeout(pending.timer);const p=pending;pending=null;p.reject(Error('Authoring canceled.'));}
}
function clear(){
 generation++;prepared=false;busy=false;stopWorker();engine.clearEngine();ocr.stopOcr();for(const u of urls)URL.revokeObjectURL(u);urls=[];pages=[];idx=0;tagHint=null;
 $('file').value='';$('preview').removeAttribute('src');$('ocr-text').value='';$('bookmark').value='';$('hidden-text').value='';$('form-title').value='';$('form-labels').value='';$('page-review').checked=false;$('source-review').checked=false;invalidate();refresh();status('Prepare the workspace first.');
}
function modeUi(){
 $('mode-note').textContent=notes[mode];$('drop').hidden=mode==='form';$('form-edit').hidden=mode!=='form';$('editor-heading').textContent=mode==='form'?'Author blank fields':mode==='inspect'?'Read existing text layer':'Review final raster and text';
 $('build').hidden=mode==='inspect';$('build').textContent=mode==='form'?'Build blank fillable form':mode==='bookmarks'?'Build bookmarked raster copy':'Build searchable OCR copy';
 refresh();
}
$('mode').onchange=()=>{mode=$('mode').value;clear();modeUi();};
function refresh(){
 $('pages').replaceChildren();pages.forEach((p,i)=>{const li=document.createElement('li'),b=document.createElement('button');b.type='button';b.textContent=`Page ${i+1}${mode==='inspect'?` · ${p.text.length} text characters`:p.reviewed?' · reviewed':mode==='search'&&p.scanned?' · OCR needs review':''}`;b.setAttribute('aria-selected',String(i===idx));b.onclick=()=>{if(!busy){idx=i;refresh();}};li.append(b);$('pages').append(li);});
 const p=pages[idx],has=!!p;
 $('empty').hidden=has||mode==='form';$('page-edit').hidden=!has||mode==='inspect';$('source-text').hidden=!has||mode!=='inspect';$('advisory').hidden=!has||mode!=='inspect';$('scan-controls').hidden=mode!=='search';
 if(p&&mode==='inspect'){
  $('source-chip').textContent=`Page ${idx+1} of ${pages.length} · ${p.text.length} characters`;$('hidden-text').value=p.text;
  const count=pages.filter(p=>p.text.trim()).length;$('advice-text').textContent=`${count}/${pages.length} pages have nonempty source text. ${tagHint===true?'Marked/tagged flag reported.':tagHint===false?'Marked/tagged flag not set.':'Marked/tagged flag unavailable.'} Blank text may indicate a scan, outlines, or inaccessible encoding.`;
 }else if(p){
  $('page-chip').textContent=`Page ${idx+1} of ${pages.length} · ${p.width} × ${p.height} rendered pixels`;$('preview').src=p.url;$('ocr-text').value=p.text;$('bookmark').value=p.bookmark;$('page-review').checked=p.reviewed;
 }
 lock(busy);
}
function makeWorker(g){
 return new Promise((resolve,reject)=>{
  const w=new Worker('/assets/pdf-extras-worker.mjs',{type:'module'});worker=w;const timer=setTimeout(()=>reject(Error('PDF authoring library timed out.')),20000);
  w.onmessage=e=>{
   if(g!==generation||worker!==w)return;const m=e.data;
   if(m.id===0){clearTimeout(timer);m.type==='ready'?resolve():reject(Error(m.message));return;}
   if(!pending||pending.id!==m.id)return;
   if(m.type==='progress'){output(m.text);return;}
   const p=pending;pending=null;clearTimeout(p.timer);m.type==='result'?p.resolve(m):p.reject(Error(m.message||'Authoring failed.'));
  };
  w.onerror=()=>{clearTimeout(timer);if(worker!==w)return;stopWorker();reject(Error('Local authoring worker stopped.'));};
 });
}
$('prepare').onclick=async()=>{
 const g=generation;lock(true);status('Preparing local PDF engine and required static assets…');
 try{
  await engine.prepareEngine();if(g!==generation)return;
  if(mode!=='inspect')await makeWorker(g);
  if(g!==generation)return;
  if(mode==='search'){status('Preparing bundled local OCR. No source file selected yet…');await ocr.prepareOcr();}
  if(g!==generation)return;prepared=true;status(mode==='form'?'Ready. Author blank field labels.':'Ready. Choose a PDF; processing now needs no network.');
 }catch(e){if(g===generation){engine.clearEngine();ocr.stopOcr();stopWorker();prepared=false;status(`Preparation failed: ${e.message}`,true);}}
 finally{if(g===generation)lock(false);}
};
function canvasPng(c){
 return new Promise((resolve,reject)=>c.toBlob(blob=>blob&&blob.type==='image/png'?resolve(blob):reject(Error('Raster encoding failed.')),'image/png'));
}
async function choose(file){
 if(!prepared||busy||pages.length||mode==='form'||!file)return;
 const g=generation,stage=[],newUrls=[];lock(true);let current=null;
 try{
  if(!(file instanceof Blob)||file.size>PDF_MAX||file.size<12)throw Error('Choose a PDF of 12 MiB or less.');
  const info=await engine.openPdf(file,mobile());if(g!==generation)return;
  if(mode==='inspect')tagHint=await engine.readTagHint();
  for(let i=0;i<info.pages.length;i++){
   if(g!==generation)return;status(`${mode==='inspect'?'Reading source text':'Rendering visible pixels'} · page ${i+1}/${info.pages.length}…`);
   if(mode==='inspect'){
    const text=sourceLines(await engine.readTextLayer(i));if(g!==generation)return;stage.push({text});
   }else{
    const d=info.pages[i];current=await engine.renderPdfPage(i,d);if(g!==generation)return;
    const png=await canvasPng(current);if(g!==generation)return;
    const url=URL.createObjectURL(png);newUrls.push(url);stage.push({png,url,width:current.width,height:current.height,pointWidth:d.pointWidth,pointHeight:d.pointHeight,text:'',bookmark:'',scanned:false,reviewed:false});
    current.width=1;current.height=1;current=null;
   }
  }
  await engine.closePdf();if(g!==generation)return;pages=stage;urls.push(...newUrls);newUrls.length=0;idx=0;refresh();
  status(mode==='inspect'?'Original text layer extracted locally. It may include hidden text.':'Rendered pages ready. Review each final page'+(mode==='search'?', run OCR and correct the text.':', add bookmark titles as needed.'));
 }catch(e){if(g===generation){prepared=false;engine.clearEngine();ocr.stopOcr();stopWorker();$('file').value='';status(`PDF rejected: ${e.message}. Prepare again.`,true);}}
 finally{if(current){current.width=1;current.height=1;}for(const u of newUrls)URL.revokeObjectURL(u);if(g===generation)lock(false);}
}
$('file').onchange=e=>choose(e.target.files?.[0]);$('drop').addEventListener('dragover',e=>e.preventDefault());$('drop').addEventListener('drop',e=>{e.preventDefault();if(e.dataTransfer.files.length===1)choose(e.dataTransfer.files[0]);else status('Choose one PDF.',true);});
$('ocr').onclick=async()=>{
 const p=pages[idx],g=generation;if(busy||!p||mode!=='search')return;
 if(!ocr.isOcrReady()){status('OCR is unavailable. Clear the session and prepare again.',true);return;}
 lock(true);invalidate();p.scanned=false;p.reviewed=false;$('page-review').checked=false;status('Reading only the selected final raster locally…');
 try{
  const text=await ocr.recognizeText(p.png);if(g!==generation)return;
  if(text.length>20000)throw Error('OCR exceeds 20,000 characters. Split the page.');
  p.text=text;p.scanned=true;status('OCR finished. Correct the text; remove unsupported non-ASCII characters and anything not visible.');
 }catch(e){if(g===generation){p.text='';status(`OCR failed: ${e.message}. No searchable text generated.`,true);}}
 finally{if(g===generation){lock(false);refresh();}}
};
function edit(){
 const p=pages[idx];if(busy||!p||mode==='inspect')return;p.text=mode==='search'?$('ocr-text').value:'';p.bookmark=$('bookmark').value;p.reviewed=false;$('page-review').checked=false;invalidate();
 const b=$('pages').querySelectorAll('button')[idx];if(b)b.textContent=`Page ${idx+1} · needs review`;lock(false);
}
$('ocr-text').oninput=edit;$('bookmark').oninput=edit;$('page-review').onchange=()=>{const p=pages[idx];if(!busy&&p?.reviewed&&!$('page-review').checked){p.reviewed=false;invalidate();refresh();}else lock(busy);};
$('approve').onclick=()=>{
 const p=pages[idx];if(busy||!p||!$('page-review').checked)return;
 try{
  p.text=mode==='search'?normalizeReviewedText($('ocr-text').value):'';reviewedBookmarks([$('bookmark').value],1);p.bookmark=$('bookmark').value;p.reviewed=true;invalidate();refresh();status(`Page ${idx+1} reviewed. ${pages.filter(p=>p.reviewed).length}/${pages.length} pages approved.`);
 }catch(e){p.reviewed=false;status(e.message,true);lock(false);}
};
function saveBlob(blob,name){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);}
$('source-review').onchange=()=>lock(busy);$('source-download').onclick=()=>{if(!busy&&mode==='inspect'&&$('source-review').checked&&pages.length)saveBlob(new Blob([pages.map((p,i)=>`--- Source page ${i+1} ---\n${p.text}`).join('\n\n')],{type:'text/plain;charset=utf-8'}),'cleanshare-original-text-layer.txt');};
$('form-title').oninput=invalidate;$('form-labels').oninput=invalidate;
function author(m){
 if(!worker||pending)throw Error('Authoring worker unavailable.');
 return new Promise((resolve,reject)=>{const id=++seq,timer=setTimeout(()=>{stopWorker();prepared=false;},150000);pending={id,resolve,reject,timer};try{worker.postMessage({id,type:'build',...m});}catch(e){stopWorker();}});
}
async function compareRaster(c,p){
 const bmp=await createImageBitmap(p.png);let ref;
 try{
  if(Math.abs(c.width-bmp.width)>1||Math.abs(c.height-bmp.height)>1)throw Error('Generated raster dimensions changed.');
  ref=document.createElement('canvas');ref.width=c.width;ref.height=c.height;const rc=ref.getContext('2d',{alpha:false,willReadFrequently:true});rc.drawImage(bmp,0,0,c.width,c.height);
  const a=c.getContext('2d',{alpha:false,willReadFrequently:true}).getImageData(0,0,c.width,c.height).data,b=rc.getImageData(0,0,c.width,c.height).data;let sum=0,high=0;
  for(let i=0;i<a.length;i+=4){const n=Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2]);sum+=n;if(n>144)high++;}
  if(sum/(c.width*c.height*3)>8||high/(c.width*c.height)>.12)throw Error('Generated copy does not render close enough to reviewed pixels.');
 }finally{bmp.close();if(ref){ref.width=1;ref.height=1;}}
}
async function verifyResult(bytes,ex,g){
 if(!(bytes instanceof Uint8Array)||!bytes.length||bytes.length>PDF_MAX)throw Error('Authored output exceeds independent-verification size limit.');
 const blob=new Blob([bytes],{type:'application/pdf'}),info=await engine.openPdf(blob,mobile());if(g!==generation)throw Error('Canceled.');
 try{
  if(info.pages.length!==ex.count)throw Error('Authored page count changed.');
  const structure=await engine.readAuthoredStructure();
  if(JSON.stringify(structure.bookmarks)!==JSON.stringify(ex.bookmarks))throw Error('Authored bookmark titles or destinations did not verify.');
  const actualFields=structure.formFields.map(f=>({name:f.name,type:f.type})).sort((a,b)=>a.name.localeCompare(b.name)),want=ex.fields.slice().sort((a,b)=>a.name.localeCompare(b.name));
  if(JSON.stringify(actualFields)!==JSON.stringify(want))throw Error('Authored form field names/types did not verify.');
  const views=[];
  for(let i=0;i<info.pages.length;i++){
   if(g!==generation)throw Error('Canceled.');output(`Independently checking output page ${i+1}/${info.pages.length}…`);
   const text=sourceLines(await engine.readTextLayer(i));
   if(ex.mode==='form'){
    if(!matchingText(text).includes(matchingText(ex.title))||ex.labels.some(v=>!matchingText(text).includes(matchingText(v.label))))throw Error('Visible authored labels did not verify.');
   }else{
    if(matchingText(text)!==matchingText(ex.texts[i]??''))throw Error('Generated extractable text does not exactly match the reviewed text.');
    await engine.checkInvisibleText(i,!!ex.texts[i]);
    const p=ex.pages[i],d=info.pages[i];if(Math.abs(p.pointWidth-d.pointWidth)>.01||Math.abs(p.pointHeight-d.pointHeight)>.01)throw Error('Generated page dimensions changed.');
   }
   const c=await engine.renderPdfPage(i,info.pages[i]);try{if(ex.mode!=='form')await compareRaster(c,ex.pages[i]);if(g!==generation)throw Error('Canceled.');
    views.push({png:await canvasPng(c),text,width:c.width,height:c.height});
   }finally{c.width=1;c.height=1;}
  }
  return {blob,views};
 }finally{if(g===generation&&engine.isReady())await engine.closePdf();}
}
function showResult(result,ex){
 out=result.blob;$('result-pages').replaceChildren();for(let i=0;i<result.views.length;i++){
  const view=result.views[i],d=document.createElement('details'),summary=document.createElement('summary'),img=document.createElement('img');d.className='pdf-extras-output-page';d.open=i===0;summary.textContent=`Output page ${i+1} · ${view.width} × ${view.height} px`;img.className='pdf-extras-preview';img.alt=`Verified output preview ${i+1}`;const url=URL.createObjectURL(view.png);outUrls.push(url);img.src=url;d.append(summary,img);
  if(ex.mode==='search'){const pre=document.createElement('pre');pre.className='pdf-extras-copy';pre.textContent=view.text||'(no text on this page)';d.append(pre);}
  $('result-pages').append(d);
 }
 $('report-info').textContent=ex.mode==='form'?`${ex.fields.length} empty interactive field(s) independently verified. No attachments, JavaScript, opening action or field actions found. Preview shows the authored static labels and box outlines; your reader handles widgets.`:`${ex.count} page(s), ${ex.bookmarks.length} bookmark(s). Page dimensions, rendered appearance (bounded pixel-difference check), reviewed extractable text and invisible text-painting operators verified by local PDF parser. No unexpected form fields or active objects detected.`;
 $('final-review').checked=false;$('results').hidden=false;output(`Verified authored PDF ready · ${(out.size/1000).toFixed(1)} KB. Inspect the previews.`);
}
$('build').onclick=async()=>{
 if(busy||!prepared||mode==='inspect')return;const g=generation;lock(true);invalidate();
 try{
  let m,ex;if(mode==='form'){
   const title=validateTitle($('form-title').value),labels=parseFormLabels($('form-labels').value),fields=labels.map((l,i)=>({name:`field_${String(i+1).padStart(2,'0')}`,type:l.type==='check'?'checkbox':'text'}));
   m={mode,title,labels:$('form-labels').value};ex={mode,count:1,title,labels,fields,bookmarks:[]};
  }else{
   if(!pages.length||pages.some(p=>!p.reviewed))throw Error('Review every page.');
   const texts=pages.map(p=>mode==='search'?normalizeReviewedText(p.text):''),bookmarks=reviewedBookmarks(pages.map(p=>p.bookmark),pages.length);
   m={mode,pages:pages.map((p,i)=>({png:p.png,width:p.width,height:p.height,pointWidth:p.pointWidth,pointHeight:p.pointHeight,text:texts[i],bookmark:p.bookmark}))};
   ex={mode,count:pages.length,texts,bookmarks,fields:[],pages:pages.slice()};
  }
  expected=ex;output('Building only reviewed authored content locally…');
  const result=await author(m);if(g!==generation)return;const verified=await verifyResult(result.bytes,ex,g);if(g!==generation)return;showResult(verified,ex);
 }catch(e){if(g===generation){invalidate();if(!engine.isReady()||!worker){prepared=false;stopWorker();ocr.stopOcr();engine.clearEngine();}output(`Output blocked: ${e.message}`,true);}}
 finally{if(g===generation)lock(false);}
};
$('final-review').onchange=()=>lock(busy);$('download').onclick=()=>{if(!busy&&out&&$('final-review').checked)saveBlob(out,mode==='form'?'cleanshare-blank-fillable-form.pdf':mode==='bookmarks'?'cleanshare-bookmarked-raster.pdf':'cleanshare-searchable-ocr.pdf');};
$('clear').onclick=clear;addEventListener('pagehide',clear);modeUi();
