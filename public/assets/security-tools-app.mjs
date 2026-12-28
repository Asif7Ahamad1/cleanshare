import {installPasswordGenerator} from './password-generator.mjs';
import {MAX_SECURITY_FILE,MAX_ENVELOPE_FILE,inspectFile,digestFile,compareHash,encryptFile,decryptFile,makeReceipt,unlockedDownloadName,lockSelectionMode} from './security-tools-core.mjs';

const $=s=>document.getElementById('security-'+s);
const fileInput=$('file'), drop=$('drop'), password=$('password'), confirm=$('confirm');
let selected=null, report=null, digest=null, outputUrl=null, generation=0, busy=false, mode='encrypt';
const receiptUrls=new Set();
const passwordGenerator=installPasswordGenerator({container:$('generator'),password,repeat:confirm,available:()=>mode==='encrypt'&&!busy});
const cryptoReady=!!(globalThis.crypto?.subtle&&globalThis.crypto?.getRandomValues);
const status=(el,message,kind='')=>{el.textContent=message;el.classList.toggle('error',kind==='error');el.classList.toggle('ok',kind==='ok')};
const setText=(s,t)=>{$(s).textContent=t};
const labels={match:'Matches signature',mismatch:'Mismatch — review',ambiguous:'Compatible family only',missing:'No extension',unknown:'Not established',passed:'Preflight passed',rejected:'Preflight rejected','not checked':'Not checked'};
const humanSize=n=>n===null?'Unknown':n.toLocaleString('en-US')+' bytes';
function stateText(el,state){el.textContent=labels[state]||state;el.className='security-state-'+state.replace(/\s+/g,'-')}
function showPills(el,items){el.replaceChildren();for(const item of items){const li=document.createElement('li');li.textContent=item;el.append(li)}}
function revokeOutput(){
 if(outputUrl){URL.revokeObjectURL(outputUrl);outputUrl=null;}
 $('output').removeAttribute('href');$('output').removeAttribute('download');$('output-wrap').hidden=true;setText('recovered-name','');
}
function syncControls(){
 const isEnvelope=report?.signature.kind==='cse',canLock=!!selected&&!isEnvelope&&selected.size<=MAX_SECURITY_FILE,canUnlock=!!selected&&isEnvelope&&report?.structure.status==='passed'&&selected.size<=MAX_ENVELOPE_FILE;
 fileInput.disabled=busy;
 $('compare').disabled=busy||!digest;
 $('copy').disabled=busy||!digest;
 $('protect').disabled=busy||!cryptoReady||!password.value||(mode==='encrypt'?!canLock:!canUnlock);
 $('encrypt-mode').disabled=busy;$('decrypt-mode').disabled=busy;
 password.disabled=busy;confirm.disabled=busy;
 $('receipt').disabled=busy||!report;
 $('include-hash').disabled=!digest;
 if(!digest)$('include-hash').checked=false;passwordGenerator.update();
}
function resetFields(){
 selected=null;report=null;digest=null;revokeOutput();
 for(const url of receiptUrls)URL.revokeObjectURL(url);receiptUrls.clear();
 for(const id of ['name','size','type','extension','extension-detail','structure','structure-detail','origin'])setText(id,'');
 $('categories').replaceChildren();$('clues').replaceChildren();$('categories-wrap').hidden=true;
 $('selected').hidden=true;setText('selected-name','');setText('selected-size','');$('report').hidden=true;$('digest').value='';$('expected').value='';password.value='';confirm.value='';passwordGenerator.hide();
 for(const id of ['check-visible','check-meta','check-recipient','include-hash'])$(id).checked=false;
 status($('compare-result'),'A match means the bytes match the hash; it does not prove sender identity or safety.');
 status($('crypto-status'),'Choose a file and enter a password.');
}
function clearSession(){
 generation++;resetFields();fileInput.value='';changeMode('encrypt',true);
 status($('status'),busy?'Session cleared. Finishing the previous local operation…':'Session cleared. Choose another file.');
 syncControls();
}
function unlock(token){
 busy=false;syncControls();
 if(token!==generation&&$('status').textContent==='Session cleared. Finishing the previous local operation…')status($('status'),'Session cleared. Choose another file.');
}
function renderReport(r){
 $('report').hidden=false;setText('name',r.filename);setText('size',humanSize(r.size));setText('type',r.signature.label);
 stateText($('extension'),r.extension.status);setText('extension-detail',r.extension.message);
 stateText($('structure'),r.structure.status);setText('structure-detail',r.structure.message);
 showPills($('categories'),r.structure.categories);$('categories-wrap').hidden=!r.structure.categories.length;
 setText('origin',r.authenticity.status);showPills($('clues'),r.authenticity.clues);
}
async function selectFile(f){
 if(busy)return;
 generation++;const token=generation;resetFields();
 if(!f){fileInput.value='';syncControls();return}
 if(f.size>MAX_ENVELOPE_FILE){fileInput.value='';status($('status'),'This workspace supports files up to 32 MiB plus encrypted-envelope overhead.','error');syncControls();return}
 selected=f;busy=true;syncControls();status($('status'),'Checking the selected file locally…');
 try{
  const r=await inspectFile(f);
  if(token!==generation)return;
  report=r;renderReport(r);$('selected').hidden=false;setText('selected-name',r.filename);setText('selected-size',humanSize(r.size));
  const next=lockSelectionMode(mode,r);if(next!==mode)changeMode(next,true);else updateModeStatus();
  
  if(cryptoReady){
   const computed=await digestFile(f);if(token!==generation)return;digest=computed;
   $('digest').value=digest;
   status($('status'),mode==='decrypt'?(r.signature.kind==='cse'&&r.structure.status==='passed'?'Locked file ready. Enter the original password.':'Choose a valid locked .cse file.'):'File ready. Create a password to lock it.',mode==='decrypt'&&(r.signature.kind!=='cse'||r.structure.status!=='passed')?'error':'ok');
  }else status($('status'),'Inspection complete; Web Crypto is unavailable for hashing or encryption. Use HTTPS or the local launcher.','error');
 }catch(e){if(token===generation){digest=null;status($('status'),e?.message||'Unable to inspect or hash this file.','error')}}
 finally{unlock(token)}
}
function updateModeStatus(){
 if(mode==='decrypt'&&report?.signature.kind!=='cse'&&selected)status($('crypto-status'),'Choose a valid CleanShare locked (.cse) file, or switch to Lock a file.','error');
 else if(mode==='decrypt'&&report?.structure.status==='rejected')status($('crypto-status'),'The locked file is damaged or unsupported. No output can be produced.','error');
 else if(mode==='encrypt'&&report?.signature.kind==='cse')status($('crypto-status'),'This file is already locked. Use Unlock a file instead.','error');
 else status($('crypto-status'),mode==='encrypt'?'Choose a file and enter a password.':'Choose the locked .cse file and enter the original password.');
}
function changeMode(next,internal=false){
 if(busy&&!internal)return;mode=next;revokeOutput();password.value='';confirm.value='';passwordGenerator.hide();
 $('encrypt-mode').setAttribute('aria-pressed',String(next==='encrypt'));
 $('decrypt-mode').setAttribute('aria-pressed',String(next==='decrypt'));
 $('confirm-wrap').hidden=next==='decrypt';
 $('protect').textContent=next==='encrypt'?'Lock file':'Unlock file';
 setText('mode-eyebrow',next==='encrypt'?'01 / LOCK YOUR FILE':'01 / UNLOCK A RECEIVED FILE');
 setText('mode-heading',next==='encrypt'?'Choose your original file':'Choose your locked file');
 setText('mode-description',next==='encrypt'?'Photo, PDF or another file up to 32 MiB.':'Select the .cse file you received. The original password is required.');
 setText('drop-title',next==='encrypt'?'Choose or drop a file':'Choose or drop a locked .cse file');
 setText('password-label',next==='encrypt'?'Create a password':'Enter the original password');
 password.placeholder=next==='encrypt'?'At least 12 characters':'Same password used to lock the file';
 password.autocomplete=next==='encrypt'?'new-password':'off';
 setText('password-hint',next==='encrypt'?'Use a long, unique passphrase. CleanShare cannot recover a forgotten password.':'The password is case-sensitive. If it is incorrect, no file will be produced.');
 updateModeStatus();syncControls();
}
function installDownload(bytes,name){
 revokeOutput();
 let data;try{data=new Blob([bytes],{type:'application/octet-stream'})}finally{bytes.fill(0)}outputUrl=URL.createObjectURL(data);
 $('output').href=outputUrl;$('output').download=name;$('output-wrap').hidden=false;
}
async function protect(){
 if(busy||!selected||!cryptoReady||$('protect').disabled)return;
 revokeOutput();let pw=password.value,repeat=confirm.value;
 if(mode==='encrypt'&&pw!==repeat){password.value='';confirm.value='';pw='';repeat='';status($('crypto-status'),'Passwords do not match. Enter them again.','error');return}
 if(!pw){status($('crypto-status'),'Enter a password.','error');return}
 password.value='';confirm.value='';repeat='';const token=generation,f=selected,current=mode;busy=true;syncControls();
 status($('crypto-status'),current==='encrypt'?'Encrypting locally…':'Validating envelope and authenticating ciphertext locally…');
 try{
  if(current==='encrypt'){
   const bytes=await encryptFile(f,pw);if(token!==generation){bytes.fill(0);return}
   installDownload(bytes,'cleanshare-locked.cse');$('output').textContent='Download locked file (.cse)';setText('output-help','Send this locked copy, not the original. Give the recipient the password separately.');
   status($('crypto-status'),'Encrypted successfully. Save the .cse file; remember your password.','ok');
  }else{
   const recovered=await decryptFile(f,pw);if(token!==generation){recovered.bytes.fill(0);return}
   const outputName=unlockedDownloadName(recovered.bytes);installDownload(recovered.bytes,outputName);
   setText('recovered-name','Authenticated display-safe original name: '+recovered.filename);
   $('output').textContent=outputName.endsWith('.bin')?'Download unlocked file (.bin)':'Download unlocked image';setText('output-help',outputName.endsWith('.bin')?'Original bytes restored. Rename the neutral .bin file deliberately to its authenticated original name only if you trust the sender. Never open unexpected files.':'Original image bytes restored unchanged, with the verified JPEG/PNG extension. Only open files from trusted senders.');
   status($('crypto-status'),'Authentication passed. Output bytes are restored; their safety and origin remain unverified.','ok');
  }
 }catch(e){if(token===generation){revokeOutput();status($('crypto-status'),e?.message||'Local cryptographic operation failed.','error')}}
 finally{pw='';unlock(token)}
}
function downloadReceipt(){
 if(!report||busy)return;
 try{
  const receipt=makeReceipt(report,{reviewedVisible:$('check-visible').checked,reviewedMetadata:$('check-meta').checked,reviewedRecipient:$('check-recipient').checked,includeDigest:$('include-hash').checked},digest);
  const url=URL.createObjectURL(new Blob([JSON.stringify(receipt,null,2)],{type:'application/json'}));
  receiptUrls.add(url);const a=document.createElement('a');a.href=url;a.download='cleanshare-checklist.json';a.click();setTimeout(()=>{URL.revokeObjectURL(url);receiptUrls.delete(url)},1000);
 }catch(e){status($('status'),e?.message||'Unable to generate local receipt.','error')}
}
fileInput.addEventListener('change',()=>selectFile(fileInput.files[0]));
drop.addEventListener('dragover',e=>{e.preventDefault();if(!busy)drop.classList.add('drag')});
drop.addEventListener('dragleave',()=>drop.classList.remove('drag'));
drop.addEventListener('drop',e=>{
 e.preventDefault();drop.classList.remove('drag');
 if(e.dataTransfer.files.length!==1){clearSession();status($('status'),'Drop exactly one file. Previous selection cleared.','error');return}
 if(busy)return;
 fileInput.value='';selectFile(e.dataTransfer.files[0]);
});
$('clear').addEventListener('click',clearSession);
$('encrypt-mode').addEventListener('click',()=>changeMode('encrypt'));$('decrypt-mode').addEventListener('click',()=>changeMode('decrypt'));
$('protect').addEventListener('click',protect);password.addEventListener('input',syncControls);confirm.addEventListener('input',syncControls);
$('compare').addEventListener('click',()=>{try{const match=compareHash(digest,$('expected').value);status($('compare-result'),match?'Hash match: the file bytes match the expected SHA-256. This is not a safety or identity check.':'Hash mismatch: the file bytes do not match the expected SHA-256.',''+(match?'ok':'error'))}catch(e){status($('compare-result'),e.message,'error')}});
$('expected').addEventListener('input',()=>status($('compare-result'),'Compare the entered hash with the calculated hash.'));
$('copy').addEventListener('click',async()=>{const token=generation;try{await navigator.clipboard.writeText(digest);if(token===generation)status($('compare-result'),'SHA-256 copied to the clipboard.','ok')}catch{if(token===generation){$('digest').select();status($('compare-result'),'Clipboard unavailable; select and copy the hash manually.')}}});
$('receipt').addEventListener('click',downloadReceipt);
// Clear both on leaving and on history restoration. The latter also clears any
// form values restored by the browser after pagehide or a history reload.
window.addEventListener('pagehide',clearSession);
window.addEventListener('pageshow',e=>{
 if(e.persisted||performance.getEntriesByType('navigation')[0]?.type==='back_forward')clearSession();
});
resetFields();fileInput.value='';changeMode('encrypt');syncControls();
