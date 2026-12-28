import {listVisibleSheets,worksheetRows} from './text-tools-excel.mjs';
import {scanText,redactText,categoryReport,lineDiff,inspectLink,readEml,extractFields,parseTable,tableCsv,reviewedHtml} from './text-tools-core.mjs';
import {parseCsv} from './documents-core.mjs';
import {encryptText,decryptText} from './text-tools-locker.mjs';
const $=id=>document.getElementById(id),modes=['redact','code','diff','table','inspect','reader','locker'];
let excelBytes=null,excelSheets=[];
let mode='redact',generation=0,busy=false,lockStates=[],matches=[],redactBuilt=null,codeReport=null,tableOutput=null,fieldOutput=null,emailReport=null,htmlOutput=null,lockerOutput=null,lockerName='';
const status=s=>$('status').textContent=s,set=(id,s)=>$(id).textContent=s;
function item(parent,text,cls=''){const d=document.createElement('div');d.className='text-item'+(cls?' '+cls:'');d.textContent=text;parent.append(d);return d;}
function download(data,name,type){const url=URL.createObjectURL(new Blob([data],{type})),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),500);}
const saveJson=(obj,name)=>download(JSON.stringify(obj,null,2),name,'application/json');
function literals(id){const raw=$(id).value;if(!raw)return [];return raw.split(/\r?\n/).filter(x=>x.length);}
function selection(){return [...$('redact-findings').querySelectorAll('input:checked')].map(x=>+x.value);}
function resetPreview(){redactBuilt=null;$('redact-output').value='';$('redact-reviewed').checked=false;$('redact-reviewed').disabled=true;$('redact-download').disabled=$('redact-report').disabled=true;}
function invalidateRedact(){delete $('redact-findings').dataset.scanned;matches=[];$('redact-findings').replaceChildren();set('redact-summary','Scan text to see categories and positions.');$('redact-preview').disabled=true;resetPreview();}
function invalidateCode(){codeReport=null;$('code-findings').replaceChildren();set('code-summary','Choose files first.');$('code-report').disabled=true;}
function invalidateDiff(){$('diff-output').replaceChildren();set('diff-summary','Line insertions and removals appear below.');}
function invalidateTable(){tableOutput=null;$('table-preview').replaceChildren();set('table-summary','Build a preview first.');$('table-reviewed').checked=false;$('table-reviewed').disabled=true;$('table-download').disabled=true;}
function invalidateFields(){fieldOutput=null;$('fields-output').replaceChildren();$('fields-reviewed').checked=false;$('fields-reviewed').disabled=true;$('fields-download').disabled=true;}
function invalidateEmail(){emailReport=null;set('email-summary','');$('email-flags').replaceChildren();$('email-report').disabled=true;}
function invalidateLink(){set('link-host','');$('link-flags').replaceChildren();}
function invalidateReader(){htmlOutput=null;$('reader-preview').replaceChildren();$('reader-reviewed').checked=false;$('reader-reviewed').disabled=true;$('reader-download').disabled=true;}
function invalidateLocker(){lockerOutput=null;$('locker-output').value='';$('locker-download').disabled=true;}
function clearControls(){
 generation++;
 if(busy){for(const [el,disabled] of lockStates)el.disabled=disabled;lockStates=[];busy=false;}
 for(const el of document.querySelectorAll('main textarea,main input:not([type=checkbox])')){if(el.type==='file')el.value='';else el.value='';}
 $('reader-title').value='Reviewed text';$('locker-mode').value='encrypt';$('locker-confirm-label').hidden=false;
 $('table-delimiter').value='tab';$('reader-lang').value='en';
 invalidateRedact();invalidateCode();invalidateDiff();invalidateTable();invalidateFields();invalidateLink();invalidateEmail();invalidateReader();invalidateLocker();
 clearExcel();
}
function switchMode(next){if(next===mode||busy)return;clearControls();mode=next;for(const n of modes){$('mode-'+n).classList.toggle('selected',n===mode);$('mode-'+n).setAttribute('aria-pressed',String(n===mode));$('view-'+n).hidden=n!==mode;}status('Ready. Current session is empty.');}
for(const n of modes)$('mode-'+n).addEventListener('click',()=>switchMode(n));
$('clear').addEventListener('click',()=>{clearControls();status('Session cleared.');});
async function action(label,fn){
 if(busy)return;const g=generation;busy=true;
 lockStates=[...document.querySelectorAll('main button,main textarea,main select,main input')].map(el=>[el,el.disabled]);for(const [el] of lockStates)el.disabled=true;status(label);
 try{await fn(g);}
 catch(e){if(g===generation)status(e?.message??'Operation failed. No output produced.');}
 finally{if(g===generation){for(const [el,disabled] of lockStates)el.disabled=disabled;lockStates=[];busy=false;refresh();}}
}
const live=g=>g===generation;
function refresh(){
 $('redact-preview').disabled=matches.length===0&&$('redact-findings').childElementCount===0&&!$('redact-findings').dataset.scanned;
 $('redact-reviewed').disabled=redactBuilt===null;$('redact-download').disabled=$('redact-report').disabled=redactBuilt===null||!$('redact-reviewed').checked;
 $('code-report').disabled=!codeReport; $('table-reviewed').disabled=!tableOutput;$('table-download').disabled=!tableOutput||!$('table-reviewed').checked;
 $('fields-reviewed').disabled=!fieldOutput;$('fields-download').disabled=!fieldOutput||!$('fields-reviewed').checked;
 $('email-report').disabled=!emailReport;$('reader-reviewed').disabled=!htmlOutput;$('reader-download').disabled=!htmlOutput||!$('reader-reviewed').checked;$('locker-download').disabled=lockerOutput===null; $('excel-sheet').disabled=!excelSheets.length; $('excel-preview').disabled=!excelSheets.length||!$('excel-sheet').value;
}
function watch(ids,fn){for(const id of ids)$(id).addEventListener(['file','select-one','checkbox'].includes($(id).type)?'change':'input',fn);}
watch(['redact-input','redact-custom'],()=>{delete $('redact-findings').dataset.scanned;invalidateRedact();});
$('redact-scan').addEventListener('click',()=>action('Scanning locally…',()=>{
 delete $('redact-findings').dataset.scanned;invalidateRedact();matches=scanText($('redact-input').value,literals('redact-custom'));$('redact-findings').dataset.scanned='1';
 for(let i=0;i<matches.length;i++){const m=matches[i],d=document.createElement('div'),label=document.createElement('label'),input=document.createElement('input'),span=document.createElement('span');d.className='text-item';input.type='checkbox';input.checked=true;input.value=String(i);span.textContent=m.category+' · line '+m.line+', column '+m.column;input.addEventListener('change',resetPreview);label.append(input,span);d.append(label);$('redact-findings').append(d);}
 set('redact-summary',matches.length+' possible findings. Uncheck anything you do not want redacted.');status('Scan complete. Review and build a preview.');
}));
$('redact-preview').addEventListener('click',()=>action('Building redaction preview…',()=>{
 const chosen=selection(),output=redactText($('redact-input').value,matches,chosen);resetPreview();redactBuilt={output,report:categoryReport(matches,chosen)};$('redact-output').value=output;status('Preview ready. Review the text before exporting.');
}));
$('redact-reviewed').addEventListener('change',refresh);
$('redact-download').addEventListener('click',()=>{if(redactBuilt&&$('redact-reviewed').checked)download(redactBuilt.output,'cleanshare-redacted.txt','text/plain;charset=utf-8');});
$('redact-report').addEventListener('click',()=>{if(redactBuilt&&$('redact-reviewed').checked)saveJson(redactBuilt.report,'cleanshare-text-indicators.json');});
async function fileText(f,max){if(!f||!f.size||f.size>max)throw Error('Choose a nonempty file within the indicated limit.');const bytes=new Uint8Array(await f.arrayBuffer());try{return new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch{throw Error('Unsupported non-UTF-8 or binary file.');}finally{bytes.fill(0);}}
watch(['code-files','code-custom'],invalidateCode);
$('code-run').addEventListener('click',()=>action('Inspecting selected code as text only…',async g=>{
 invalidateCode();const files=[...$('code-files').files];if(!files.length||files.length>10||files.reduce((s,f)=>s+f.size,0)>2*1024*1024)throw Error('Choose 1–10 UTF-8 files totaling up to 2 MiB.');
 const report={files:[],limitations:'Advisory pattern scan; no code executed, no network access, no raw source or credential values included.'};let total=0;
 for(let i=0;i<files.length;i++){const text=await fileText(files[i],512*1024);if(!live(g))return;const findings=scanText(text,literals('code-custom'),true);total+=findings.length;if(total>2000)throw Error('Too many total findings; scan fewer files.');report.files.push({fileIndex:i+1,findings:findings.map(({category,line,column})=>({category,line,column}))});}
 if(!live(g))return;codeReport=report;for(const f of report.files)for(const m of f.findings)item($('code-findings'),'File '+f.fileIndex+' · '+m.category+' · line '+m.line+', column '+m.column);
 set('code-summary',files.length+' file(s) · '+total+' possible findings.');status('Code privacy scan complete; nothing executed.');
}));
$('code-report').addEventListener('click',()=>{if(codeReport)saveJson(codeReport,'cleanshare-code-indicators.json');});
watch(['diff-before','diff-after'],invalidateDiff);
$('diff-run').addEventListener('click',()=>action('Comparing lines…',()=>{
 invalidateDiff();const result=lineDiff($('diff-before').value,$('diff-after').value);let added=0,removed=0;
 for(const m of result){if(m.kind==='added')added++;if(m.kind==='removed')removed++;item($('diff-output'),(m.kind==='added'?'+ ':m.kind==='removed'?'− ':'  ')+'['+(m.before??'–')+'→'+(m.after??'–')+'] '+m.text,'diff-'+m.kind);}
 set('diff-summary',added+' added lines · '+removed+' removed lines');status('Comparison ready.');
}));
function showTable(rows){
 invalidateTable();if(rows.length>200||rows[0]?.length>64)throw Error('Review preview limit: up to 200 rows including header and 64 columns.');
 const result=tableCsv(rows),review=parseCsv(result.text);tableOutput=result;
 const table=document.createElement('table'),head=table.createTHead(),hr=head.insertRow();for(const val of review[0]){const th=document.createElement('th');th.scope='col';th.textContent=val;hr.append(th);}const body=table.createTBody();
 for(const row of review.slice(1)){const tr=body.insertRow();for(const val of row)tr.insertCell().textContent=val;}$('table-preview').append(table);
 set('table-summary',result.rows+' data rows · '+result.columns+' columns · '+result.formulas+' formula-like cells hardened. Preview shows the actual exported values.');status('Review every displayed cell before saving CSV.');
}
watch(['table-input','table-delimiter'],invalidateTable);
$('table-build').addEventListener('click',()=>action('Preparing pasted table…',()=>showTable(parseTable($('table-input').value,$('table-delimiter').value))));
$('table-reviewed').addEventListener('change',refresh);
$('table-download').addEventListener('click',()=>{if(tableOutput&&$('table-reviewed').checked)download(tableOutput.text,'cleanshare-reviewed.csv','text/csv;charset=utf-8');});
watch(['fields-input','fields-labels'],invalidateFields);
$('fields-run').addEventListener('click',()=>action('Finding explicit labels…',()=>{
 invalidateFields();const rows=extractFields($('fields-input').value,$('fields-labels').value.split(/\r?\n/).filter(s=>s.trim()));for(const f of rows)item($('fields-output'),f.label+' (line '+f.line+'): '+f.value);
 fieldOutput=tableCsv([['Label','Line','Value'],...rows.map(r=>[r.label,String(r.line),r.value])]);status(rows.length+' field value(s) found. Review before exporting.');
}));
$('fields-reviewed').addEventListener('change',refresh);
$('fields-download').addEventListener('click',()=>{if(fieldOutput&&$('fields-reviewed').checked)download(fieldOutput.text,'cleanshare-fields.csv','text/csv;charset=utf-8');});
watch(['link-input','link-expected'],invalidateLink);
$('link-run').addEventListener('click',()=>action('Inspecting URL syntax only…',()=>{
 invalidateLink();const r=inspectLink($('link-input').value),expected=$('link-expected').value.trim().toLowerCase();if(expected&&!/^[a-z0-9.-]+$/.test(expected))throw Error('Expected hostname must be ASCII letters, numbers, dots or hyphens.');
 set('link-host','Scheme: '+r.scheme+(r.hostname?' · Parsed hostname: '+r.hostname:''));
 if(expected&&r.hostname!==expected)item($('link-flags'),'Hostname differs from the expected exact hostname you entered.');
 for(const flag of r.flags)item($('link-flags'),flag);
 if(!r.flags.length)item($('link-flags'),'No listed syntax indicators (not verified safe).');status('URL structure inspected; nothing opened or fetched.');
}));
watch(['email-file'],invalidateEmail);
$('email-run').addEventListener('click',()=>action('Reading email headers and raw indicators…',async g=>{
 invalidateEmail();const text=await fileText($('email-file').files[0],2*1024*1024);if(!live(g))return;
 const report=readEml(text);emailReport=report;set('email-summary',report.headerCount+' header entries inspected');for(const cat of report.categories)item($('email-flags'),cat);status('Email indicators ready. No attachments, HTML or remote resources opened.');
}));
$('email-report').addEventListener('click',()=>{if(emailReport)saveJson(emailReport,'cleanshare-email-indicators.json');});
watch(['reader-title','reader-lang','reader-input'],invalidateReader);
$('reader-run').addEventListener('click',()=>action('Preparing reading view…',()=>{
 invalidateReader();const title=$('reader-title').value,text=$('reader-input').value,lang=$('reader-lang').value;
 htmlOutput=reviewedHtml(title,text,lang);const article=$('reader-preview');article.lang=lang;const h=document.createElement('h2');h.textContent=title||'Reviewed text';article.append(h);for(const p of text.replace(/\r\n/g,'\n').split(/\n{2,}/)){const node=document.createElement('p');node.textContent=p;article.append(node);}status('Reading view ready. Review before exporting HTML.');
}));
for(const [id,cls] of [['reader-size','large'],['reader-contrast','high-contrast']])$(id).addEventListener('click',()=>{const enabled=$('reader-preview').classList.toggle(cls);$(id).setAttribute('aria-pressed',String(enabled));});
$('reader-reviewed').addEventListener('change',refresh);
$('reader-download').addEventListener('click',()=>{if(htmlOutput&&$('reader-reviewed').checked)download(htmlOutput,'cleanshare-reviewed.html','text/html;charset=utf-8');});
watch(['locker-input','locker-password','locker-confirm'],invalidateLocker);
$('locker-mode').addEventListener('change',()=>{ $('locker-input').value=$('locker-password').value=$('locker-confirm').value='';$('locker-confirm-label').hidden=$('locker-mode').value==='decrypt';invalidateLocker();});
$('locker-run').addEventListener('click',()=>action('Processing authenticated text envelope locally…',async g=>{
 invalidateLocker();const encrypt=$('locker-mode').value==='encrypt',password=$('locker-password').value;
 if(encrypt&&password!==$('locker-confirm').value)throw Error('Passwords do not match.');
 try{const output=encrypt?await encryptText($('locker-input').value,password):await decryptText($('locker-input').value.trim(),password);if(!live(g))return;
  lockerOutput=output;lockerName=encrypt?'cleanshare-encrypted-text.cse.txt':'cleanshare-unlocked-text.txt';$('locker-input').value='';$('locker-output').value=output;status(encrypt?'Text encrypted and ready to save.':'Authenticated text unlocked. Review before sharing.');}
 finally{if(live(g))$('locker-password').value=$('locker-confirm').value='';}
}));
$('locker-download').addEventListener('click',()=>{if(lockerOutput!==null)download(lockerOutput,lockerName,'text/plain;charset=utf-8');});
function clearExcel(){
 excelBytes?.fill(0);excelBytes=null;excelSheets=[];$('excel-sheet').replaceChildren();const o=document.createElement('option');o.value='';o.textContent='Select a workbook first';$('excel-sheet').append(o);$('excel-sheet').disabled=$('excel-preview').disabled=true;
}
$('excel-file').addEventListener('change',()=>{clearExcel();invalidateTable();});
$('excel-sheet').addEventListener('change',()=>{invalidateTable();refresh();});
$('excel-list').addEventListener('click',()=>action('Inspecting bounded Excel workbook parts…',async g=>{
 clearExcel();invalidateTable();const file=$('excel-file').files[0];if(!file||!file.size||file.size>20*1024*1024)throw Error('Choose a .xlsx workbook up to 20 MiB.');
 const bytes=new Uint8Array(await file.arrayBuffer());try{const sheets=await listVisibleSheets(bytes);if(!live(g)){bytes.fill(0);return;}excelBytes=bytes;excelSheets=sheets;$('excel-sheet').replaceChildren();for(let i=0;i<sheets.length;i++){const o=document.createElement('option');o.value=String(i);o.textContent=sheets[i].name;$('excel-sheet').append(o);}status(sheets.length+' visible worksheet(s). Select one to review.');}catch(e){bytes.fill(0);throw e;}
}));
$('excel-preview').addEventListener('click',()=>action('Reading visible worksheet values only…',async g=>{
 invalidateTable();const selected=excelSheets[Number($('excel-sheet').value)];if(!excelBytes||!selected)throw Error('Select a worksheet first.');
 const result=await worksheetRows(excelBytes,selected.path,excelSheets);if(!live(g))return;showTable(result.rows);status('Worksheet preview ready · '+result.omitted+' formula cell(s) omitted. Review all values before exporting.');
}));
window.addEventListener('pagehide',()=>{clearControls();status('Session cleared.');});
window.addEventListener('pageshow',e=>{if(e.persisted){clearControls();status('Ready. Restored empty session.');}});
delete $('redact-findings').dataset.scanned;
// Excel loader, when available, uses the same bounded table preview and global cancellation.
export {action,live,showTable,refresh,status,invalidateTable};
