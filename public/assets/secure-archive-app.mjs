import {archiveEntries,MAX_ZIP_BYTES} from './secure-archive-core.mjs';
import {installPasswordGenerator} from './password-generator.mjs';
const $=id=>document.getElementById(id);
let worker=null,ready=false,busy=false,files=[],plan=[],url=null,seq=0,timer=null;
const generator=installPasswordGenerator({container:$('archive-generator'),password:$('password'),repeat:$('confirm'),available:()=>ready&&!busy&&plan.length>0});
function status(s,isError=false){$('status').textContent=s;$('status').classList.toggle('error',isError);}
function revoke(){if(url)URL.revokeObjectURL(url);url=null;$('download').removeAttribute('href');$('output-size').textContent='';$('output').hidden=true;}
function controls(){const active=ready&&!busy&&plan.length>0;$('files').disabled=!ready||busy;$('password').disabled=!active;$('confirm').disabled=!active;$('review').disabled=!active;$('protect').disabled=!active||!$('password').value||!$('confirm').value||!$('review').checked;generator.update();}
function reset(){files=[];plan=[];revoke();clearTimeout(timer);$('files').value='';$('entry-list').replaceChildren();$('selected').hidden=true;$('total').textContent='';$('password').value='';$('confirm').value='';generator.hide();$('review').checked=false;controls();}
function abort(message){worker?.terminate();worker=null;ready=false;busy=false;reset();status(message,true);}
function prepare(){
 worker?.terminate();ready=false;busy=true;reset();status('Preparing local AES archive workspace…');
 try{if(!globalThis.crypto?.subtle||!crypto.getRandomValues)throw Error('Use a recent secure browser.');const w=worker=new Worker('/assets/secure-archive-worker.mjs',{type:'module'});
  timer=setTimeout(()=>{if(worker===w)abort('Archive workspace could not be prepared. Clear session to retry.');},20000);
  w.onmessage=({data:m})=>{
   if(worker!==w)return;
   if(m.type==='ready'){clearTimeout(timer);ready=true;busy=false;status('Ready. Choose local files.');controls();return;}
   if(m.id!==seq||!busy)return;clearTimeout(timer);busy=false;
   if(m.type==='done'&&m.blob instanceof Blob&&m.blob.size>0&&m.blob.size<=MAX_ZIP_BYTES){revoke();url=URL.createObjectURL(m.blob);$('download').href=url;$('output-size').textContent=m.blob.size.toLocaleString('en-US')+' bytes · '+plan.length+' encrypted entries';$('output').hidden=false;status('Protected ZIP verified. Download and share it.');}
   else{revoke();status(m.message||'No verified archive produced.',true);}controls();
  };
  w.onerror=()=>{if(worker===w)abort('Archive workspace failed. Clear session to retry.');};
 }catch(e){abort(e.message);}
}
function select(list){
 if(!ready||busy){if(busy)abort('Selection changed during processing. Clear session to retry.');return;}
 const candidates=Array.from(list);reset();
 try{const p=archiveEntries(candidates);if(candidates.some(f=>!(f instanceof Blob)))throw Error('Select local files.');files=candidates;plan=p;
  for(const e of plan){const li=document.createElement('li'),n=document.createElement('strong'),s=document.createElement('span');n.textContent=e.name;s.textContent=e.size.toLocaleString('en-US')+' bytes';li.append(n,s);$('entry-list').append(li);}
  $('total').textContent=plan.reduce((sum,e)=>sum+e.size,0).toLocaleString('en-US')+' total original bytes';$('selected').hidden=false;status('Files ready. Review their visible archive names.');controls();
 }catch(e){status(e.message,true);controls();}
}
$('files').onchange=e=>select(e.target.files);$('drop').ondragover=e=>{e.preventDefault();if(!busy)$('drop').classList.add('drag');};$('drop').ondragleave=()=>$('drop').classList.remove('drag');$('drop').ondrop=e=>{e.preventDefault();$('drop').classList.remove('drag');select(e.dataTransfer.files);};
for(const id of ['password','confirm','review'])$(id).oninput=()=>{revoke();controls();};
$('protect').onclick=()=>{
 if(!ready||busy||$('protect').disabled)return;
 let p=$('password').value,r=$('confirm').value;
 if(p!==r){status('Passwords do not match.',true);return;}
 if(p.length<16||p.length>100||!/^[\x21-\x7e][\x20-\x7e]*[\x21-\x7e]$/.test(p)){status('Use 16–100 printable characters, without leading or trailing spaces.',true);return;}
 $('password').value='';$('confirm').value='';generator.hide();revoke();busy=true;controls();
 const id=++seq;status('Creating and verifying AES-256 encrypted ZIP…');timer=setTimeout(()=>{if(id===seq&&busy)abort('Archive creation timed out. Clear session and try fewer files.');},180000);
 worker.postMessage({type:'protect',id,files,password:p,repeat:r});p='';r='';
};
$('clear').onclick=prepare;
window.addEventListener('pagehide',()=>{worker?.terminate();worker=null;ready=false;busy=false;reset();});
window.addEventListener('pageshow',e=>{if(e.persisted||performance.getEntriesByType('navigation')[0]?.type==='back_forward')prepare();});
prepare();
