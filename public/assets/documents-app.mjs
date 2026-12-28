import {prepareEngine,openPdf,renderPdfPage,clearEngine,isReady as pdfReady} from './pdf-engine.mjs';
import {prepareOcr,recognizeText,isOcrReady,stopOcr} from './documents-ocr.mjs';
const $=id=>document.getElementById(id),mobile=matchMedia('(max-width: 768px), (pointer: coarse)').matches;
const modes=['ocr','qr','office','csv'];
let mode='ocr',worker=null,workerReady=false,pending=null,workerTimer=null,seq=0,gen=0,busy=false;
let qrUrl=null,qrBlob=null,officeReport=null,csvBlob=null,csvReady=false;
function status(message){$('status').textContent=message;}
function setText(id,message){$(id).textContent=message;}
function canOcr(){return isOcrReady()&&($('ocr-source').value==='image'||pdfReady());}
function controls(){
 for(const n of modes){const b=$('mode-'+n);b.setAttribute('aria-pressed',String(n===mode));b.classList.toggle('selected',n===mode);b.disabled=busy;$('view-'+n).hidden=n!==mode;}
 const available=workerReady&&!busy;
 $('ocr-source').disabled=busy;$('ocr-prepare').disabled=!available||canOcr();
 $('ocr-file').disabled=!available||!canOcr();$('ocr-run').disabled=$('ocr-file').disabled||!$('ocr-file').files.length;
 $('ocr-copy').disabled=!$('ocr-output').value.length||busy;$('ocr-download').disabled=$('ocr-copy').disabled;
 $('qr-file').disabled=!available;$('qr-read').disabled=!available||!$('qr-file').files.length;
 $('qr-input').disabled=busy;$('qr-generate').disabled=!available||!$('qr-input').value.length;$('qr-download').disabled=!qrBlob||busy;
 $('office-file').disabled=!available;$('office-run').disabled=!available||!$('office-file').files.length;$('office-download').disabled=!officeReport||busy;
 $('csv-file').disabled=!available;$('csv-load').disabled=!available||!$('csv-file').files.length;
 $('csv-all').disabled=!available||!csvReady;$('csv-none').disabled=$('csv-all').disabled;
 for(const cb of $('csv-columns').querySelectorAll('input'))cb.disabled=busy;
 $('csv-export').disabled=!available||!csvReady||!$('csv-columns').querySelector('input:checked');$('csv-download').disabled=!csvBlob||busy;
}
function releaseQr(){if(qrUrl)URL.revokeObjectURL(qrUrl);qrUrl=null;qrBlob=null;$('qr-image').removeAttribute('src');$('qr-result').hidden=true;}
function clearCsv(){csvBlob=null;csvReady=false;$('csv-columns').replaceChildren();setText('csv-summary','Choose a CSV first.');setText('csv-result','Retained cells can still contain private information. Review before sharing.');}
function clearOffice(){officeReport=null;$('office-list').replaceChildren();setText('office-summary','Choose a supported document.');}
function clearVisible(){
 for(const id of ['ocr-file','ocr-output','qr-file','qr-input','qr-output','office-file','csv-file'])$(id).value='';
 releaseQr();clearCsv();clearOffice();setText('qr-kind','No payload yet.');controls();
}
function shutdownWorker(){
 clearTimeout(workerTimer);workerTimer=null;worker?.terminate();worker=null;workerReady=false;
 if(pending){const p=pending;pending=null;clearTimeout(p.timer);p.reject(Error('Document operation canceled.'));}
}
function init(){
 shutdownWorker();
 const instance=new Worker('/assets/documents-worker.mjs',{type:'module'});worker=instance;
 workerTimer=setTimeout(()=>{if(worker===instance){shutdownWorker();status('Document worker could not start. Reload the page.');controls();}},20000);
 instance.onmessage=({data:m})=>{
  if(worker!==instance||!m)return;
  if(m.ready){clearTimeout(workerTimer);workerTimer=null;workerReady=true;if(!busy){status('Ready. Choose a document tool.');controls();}return;}
  if(!pending||m.id!==pending.id)return;
  const p=pending;pending=null;clearTimeout(p.timer);if(m.error)p.reject(Error(m.error));else p.resolve(m.result);
 };
 instance.onerror=()=>{if(worker===instance){shutdownWorker();status('Document worker stopped. Clear the session or reload.');controls();}};
 controls();
}
function request(type,extra={}){
 if(!workerReady||pending||!worker)throw Error('Document worker not ready.');
 return new Promise((resolve,reject)=>{
  const id=++seq,timer=setTimeout(()=>{shutdownWorker();status('Document processing timed out. Clear the session to retry.');controls();},60000);
  pending={id,timer,resolve,reject};
  try{worker.postMessage({type,id,mobile,...extra});}catch{shutdownWorker();}
 });
}
function resetWorkerRows(){
 // If idle, clear retained rows without re-fetching any assets. Reset is serialized
 // with user operations and request() before the UI becomes ready again.
 if(workerReady&&!pending){busy=true;controls();const g=gen;request('reset').catch(()=>{}).finally(()=>{if(g===gen){busy=false;controls();}});}
}
function clearAll(){
 const wasBusy=busy||!!pending;gen++;busy=false;stopOcr();clearEngine();clearVisible();
 if(wasBusy||!workerReady)init();else resetWorkerRows();
 status('Session cleared. Select a tool.');controls();
}
function switchMode(n){
 if(busy||n===mode)return;gen++;mode=n;stopOcr();clearEngine();clearVisible();resetWorkerRows();
 status(workerReady?'Ready. Choose a file or prepare the tool.':'Loading local workspace…');controls();
}
function download(blob,name){if(!(blob instanceof Blob))return;const u=URL.createObjectURL(blob);const a=document.createElement('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);}
async function perform(label,fn){
 if(busy||!workerReady)return;
 busy=true;controls();const g=gen;status(label);
 try{await fn(g);}
 catch(e){if(g===gen)status(e?.message??'Document processing failed.');}
 finally{if(g===gen){busy=false;controls();}}
}
const file=id=>$(id).files[0];
for(const n of modes)$('mode-'+n).addEventListener('click',()=>switchMode(n));
$('clear').addEventListener('click',clearAll);
$('ocr-source').addEventListener('change',()=>{
 gen++;stopOcr();clearEngine();$('ocr-file').value='';$('ocr-output').value='';
 $('ocr-file').accept=$('ocr-source').value==='pdf'?'.pdf,application/pdf':'.jpg,.jpeg,.png,image/jpeg,image/png';
 status('Prepare the local OCR workspace for the chosen source type.');controls();
});
$('ocr-prepare').addEventListener('click',()=>perform('Preparing local English + Hindi OCR…',async g=>{
 try{await prepareOcr();if(g!==gen)return;if($('ocr-source').value==='pdf'){status('Preparing restricted PDF renderer…');await prepareEngine();}if(g===gen)status('Ready. Choose a file and extract text.');}
 catch(e){if(g===gen){stopOcr();clearEngine();}throw e;}
}));
$('ocr-file').addEventListener('change',()=>{$('ocr-output').value='';controls();});
$('ocr-run').addEventListener('click',()=>perform('Extracting text locally…',async g=>{
 $('ocr-output').value='';
 const f=file('ocr-file');if(!f)throw Error('Choose a source file first.');
 const pdf=$('ocr-source').value==='pdf';let text='';
 if(pdf){
  try{
   const doc=await openPdf(f,mobile);if(g!==gen)return;
   const parts=[];let length=0;
   for(let i=0;i<doc.pages.length;i++){
    status('Reading PDF page '+(i+1)+' of '+doc.pages.length+'…');
    const canvas=await renderPdfPage(i,doc.pages[i]);if(g!==gen){canvas.width=canvas.height=1;return;}
    let blob;
    try{blob=await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('Cannot encode PDF page.')),'image/png'));}
    finally{canvas.width=canvas.height=1;}
    if(g!==gen)return;const result=await recognizeText(blob);if(g!==gen)return;
    length+=result.length+32;if(length>200000)throw Error('Extracted text exceeds 200,000 characters; split PDF.');
    parts.push('--- Page '+(i+1)+' ---\n'+result);
   }
   text=parts.join('\n\n');
  }finally{if(g===gen){clearEngine();$('ocr-file').value='';}}
 }else{
  const {blob}=await request('image-raster',{file:f});if(g!==gen)return;text=await recognizeText(blob);
 }
 if(g!==gen)return;$('ocr-output').value=text;
 status(text.trim()?'Text extraction complete. Review accuracy and sensitive text before copying.':'No readable text recognized. Try a clearer scan.');
}));
$('ocr-copy').addEventListener('click',async()=>{const value=$('ocr-output').value;if(!value)return;try{await navigator.clipboard.writeText(value);status('Text copied to clipboard.');}catch{$('ocr-output').focus();$('ocr-output').select();status('Text selected. Press Ctrl+C or use your device copy command.');}});
$('ocr-download').addEventListener('click',()=>{if($('ocr-output').value)download(new Blob([$ ('ocr-output').value],{type:'text/plain;charset=utf-8'}),'cleanshare-extracted-text.txt');});
$('qr-file').addEventListener('change',()=>{$('qr-output').value='';setText('qr-kind','No payload yet.');controls();});
$('qr-read').addEventListener('click',()=>perform('Reading QR locally…',async g=>{
 $('qr-output').value='';setText('qr-kind','No payload yet.');
 const {payload,kind}=await request('qr-inspect',{file:file('qr-file')});if(g!==gen)return;
 $('qr-output').value=payload;setText('qr-kind',kind+' · not an authenticity or safety verdict.');status('QR decoded. Payload is inert text; no link opened.');
}));
$('qr-input').addEventListener('input',()=>{releaseQr();controls();});
$('qr-generate').addEventListener('click',()=>perform('Generating and verifying QR…',async g=>{
 releaseQr();const {blob,width,verified}=await request('qr-generate',{text:$('qr-input').value});if(g!==gen)return;
 if(!verified)throw Error('QR verification failed.');qrBlob=blob;qrUrl=URL.createObjectURL(blob);
 $('qr-image').src=qrUrl;$('qr-result').hidden=false;setText('qr-verified','Locally decoded and matched · '+width+' × '+width+' px');status('QR generated and verified locally.');
}));
$('qr-download').addEventListener('click',()=>download(qrBlob,'cleanshare-qr.png'));
$('office-file').addEventListener('change',()=>{clearOffice();controls();});
$('office-run').addEventListener('click',()=>perform('Inspecting bounded OOXML structure…',async g=>{
 clearOffice();const report=await request('office',{file:file('office-file')});if(g!==gen)return;
 officeReport=report;setText('office-summary',report.kind+' · '+report.entryCount+' ZIP entries · '+report.xmlCount+' XML parts inspected');
 const categories=report.categories.length?report.categories:['No listed indicators found (not a safety guarantee).'];
 for(const s of categories){const li=document.createElement('li');li.textContent=s;$('office-list').append(li);}
 status('Office inspection complete. Only possible categories are reported.');
}));
$('office-download').addEventListener('click',()=>{if(officeReport)download(new Blob([JSON.stringify(officeReport,null,2)],{type:'application/json'}),'cleanshare-office-report.json');});
$('csv-file').addEventListener('change',()=>{clearCsv();controls();});
$('csv-load').addEventListener('click',()=>perform('Reading CSV columns locally…',async g=>{
 clearCsv();const info=await request('csv-parse',{file:file('csv-file')});if(g!==gen)return;
 csvReady=true;setText('csv-summary',info.headers.length+' columns · '+info.rows+' data rows. Uncheck columns to remove.');
 for(const {index,label} of info.headers){
  const row=document.createElement('label'),input=document.createElement('input'),span=document.createElement('span');
  input.type='checkbox';input.value=String(index);input.checked=true;span.textContent=(index+1)+'. '+(label||'(empty header)');
  input.addEventListener('change',()=>{csvBlob=null;setText('csv-result','Selection changed. Build a new copy.');controls();});
  row.append(input,span);$('csv-columns').append(row);
 }
 status('Columns loaded. Uncheck sensitive columns and build your copy.');
}));
for(const [id,check] of [['csv-all',true],['csv-none',false]])$(id).addEventListener('click',()=>{
 for(const cb of $('csv-columns').querySelectorAll('input'))cb.checked=check;csvBlob=null;setText('csv-result','Selection changed. Build a new copy.');controls();
});
$('csv-export').addEventListener('click',()=>perform('Building hardened CSV…',async g=>{
 csvBlob=null;const columns=[...$('csv-columns').querySelectorAll('input:checked')].map(cb=>Number(cb.value));
 const result=await request('csv-export',{columns});if(g!==gen)return;csvBlob=result.blob;
 setText('csv-result',result.rows+' rows · '+result.columns+' retained columns · '+result.formulas+' formula-like cells prefixed with apostrophe. Review retained data.');
 status('New CSV prepared; original unchanged.');
}));
$('csv-download').addEventListener('click',()=>download(csvBlob,'cleanshare-cleaned.csv'));
window.addEventListener('pagehide',()=>{
 gen++;busy=false;stopOcr();clearEngine();shutdownWorker();clearVisible();
 status('Session cleared. Reloading local workspace may be required.');
});
window.addEventListener('pageshow',e=>{if(e.persisted){status('Restoring empty local workspace…');init();}});
init();
