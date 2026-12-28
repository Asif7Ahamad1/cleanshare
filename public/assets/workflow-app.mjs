import {safeStem,normalizeWorkflow,WORKFLOW_STEPS} from './workflow-core.mjs';
const $=id=>document.getElementById(id),mobile=matchMedia('(max-width:760px), (pointer:coarse)').matches;
const templates={exam:{name:'Exam application',steps:['upload-form','image-pdf','security','pack']},privacy:{name:'Private file sharing',steps:['clean-image','clean-pdf','security','pack']},documents:{name:'Document preparation',steps:['document-text','pdf-pages','image-pdf','pack']},custom:{name:'Custom workflow',steps:['pack']}};
let workflow=normalizeWorkflow(templates.exam),checked=new Set();
function status(id,msg,error=false){$(id).textContent=msg;$(id).classList.toggle('error',error);}
function download(blob,name){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function renderWorkflow(){
 $('workflow-name').value=workflow.name;$('steps-list').replaceChildren();$('step-picker').replaceChildren();
 for(const [id,s] of Object.entries(WORKFLOW_STEPS)){
  const option=document.createElement('option');option.value=id;option.textContent=s.label;option.disabled=workflow.steps.includes(id);$('step-picker').append(option);
 }
 const avail=[...$('step-picker').options].find(o=>!o.disabled);$('step-picker').disabled=!avail;$('add-step').disabled=!avail;if(avail)$('step-picker').value=avail.value;
 workflow.steps.forEach((id,i)=>{
  const s=WORKFLOW_STEPS[id],li=document.createElement('li'),box=document.createElement('input'),div=document.createElement('div'),b=document.createElement('strong'),p=document.createElement('p'),a=document.createElement('a'),row=document.createElement('div');
  box.type='checkbox';box.checked=checked.has(id);box.setAttribute('aria-label','Mark '+s.label+' complete');box.onchange=()=>box.checked?checked.add(id):checked.delete(id);
  b.textContent=s.label;p.textContent=s.hint;a.textContent=id==='pack'?'Go to packager':'Open tool';a.href=s.href;if(id!=='pack'){a.target='_blank';a.rel='noopener noreferrer';}
  row.className='row';
  for(const [label,to] of [['Up',i-1],['Down',i+1],['Remove',-1]]){
   const button=document.createElement('button');button.type='button';button.className='secondary';button.textContent=label;
   button.disabled=label==='Remove'?workflow.steps.length===1:to<0||to>=workflow.steps.length;
   button.onclick=()=>{if(label==='Remove'){workflow.steps.splice(i,1);checked.delete(id);}else [workflow.steps[i],workflow.steps[to]]=[workflow.steps[to],workflow.steps[i]];workflow.name=$('workflow-name').value.trim()||'Custom workflow';$('template').value='custom';renderWorkflow();};
   row.append(button);
  }
  div.append(b,p,a,row);li.append(box,div);$('steps-list').append(li);
 });
}
$('template').onchange=()=>{workflow=normalizeWorkflow(templates[$('template').value]);checked.clear();renderWorkflow();};
$('add-step').onclick=()=>{const s=$('step-picker').value;if(!WORKFLOW_STEPS[s]||workflow.steps.includes(s))return;workflow.name=$('workflow-name').value.trim()||'Custom workflow';workflow.steps.push(s);$('template').value='custom';renderWorkflow();};
$('save-preset').onclick=()=>{try{workflow=normalizeWorkflow({...workflow,name:$('workflow-name').value});download(new Blob([JSON.stringify(workflow,null,2)],{type:'application/json'}),safeStem(workflow.name)+'-workflow.json');status('workflow-status','Workflow settings downloaded.');}catch(e){status('workflow-status',e.message,true);}};
$('load-preset').onchange=async()=>{const f=$('load-preset').files[0];$('load-preset').value='';if(!f)return;try{if(f.size>16384)throw Error('Settings file too large.');workflow=normalizeWorkflow(JSON.parse(await f.text()));checked.clear();$('template').value='custom';renderWorkflow();status('workflow-status','Workflow settings loaded.');}catch(e){status('workflow-status','Invalid or unsupported settings file.',true);}};
let worker,files=[],items=[],stems=[],ready=false,busy=false,id=0,timer,result=null;
const fmt=n=>n>=1e6?(n/1e6).toFixed(2)+' MB':(n/1000).toFixed(2)+' KB';
function filenames(){const pref=$('prefix').value.trim()?safeStem($('prefix').value)+'-':'';return stems.map((s,i)=>pref+safeStem(s).slice(0,100-pref.length)+'-'+String(i+1).padStart(2,'0')+'.'+items[i].ext);}
function invalidate(){result=null;$('pack-result').hidden=true;$('zip-download').disabled=true;}
function controls(){const has=items.length>0&&ready&&!busy;$('files').disabled=!ready||busy;$('pack-reviewed').disabled=!has;$('zip-run').disabled=!has||!$('pack-reviewed').checked;$('rename-download').disabled=!has||items.length!==1||!$('pack-reviewed').checked;$('prefix').disabled=busy;for(const el of $('file-list').querySelectorAll('input,select'))el.disabled=busy;}
function edit(){invalidate();$('pack-reviewed').checked=false;for(const [i,n] of filenames().entries())$(['name',i].join('-')).textContent=n;controls();}
function renderFiles(){
 $('file-list').replaceChildren();$('file-list').hidden=!items.length;
 items.forEach((item,i)=>{
  const row=document.createElement('section'),name=document.createElement('strong'),info=document.createElement('small'),label=document.createElement('label'),input=document.createElement('input'),role=document.createElement('label'),select=document.createElement('select'),result=document.createElement('p');
  row.className='pack-row';name.textContent=files[i].name;info.textContent=item.kind.toUpperCase()+' · '+fmt(item.bytes)+(item.dimensions?' · '+item.dimensions.join(' × ')+' px':'');
  label.textContent='New filename base';input.value=stems[i];input.maxLength=80;input.setAttribute('aria-label','File '+(i+1)+' filename');input.oninput=()=>{stems[i]=input.value;edit();};label.append(input);
  role.textContent='Quick file label';for(const s of ['Custom','Photo','Signature','Identity','Marksheet','Certificate','Resume','Application','Other']){const o=document.createElement('option');o.textContent=s;o.value=s;select.append(o);}
  select.onchange=()=>{if(select.value!=='Custom'){input.value=stems[i]=select.value;edit();}};role.append(select);
  result.className='newname';result.id='name-'+i;result.textContent=filenames()[i];row.append(name,info,role,label,result);$('file-list').append(row);
 });
}
function resetData(){files=[];items=[];stems=[];$('files').value='';$('file-list').replaceChildren();$('file-list').hidden=true;$('pack-reviewed').checked=false;invalidate();controls();}
function fail(text){worker?.terminate();ready=false;busy=false;clearTimeout(timer);resetData();status('pack-status',text,true);}
function start(){
 worker?.terminate();clearTimeout(timer);ready=false;busy=false;controls();
 const w=worker=new Worker('/assets/workflow-worker.mjs',{type:'module'});
 timer=setTimeout(()=>fail('Workspace could not start; reload the page.'),15000);
 w.onmessage=({data:m})=>{
  if(w!==worker)return;if(m.type==='ready'){clearTimeout(timer);ready=true;status('pack-status','Ready. Choose your final files.');controls();return;}
  if(m.id!==id)return;clearTimeout(timer);busy=false;
  if(m.type==='error'){invalidate();status('pack-status',m.message,true);if(!items.length){files=[];$('files').value='';}}
  if(m.type==='inspected'){items=m.items;stems=files.map(f=>safeStem(f.name.replace(/\.[^.]+$/,'')));renderFiles();status('pack-status','Files inspected. Name and review the copies.');}
  if(m.type==='zip'){result=m.blob;$('pack-result').hidden=false;$('pack-detail').textContent=m.count+' files · '+fmt(m.bytes)+' · ZIP bytes and names verified.';$('zip-download').disabled=false;status('pack-status','Verified ZIP ready.');}
  controls();
 };
 w.onerror=()=>{if(w===worker)fail('Local processing stopped. Clear files to retry.');};
}
function job(type){if(!ready||busy||!files.length)return;busy=true;invalidate();controls();status('pack-status',type==='inspect'?'Inspecting selected files…':'Building and verifying ZIP…');const current=++id;timer=setTimeout(()=>{if(current===id&&busy)fail('Processing timed out. Select smaller files.');},90000);worker.postMessage({type,id:current,files,names:type==='zip'?filenames():null,mobile});}
function choose(list){if(busy||!ready)return;const chosen=Array.from(list);resetData();if(!chosen.length)return;if(chosen.length>20||chosen.some(f=>f.size<1||f.size>20*1024*1024)||chosen.reduce((n,f)=>n+f.size,0)>100*1024*1024){status('pack-status','Files exceed count or byte limits.',true);return;}files=chosen;job('inspect');}
$('files').onchange=e=>choose(e.target.files);const drop=$('files').closest('.drop');drop.ondragover=e=>{e.preventDefault();};drop.ondrop=e=>{e.preventDefault();choose(e.dataTransfer.files);};
$('prefix').oninput=edit;$('pack-reviewed').onchange=()=>{if(!$('pack-reviewed').checked)invalidate();controls();};$('zip-run').onclick=()=>{if($('pack-reviewed').checked)job('zip');};$('zip-download').onclick=()=>{if(result&&!busy)download(result,'cleanshare-application.zip');};$('rename-download').onclick=()=>{if(files.length===1&&items.length===1&&!busy&&$('pack-reviewed').checked)download(files[0],filenames()[0]);};$('clear').onclick=()=>{worker?.terminate();ready=false;busy=false;resetData();start();};window.addEventListener('pagehide',()=>worker?.terminate());window.addEventListener('pageshow',e=>{if(e.persisted){resetData();start();}});
renderWorkflow();start();
