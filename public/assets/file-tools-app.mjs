import {targetBytes} from './file-tools-core.mjs';
import {checkForm,printGrid} from './image-suite-core.mjs';
import {DEFAULT_CORNERS,validateCorners} from './image-advanced-core.mjs';
const $=id=>document.getElementById(id),mobile=matchMedia('(max-width: 760px), (pointer: coarse)').matches;
let mode='compress',worker=null,files=[],items=[],result=null,urls=[],timer=null,busy=false,ready=false,id=0,cornerImage=null,cornerEpoch=0,cornerStep=0;
const cornerNames=['Top-left','Top-right','Bottom-right','Bottom-left'];
const fmt=n=>n>=1e6?(n/1e6).toFixed(2)+' MB':(n/1000).toFixed(2)+' KB';
function status(s,error=false){$('status').textContent=s;$('status').classList.toggle('error',error);}
function objURL(b){const u=URL.createObjectURL(b);urls.push(u);return u;}
function clearURLs(){for(const u of urls)URL.revokeObjectURL(u);urls=[];}
function invalidate(){
 if(result?.url)URL.revokeObjectURL(result.url);if(result?.preview)URL.revokeObjectURL(result.preview);result=null;
 $('result').hidden=true;$('result-image').removeAttribute('src');$('result-status').textContent='Review and process your selected images.';$('download').disabled=true;
 $('form-results').replaceChildren();$('batch-summary').replaceChildren();$('format-results').replaceChildren();$('format-results').hidden=true;
}
function controls(){
 const has=items.length>0&&!busy;$('files').disabled=!ready||busy;$('review').disabled=!has;$('run').disabled=!has||!$('review').checked;
 for(const control of document.querySelectorAll('#settings input,#settings select,#presets button,#compose-settings input,#compose-settings select,#compare-settings input'))control.disabled=busy;
 $('target').disabled=busy||!$('use-target').checked;for(const b of $('presets').querySelectorAll('button'))b.disabled=busy||!$('use-target').checked;
 $('recommend-format').disabled=busy||mode!=='compress'||items.length!==1||!$('review').checked||!$('use-target').checked;
 $('perspective-check').disabled=busy||items.length!==1||mode!=='compress';
 $('corner-suggest').disabled=busy||!$('perspective-check').checked||items.length!==1||!items[0]?.suggestedCorners;
 $('corner-reset').disabled=busy||!$('perspective-check').checked||items.length!==1;
 $('paste-target').setAttribute('aria-disabled',String(busy||!ready));
}
function resetData(){files=[];items=[];clearURLs();resetPerspective();invalidate();$('items').replaceChildren();$('items').hidden=true;$('empty').hidden=false;$('files').value='';$('review').checked=false;$('security').textContent='Select images to inspect their structure and metadata.';controls();}
function startWorker(){
 worker?.terminate();clearTimeout(timer);ready=false;busy=false;controls();
 const w=worker=new Worker('/assets/file-tools-worker.mjs',{type:'module'});
 timer=setTimeout(()=>{if(worker===w)fail('Workspace could not start. Reload the page.');},15000);
 w.onmessage=({data:m})=>{
  if(worker!==w)return;
  if(m.type==='ready'){clearTimeout(timer);ready=true;status('Ready. Choose files.');controls();return;}
  if(m.id!==id)return;
  if(m.type==='progress'){status(m.message);return;}
  clearTimeout(timer);busy=false;
  if(m.type==='error'){invalidate();if(!items.length){files=[];$('files').value='';}status(m.message,true);}
  else if(m.type==='inspected'){items=m.items.map((x,i)=>({...x,sourceIndex:i}));renderItems();refreshPerspective();status('Ready. Review all selected images.');$('security').textContent='Supported image structures validated and metadata categories listed alongside previews. Source metadata is not copied to outputs.';}
  else if(m.type==='recommendation'){renderRecommendation(m);status('Format candidates measured locally. Review the results.');}
  else if(m.type==='done'){renderOutput(m);status('Verified output ready.');}
  controls();
 };
 w.onerror=()=>{if(worker===w)fail('Local processing stopped. Clear the session to retry.');};
}
function fail(message){worker?.terminate();worker=null;clearTimeout(timer);busy=false;ready=false;resetData();status(message,true);}
function setCorners(q){
 q.forEach(([x,y],i)=>{$('corner-x'+i).value=String(x);$('corner-y'+i).value=String(y);});cornerStep=0;
}
function selectedCorners(){return Array.from({length:4},(_,i)=>[$('corner-x'+i).valueAsNumber,$('corner-y'+i).valueAsNumber]);}
function resetPerspective(){
 cornerEpoch++;cornerImage=null;cornerStep=0;$('perspective-check').checked=false;$('perspective-editor').hidden=true;
 $('corner-preview-wrap').hidden=true;$('corner-hint').textContent='Choose exactly one image. Edge suggestions are contrast-based guesses, never applied automatically.';
 setCorners(DEFAULT_CORNERS);$('corner-preview').width=1;$('corner-preview').height=1;
}
function drawCorners(){
 const canvas=$('corner-preview');if(!cornerImage||!$('perspective-check').checked)return;
 const w=canvas.width,h=canvas.height,x=canvas.getContext('2d');x.drawImage(cornerImage,0,0,w,h);
 const q=selectedCorners();$('corner-active').textContent='Next point: '+cornerNames[cornerStep]+'. Click or enter the coordinates below.';
 if(q.some(p=>p.some(v=>!Number.isFinite(v)||v<0||v>100)))return;
 const points=q.map(([a,b])=>[Math.max(4,Math.min(w-4,a/100*w)),Math.max(4,Math.min(h-4,b/100*h))]);
 x.beginPath();points.forEach(([a,b],i)=>i?x.lineTo(a,b):x.moveTo(a,b));x.closePath();x.strokeStyle='#fff';x.lineWidth=4;x.stroke();x.strokeStyle='#dd365f';x.lineWidth=2;x.stroke();
 points.forEach(([a,b],i)=>{x.fillStyle=i===cornerStep?'#f3b164':'#dd365f';x.strokeStyle='#222';x.lineWidth=1;x.beginPath();x.arc(a,b,5,0,Math.PI*2);x.fill();x.stroke();});
}
function refreshPerspective(){
 const active=$('perspective-check').checked&&items.length===1&&mode==='compress';$('perspective-editor').hidden=!active;$('corner-preview-wrap').hidden=!active;
 if(!active){cornerEpoch++;cornerImage=null;return;}
 $('corner-hint').textContent=items[0].suggestedCorners?'Contrast-based edge guess available. Inspect all four points before processing.':'No reliable contrast-based edge guess. Position the four corners manually.';
 const epoch=++cornerEpoch,image=new Image(),url=URL.createObjectURL(items[0].preview);
 image.onload=()=>{URL.revokeObjectURL(url);if(epoch!==cornerEpoch)return;cornerImage=image;const canvas=$('corner-preview');canvas.width=image.width;canvas.height=image.height;drawCorners();};
 image.onerror=()=>URL.revokeObjectURL(url);image.src=url;
}
function cornerEdit(){invalidate();$('review').checked=false;drawCorners();controls();}
function renderRecommendation(m){
 const host=$('format-results');host.replaceChildren();host.hidden=false;
 const strong=document.createElement('strong');strong.textContent=m.recommended?'Recommended: '+m.recommended.toUpperCase()+' (measured under '+fmt(m.target)+')':'No eligible candidate meets all current limits.';host.append(strong);
 const ul=document.createElement('ul');for(const c of m.candidates){const li=document.createElement('li');
  li.textContent=c.kind.toUpperCase()+': '+(c.error?'Unavailable — '+c.error:c.bytes+' bytes · '+c.width+' × '+c.height+' px'+(c.kind==='png'?' · lossless after transformation':' · encoder setting '+c.quality+'%')+(c.form?.ok===false?' · does not meet form constraints':''));
  ul.append(li);
 }host.append(ul);
 if(m.recommended){const b=document.createElement('button');b.type='button';b.className='secondary';b.textContent='Use '+m.recommended.toUpperCase();b.onclick=()=>{$('image-format').value=m.recommended;invalidate();controls();status('Selected '+m.recommended.toUpperCase()+'. Process the image to create and preview it.');};host.append(b);}
}
function renderItems(){
 clearURLs();$('items').replaceChildren();$('items').hidden=!items.length;$('empty').hidden=!!items.length;
 items.forEach((item,i)=>{
  const li=document.createElement('li'),img=document.createElement('img'),div=document.createElement('div'),name=document.createElement('strong'),meta=document.createElement('p');
  img.src=objURL(item.preview);img.alt='Selected image '+(i+1);name.textContent=(mode==='pdf'?'Page '+(i+1)+' · ':'Image '+(i+1)+' · ')+files[i].name;meta.textContent=item.width+' × '+item.height+' px · '+fmt(item.bytes)+' · '+item.kind.toUpperCase();
  const risks=document.createElement('p');risks.className='fine';risks.textContent=item.categories.length?'Detected metadata: '+item.categories.join(', '):'No listed metadata categories detected.';
  const quality=document.createElement('p');quality.className='fine';quality.textContent=item.quality?.length?'Image quality hints: '+item.quality.join('; ')+'. Heuristic only.':'No basic quality warning. This is not a legibility or biometric assessment.';
  const compare=(indices)=>indices.map(n=>items.findIndex(v=>v.sourceIndex===n)).filter(n=>n>=0).map(n=>n+1);
  const exact=compare(item.exact??[]),similar=compare(item.similar??[]);
  const duplicate=document.createElement('p');duplicate.className='fine';duplicate.textContent=(item.extensionMismatch?'File extension differs from detected format. ':'')+(exact.length?'Exact byte duplicate of image '+exact.join(', ')+'. ':'')+(similar.length?'Possibly visually similar to image '+similar.join(', ')+'. Review before removing.':'');
  div.append(name,meta,risks,quality);if(duplicate.textContent)div.append(duplicate);li.append(img,div);
  if(items.length>1){
   const row=document.createElement('div');row.className='row';
   for(const [delta,label] of [[-1,'Move up'],[1,'Move down']]){
    const b=document.createElement('button');b.type='button';b.className='secondary';b.textContent=label;b.disabled=i+delta<0||i+delta>=items.length;b.addEventListener('click',()=>{if(busy)return;[items[i],items[i+delta]]=[items[i+delta],items[i]];[files[i],files[i+delta]]=[files[i+delta],files[i]];$('review').checked=false;invalidate();renderItems();refreshPerspective();controls();});row.append(b);
   }
   const rm=document.createElement('button');rm.type='button';rm.className='secondary';rm.textContent='Remove';rm.addEventListener('click',()=>{if(busy)return;items.splice(i,1);files.splice(i,1);$('review').checked=false;invalidate();renderItems();refreshPerspective();controls();});row.append(rm);div.append(row);
  }
  $('items').append(li);
 });
}
function formBox(form,parent){
 if(!form)return;
 const box=document.createElement('div');box.className='image-check'+(form.ok?'':' warn');
 const head=document.createElement('strong');head.textContent=form.checks.length===0?'No constraints entered':form.ok?'Fits the limits you entered':'Does not fit all the entered limits';box.append(head);
 for(const c of form.checks){const p=document.createElement('p');p.textContent=(c.ok?'✓ ':'✗ ')+c.label+': '+c.value+' · Required: '+c.required;box.append(p);}
 const p=document.createElement('p');p.className='fine';p.textContent='This is a technical file check, not portal acceptance. Check readability, pose, background, signature and other application requirements yourself.';box.append(p);parent.append(box);
}
function detailsText(s){return s.kind.toUpperCase()+' · '+fmt(s.originalBytes)+' → '+fmt(s.bytes)+' ('+s.bytes+' bytes) · '+s.width+' × '+s.height+' px'+(s.warnings?.length?' · Quality hints: '+s.warnings.join('; '):'');}
function renderOutput(m){
 invalidate();const s=m.summary,batch=Array.isArray(m.outputs),sheet=mode==='compose',comparison=mode==='compare',pdf=mode==='pdf'||sheet&&s.kind==='pdf';
 const singleKind=s.kind??'jpeg';
 result={blob:m.blob,url:URL.createObjectURL(m.blob),name:m.name??(batch?'cleanshare-batch.zip':pdf?'cleanshare-images.pdf':'cleanshare-image.'+(singleKind==='jpeg'?'jpg':singleKind)),preview:m.preview?URL.createObjectURL(m.preview):null};
 $('result').hidden=false;$('result-image').hidden=batch||mode==='pdf';
 if(!batch&&mode!=='pdf')$('result-image').src=result.preview??result.url;
 let stats;
 if(mode==='pdf')stats=[['Pages',s.pages],['File size',fmt(s.bytes)],['Verification','Raster streams & hashes checked']];
 else if(comparison)stats=[['Changed pixels',s.changed.toLocaleString()],['Total pixels',s.total.toLocaleString()],['Changed portion',(100*s.changed/s.total).toFixed(2)+'%'],['Threshold',s.threshold],['Decoded dimensions',s.width+' × '+s.height+' px']];
 else if(sheet)stats=[['Tiles',s.count],['Output',s.kind.toUpperCase()],['Size',fmt(s.bytes)],['Canvas',s.width+' × '+s.height+' px'],['Arrangement',s.grid.columns+' columns fit × '+s.grid.rows+' rows fit']];
 else if(batch){
  stats=[['Images',s.count],['Original size',fmt(s.totalOriginal)],['ZIP size',fmt(s.bytes)],['Verification','Every image decoded & checked']];
  for(const o of m.outputs){const li=document.createElement('li'),p=document.createElement('strong');p.textContent=o.name;li.append(p,document.createElement('br'),document.createTextNode(detailsText(o.summary)));formBox(o.summary.form,li);$('batch-summary').append(li);}
 }else{
  stats=[['Original size',fmt(s.originalBytes)],['Output size',fmt(s.bytes)+' ('+s.bytes+' bytes)'],['Format',s.kind.toUpperCase()],['Dimensions',s.width+' × '+s.height+' px'],['Verification','Structure & decode checked']];
  if(s.target)stats.splice(2,0,['Maximum',fmt(s.target)]);
  if(s.kind!=='png')stats.splice(stats.length-1,0,[s.kind.toUpperCase()+' quality setting',s.quality+'%']);
  formBox(s.form,$('form-results'));
 }
 $('stats').replaceChildren();for(const [key,val] of stats){const div=document.createElement('div'),dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=key;dd.textContent=val;div.append(dt,dd);$('stats').append(div);}
 $('output-note').textContent=mode==='pdf'?'New image-only PDF. No original metadata copied. Check all pages in a PDF reader.':comparison?'Pink = decoded RGB difference above the selected threshold. Muted grey = other pixels. Compare original previews for context; this does not certify authenticity.':sheet?'Review each printed tile. PDF dimensions correspond to A4; print at 100% / actual size. PNG output has pixel dimensions but no physical print scale encoded.':batch?'New images packaged in a ZIP. Review individual files, measured limits and legibility before sharing. Source names and metadata are not copied.':(s.width!==s.originalWidth||s.height!==s.originalHeight?'Dimensions changed from '+s.originalWidth+' × '+s.originalHeight+' px. ':'')+(s.bytes>s.originalBytes?'Output is larger than the original. ':'')+(s.kind==='png'?'PNG pixels are losslessly encoded (after transformation). ':s.kind.toUpperCase()+' is lossy. ')+(s.warnings?.length?'Quality hints: '+s.warnings.join('; ')+'. ':'')+(s.rectified?'Perspective correction applied; check all document borders and legibility. ':'')+'Review the preview for readability; no original metadata copied.';
 $('result-status').textContent=pdf?'Verified PDF created.':comparison?'Verified comparison image created.':sheet?'Verified image sheet created.':batch?'Verified '+s.count+' images ready.':s.target?'Target met: '+s.bytes+' bytes ≤ '+s.target+' bytes.':'Verified '+s.kind.toUpperCase()+' created.';
 $('download').disabled=false;$('download').textContent=batch?'Download ZIP':pdf?'Download PDF':'Download '+singleKind.toUpperCase();
}
const n=id=>Number($(id).value);
const optional=id=>$(id).value.trim()===''?undefined:n(id);
function readOptions(){
 if(mode==='compare'){if(files.length!==2)throw Error('Choose exactly two images to compare.');const threshold=n('compare-threshold');if(!Number.isSafeInteger(threshold)||threshold<0||threshold>255)throw Error('Choose an integer threshold from 0 to 255.');return {threshold};}
 if(mode==='compose'){
  const repeat=$('sheet-repeat').value==='repeat',copies=n('tile-copies'),tileWidth=n('tile-width'),tileHeight=n('tile-height'),gap=n('tile-gap');
  if(repeat&&files.length!==1)throw Error('Choose one image for the repeated photo sheet.');
  printGrid(tileWidth,tileHeight,gap,repeat?copies:files.length,10);
  return {repeat,copies,tileWidth,tileHeight,gap,sheetKind:$('sheet-format').value,fill:$('sheet-fill').checked};
 }
 if(mode!=='compress')return {};
 const width=optional('image-width')??0,height=optional('image-height')??0,kind=$('image-format').value,crop=$('crop-fill').checked;
 let rule=null;
 if($('form-check').checked){
  const min=optional('form-min-kb'),max=optional('form-max-kb');
  rule={kind:$('form-format').value,minBytes:min==null?undefined:min*1000,maxBytes:max==null?undefined:max*1000,minWidth:optional('form-min-w'),maxWidth:optional('form-max-w'),minHeight:optional('form-min-h'),maxHeight:optional('form-max-h')};
  checkForm({kind,bytes:1,width:1,height:1},rule); // validates requirements before expensive processing
 }
 let perspective=null;if($('perspective-check').checked){if(files.length!==1)throw Error('Perspective correction requires exactly one image.');perspective=validateCorners(selectedCorners());}
 return {kind,width,height,perspective,lock:$('aspect-lock').checked,crop,xBias:n('crop-x'),yBias:n('crop-y'),tilt:n('tilt'),contrast:$('contrast').checked,fixed:$('fixed').checked,useTarget:$('use-target').checked,quality:n('quality'),rule,prefix:$('prefix').value};
}
function job(type){
 if(!worker||busy||!ready)return;
 let kb,options={};
 if(type!=='inspect'){try{options=readOptions();if((type==='compress'||type==='recommend')&&options.useTarget){kb=n('target');targetBytes(kb);}}catch(e){status(e.message,true);return;}}
 invalidate();busy=true;controls();status(type==='inspect'?'Checking image files…':type==='recommend'?'Encoding candidates under the same size target…':type==='pdf'?'Rebuilding PDF…':type==='compose'?'Composing A4 image sheet…':'Processing selected images…');
 const jobID=++id;timer=setTimeout(()=>{if(id===jobID&&busy)fail('Processing timed out. Clear session and try fewer or smaller images.');},120000);
 worker.postMessage({type,id:jobID,mode,files,kb,mobile,options});
}
function selectFiles(list){
 if(!ready||busy)return;
 const chosen=Array.from(list);resetData();files=chosen;
 if(!files.length)return;
 if(files.length>12||files.some(f=>f.size<1||f.size>20*1024*1024)||files.reduce((n,f)=>n+f.size,0)>100*1024*1024){resetData();status('Too many files or file size exceeds limits.',true);return;}
 job('inspect');
}
function switchMode(next){
 if(next===mode)return;mode=next;worker?.terminate();ready=false;busy=false;resetData();
 for(const type of ['compress','pdf','compose','compare']){$(type+'-mode').classList.toggle('selected',mode===type);$(type+'-mode').setAttribute('aria-pressed',String(mode===type));}
 $('settings').hidden=mode!=='compress';$('pdf-settings').hidden=mode!=='pdf';$('compose-settings').hidden=mode!=='compose';$('compare-settings').hidden=mode!=='compare';
 $('choose-heading').textContent='Choose images';$('drop-heading').textContent='Choose images';$('limits').textContent='1–12 JPEG/PNG files, 20 MiB each, 100 MiB total.';$('review-heading').textContent='Review and order images';$('run').textContent=mode==='pdf'?'Create PDF':mode==='compose'?'Create A4 sheet':mode==='compare'?'Compare images':'Process images';startWorker();
}
$('files').multiple=true;
$('files').addEventListener('change',e=>selectFiles(e.target.files));$('drop').addEventListener('dragover',e=>{e.preventDefault();if(!busy)$('drop').classList.add('drag');});$('drop').addEventListener('dragleave',()=>$('drop').classList.remove('drag'));$('drop').addEventListener('drop',e=>{e.preventDefault();$('drop').classList.remove('drag');selectFiles(e.dataTransfer.files);});
document.addEventListener('paste',e=>{
 if(busy||!ready||e.target instanceof Element&&e.target.closest('input,textarea,select,[contenteditable]'))return;
 const offered=Array.from(e.clipboardData?.files??[]);if(!offered.length)return;
 const images=offered.filter(f=>['image/png','image/jpeg'].includes(f.type));
 if(!images.length){if(offered.some(f=>f.type.startsWith('image/')))status('Clipboard image format unsupported. Paste a JPEG or PNG.',true);return;}
 if(images.length!==offered.length){status('Paste only JPEG or PNG images (no other clipboard file types).',true);return;}
 e.preventDefault();
 if(images.length>12||images.some(f=>f.size<1||f.size>20*1024*1024)||images.reduce((n,f)=>n+f.size,0)>100*1024*1024){status('Clipboard selection exceeds image limits.',true);return;}
 selectFiles(images.map((f,i)=>new File([f],'clipboard-image-'+(i+1)+(f.type==='image/png'?'.png':'.jpg'),{type:f.type})));
});
$('recommend-format').addEventListener('click',()=>{if(!busy&&items.length===1&&$('review').checked&&$('use-target').checked)job('recommend');});
$('perspective-check').addEventListener('change',()=>{refreshPerspective();cornerEdit();});
$('corner-reset').addEventListener('click',()=>{if(!busy){setCorners(DEFAULT_CORNERS);cornerEdit();}});
$('corner-suggest').addEventListener('click',()=>{if(!busy&&items[0]?.suggestedCorners){setCorners(items[0].suggestedCorners);cornerEdit();}});
for(let i=0;i<4;i++)for(const axis of ['x','y'])$('corner-'+axis+i).addEventListener('input',()=>{cornerStep=i;cornerEdit();});
$('corner-preview').addEventListener('pointerdown',e=>{
 if(busy||!cornerImage||!$('perspective-check').checked||e.button!==0)return;
 const b=e.currentTarget.getBoundingClientRect(),clamp=x=>Math.max(0,Math.min(100,Math.round(x*1000)/10));
 $('corner-x'+cornerStep).value=String(clamp((e.clientX-b.left)/b.width));$('corner-y'+cornerStep).value=String(clamp((e.clientY-b.top)/b.height));
 cornerStep=(cornerStep+1)%4;cornerEdit();
});
for(const type of ['compress','pdf','compose','compare'])$(type+'-mode').addEventListener('click',()=>switchMode(type));
$('review').addEventListener('change',()=>{if(!$('review').checked)invalidate();controls();});
for(const el of document.querySelectorAll('#settings input,#settings select,#compose-settings input,#compose-settings select,#compare-settings input'))el.addEventListener('input',()=>{invalidate();controls();});
$('presets').addEventListener('click',e=>{const value=e.target.dataset.kb;if(value&&!busy){$('target').value=value;invalidate();}});
$('run').addEventListener('click',()=>{if($('review').checked)job(mode);});
$('clear').addEventListener('click',()=>{worker?.terminate();ready=false;busy=false;resetData();startWorker();});
$('download').addEventListener('click',()=>{if(result&&!busy){const a=document.createElement('a');a.href=result.url;a.download=result.name;a.click();}});
window.addEventListener('pagehide',()=>{worker?.terminate();clearTimeout(timer);ready=false;busy=false;resetData();});
window.addEventListener('pageshow',e=>{if(e.persisted){ready=false;busy=false;resetData();startWorker();}});
startWorker();
