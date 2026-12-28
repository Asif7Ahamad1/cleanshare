import {MAX_FILES,MAX_FILE,MAX_TOTAL,BACKUP_FILES,BACKUP_MAX,MANIFEST_MAX} from './integrity-core.mjs';
const $=id=>document.getElementById(id),modes=['manifest','audit','upload','backup','dashboard'];
let mode='manifest',worker=null,ready=false,busy=false,job=0,timer=null,result=null;
const downloads=new Set();
const files=id=>Array.from($(id).files??[]);
const fmt=n=>Number(n).toLocaleString('en-US')+' bytes';
function status(text,error=false){const s=$('integrity-status');s.textContent=text;s.classList.toggle('error',error);}
function invalidate(){
 result=null;$('integrity-result').hidden=true;$('integrity-empty').hidden=false;
 $('integrity-summary').textContent='';$('integrity-limitation').textContent='';
 $('integrity-table-head').replaceChildren();$('integrity-table-body').replaceChildren();$('integrity-table-wrap').hidden=true;
 $('integrity-accept-output').checked=false;$('integrity-download-review').hidden=true;$('integrity-download').disabled=true;
 for(const u of downloads)URL.revokeObjectURL(u);downloads.clear();
}
function showViews(){
 const verify=$('manifest-action').value==='verify',restore=$('backup-action').value==='restore';
 $('manifest-reference-wrap').hidden=!verify;$('manifest-name-wrap').hidden=verify;
 $('backup-files-wrap').hidden=restore;$('backup-restore-wrap').hidden=!restore;$('backup-name-wrap').hidden=restore;$('backup-confirm-wrap').hidden=restore;
 $('manifest-run').textContent=verify?'Verify selected files':'Hash selected files';
 $('backup-run').textContent=restore?'Authenticate and recover backup':'Create encrypted backup';
 for(const name of modes){$('view-'+name).hidden=name!==mode;$('mode-'+name).setAttribute('aria-pressed',String(mode===name));}
}
function controls(){
 for(const name of modes)$('mode-'+name).disabled=busy;
 for(const control of $('view-'+mode).querySelectorAll('input,select'))control.disabled=busy||!ready;
 const available=ready&&!busy;
 $('manifest-run').disabled=!available||!files('manifest-files').length||($('manifest-action').value==='verify'&&!files('manifest-reference').length);
 $('audit-run').disabled=!available||(!files('audit-folder').length&&!files('audit-files').length);
 $('upload-run').disabled=!available||!files('upload-files').length;
 const restore=$('backup-action').value==='restore';
 $('backup-run').disabled=!available||!(restore?files('backup-source').length:files('backup-files').length)||!$('backup-password').value||!$('backup-reviewed').checked||(!restore&&!$('backup-confirm').value);
 $('release-run').disabled=!available||!files('release-file').length||!$('release-sha').value.trim();
 $('integrity-download').disabled=!result||busy||!!result.recovered&&!$('integrity-accept-output').checked;
}
function stop(){
 job++;clearTimeout(timer);timer=null;worker?.terminate();worker=null;ready=false;busy=false;$('integrity-progress').hidden=true;
}
function arm(message,ms=90000){clearTimeout(timer);timer=setTimeout(()=>{stop();invalidate();status(message,true);controls();},ms);}
function start(){
 stop();const w=worker=new Worker('/assets/integrity-worker.mjs',{type:'module'});
 arm('Local workspace worker could not start. Clear session to retry.',15000);
 w.onmessage=({data:m})=>{
  if(worker!==w||!m)return;
  if(m.type==='ready'){clearTimeout(timer);timer=null;ready=true;status('Ready. Choose files for the selected tool.');controls();return;}
  if(m.id!==job)return;
  if(m.type==='progress'){
   $('integrity-progress').hidden=false;$('integrity-progress').max=Math.max(1,m.total);$('integrity-progress').value=m.done;
   status('Processing file '+(m.index+1)+' of '+m.count+' · '+Math.min(100,Math.floor(m.done/Math.max(1,m.total)*100))+'%');
   arm('Processing stopped or timed out. Clear session and choose fewer files.');return;
  }
  clearTimeout(timer);timer=null;busy=false;$('integrity-progress').hidden=true;
  if(m.type==='error'){invalidate();status(m.message,true);}
  if(m.type==='result'){try{render(m);status('Local processing complete. Review the result.');}catch(e){invalidate();status(e.message,true);}}
  controls();
 };
 w.onerror=()=>{if(worker===w){stop();invalidate();status('Local worker stopped. Clear session to retry.',true);controls();}};
 controls();
}
function resetFields(){
 invalidate();for(const el of document.querySelectorAll('.integrity-controls input')){
  if(el.type==='file'||el.type==='password'||el.type==='text')el.value='';
  if(el.type==='checkbox')el.checked=false;
 }
 $('manifest-action').value='make';$('backup-action').value='make';
 $('upload-each').value='200';$('upload-total').value='1000';$('upload-count').value='10';$('upload-format').value='any';showViews();
}
function clearSession(restart=true){stop();resetFields();status('Session cleared.');if(restart)start();else controls();}
function chooseMode(n){
 if(busy||n===mode)return;
 mode=n;resetFields();showViews();status(ready?'Choose files for the selected tool.':'Preparing local worker…');controls();
}
function table(headers,rows){
 $('integrity-table-head').replaceChildren();$('integrity-table-body').replaceChildren();
 for(const label of headers){const th=document.createElement('th');th.scope='col';th.textContent=label;$('integrity-table-head').append(th);}
 for(const row of rows){const tr=document.createElement('tr');for(const value of row){const td=document.createElement('td');td.textContent=String(value??'');tr.append(td);}$('integrity-table-body').append(tr);}
 $('integrity-table-wrap').hidden=!rows.length;
}
function render(m){
 invalidate();if(!(m.blob instanceof Blob)||!m.blob.size||typeof m.name!=='string'||!m.report)throw Error('Invalid local result.');
 const r=m.report;let summary,limitation,ok=true;
 if(r.schema==='cleanshare-sha256-manifest'){
  summary=r.entries.length+' file(s) hashed';limitation='SHA-256 and file length only. The hash is not a signature, safety check or proof of origin. '+(r.names?'Sanitized names are included.':'Names are omitted.');
  table(['ID','Size','SHA-256',...(r.names?['Sanitized name']:[])],r.entries.map(e=>[e.id,fmt(e.size),e.sha256,...(r.names?[e.name]:[])]));
 }else if(Object.hasOwn(r,'matched')){
  ok=r.ok;summary=r.ok?'All selected files match the reference bytes':'Files do not fully match the reference';limitation=r.comparison;
  table(['Matched','Expected','Selected','Missing','Extra'],[[r.matched,r.expected,r.selected,r.missing,r.extra]]);
 }else if(r.schema==='cleanshare-folder-audit-v1'){
  summary=r.entries.length+' selected file(s) inspected · '+fmt(r.totalBytes);limitation=r.limitations;ok=null;
  table(['ID','Recognized type','Extension','Preflight','Category indicators & limit'],r.entries.map(e=>[e.id,e.label,e.extension,e.status,[...e.categories,e.details].join(' · ')]));
 }else if(r.schema==='cleanshare-upload-limits-v1'){
  ok=r.meets;summary=r.meets?'Meets the entered technical limits':'Does not meet all entered technical limits';limitation=r.limitations+' Count: '+(r.countCheck?'within limit':'exceeds limit')+'; combined '+fmt(r.totalBytes)+' ('+(r.combinedCheck?'within limit':'exceeds limit')+').';
  table(['ID','Size','Recognized type','Format / size','Extension'],r.entries.map(e=>[e.id,fmt(e.size),e.label,e.meets?'Meets per-file limits':'Outside per-file limits',e.extension]));
 }else if(r.kind==='backup'||r.kind==='restore'){
  summary=r.kind==='restore'?'Backup authenticated and ZIP verified':'Encrypted backup created';limitation=r.count+' file(s) · '+fmt(r.bytes)+'. '+(r.kind==='restore'?'Recovered ZIP contains unencrypted original bytes. Review filenames and scan files before opening.':'Keep the encrypted .cse and your password separately. There is no password recovery.');
 }else if(Object.hasOwn(r,'matches')){
  ok=r.matches;summary=r.matches?'Release bytes match the expected SHA-256':'SHA-256 mismatch — do not trust this release';limitation=r.limitation;table(['Measured size','Actual SHA-256'],[[fmt(r.size),r.sha256]]);
 }else throw Error('Unrecognized result.');
 result={blob:m.blob,name:m.name,recovered:m.recovered===true};
 $('integrity-summary').textContent=summary;$('integrity-summary').className='integrity-summary'+(ok===true?' ok':ok===false?' error':'');
 $('integrity-limitation').textContent=limitation;
 $('integrity-download').textContent=r.kind==='backup'?'Download encrypted .cse':r.kind==='restore'?'Download recovered ZIP':r.schema==='cleanshare-sha256-manifest'?'Download SHA-256 manifest':'Download JSON report';
 $('integrity-download-review').hidden=!result.recovered;$('integrity-result').hidden=false;$('integrity-empty').hidden=true;controls();
}
function basicFiles(list,count=MAX_FILES,maxEach=MAX_FILE,maxTotal=MAX_TOTAL,nonempty=false){
 if(!list.length||list.length>count||list.some(f=>f.size>(maxEach)||nonempty&&f.size===0)||list.reduce((n,f)=>n+f.size,0)>maxTotal)throw Error('Selected file count or byte size exceeds this tool’s limits.');
 return list;
}
function run(){
 if(!ready||busy||!worker)return;invalidate();
 let m={id:++job},password='';
 try{
  if(mode==='manifest'){
   const verify=$('manifest-action').value==='verify';
   m={...m,action:verify?'manifest-verify':'manifest-make',files:basicFiles(files('manifest-files')),names:!verify&&$('manifest-names').checked};
   if(verify){m.reference=files('manifest-reference')[0];if(!m.reference||m.reference.size<1||m.reference.size>MANIFEST_MAX)throw Error('Choose a manifest JSON up to 128 KiB.');}
  }else if(mode==='audit'){m={...m,action:'audit',files:basicFiles(files('audit-folder').length?files('audit-folder'):files('audit-files'))};}
  else if(mode==='upload'){
   m={...m,action:'upload',files:basicFiles(files('upload-files')),rules:{maxEach:$('upload-each').valueAsNumber*1000,maxTotal:$('upload-total').valueAsNumber*1000,maxCount:$('upload-count').valueAsNumber,format:$('upload-format').value}};
  }else if(mode==='backup'){
   const restore=$('backup-action').value==='restore';password=$('backup-password').value;
   if(!$('backup-reviewed').checked||!password)throw Error('Review selected files and enter the password.');
   if(!restore&&password!==$('backup-confirm').value)throw Error('Passwords do not match. Re-enter both.');
   m={...m,action:restore?'backup-restore':'backup-make',names:!restore&&$('backup-names').checked,password};
   if(restore){m.file=files('backup-source')[0];if(!m.file)throw Error('Choose a backup .cse file.');}
   else m.files=basicFiles(files('backup-files'),BACKUP_FILES,BACKUP_MAX,BACKUP_MAX,true);
  }else{
   m={...m,action:'release',file:basicFiles(files('release-file'),1)[0],expected:$('release-sha').value.trim()};
  }
  busy=true;controls();status('Processing selected files locally…');$('integrity-progress').hidden=true;
  arm('Processing timed out. Clear session and retry with a smaller selection.');
  worker.postMessage(m);
 }catch(e){clearTimeout(timer);timer=null;busy=false;status(e.message,true);controls();}
 finally{password='';if(Object.hasOwn(m,'password'))m.password='';$('backup-password').value='';$('backup-confirm').value='';controls();}
}
for(const name of modes)$('mode-'+name).onclick=()=>chooseMode(name);
for(const id of ['manifest-run','audit-run','upload-run','backup-run','release-run'])$(id).onclick=run;
for(const el of document.querySelectorAll('.integrity-controls input,.integrity-controls select')){
 el.addEventListener(el.type==='file'||el.type==='checkbox'||el.tagName==='SELECT'?'change':'input',()=>{
  if(busy)return;
  if(el.id==='audit-folder')$('audit-files').value='';
  if(el.id==='audit-files')$('audit-folder').value='';
  if(el.id==='backup-action'){$('backup-password').value='';$('backup-confirm').value='';$('backup-reviewed').checked=false;$('backup-files').value='';$('backup-source').value='';}
  if(el.id==='backup-files'||el.id==='backup-source'){$('backup-reviewed').checked=false;$('backup-password').value='';$('backup-confirm').value='';}
  invalidate();showViews();controls();status('Selection or settings changed. Run the check again.');
 });
}
$('integrity-accept-output').onchange=controls;
$('integrity-download').onclick=()=>{
 if(!result||busy||result.recovered&&!$('integrity-accept-output').checked)return;
 const url=URL.createObjectURL(result.blob),a=document.createElement('a');downloads.add(url);a.href=url;a.download=result.name;a.click();setTimeout(()=>{URL.revokeObjectURL(url);downloads.delete(url);},2000);
};
$('integrity-clear').onclick=()=>clearSession();
window.addEventListener('pagehide',()=>clearSession(false));window.addEventListener('pageshow',e=>{if(e.persisted){resetFields();start();}});
showViews();start();
