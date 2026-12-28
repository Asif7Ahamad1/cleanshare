import * as engine from './pdf-tools-engine.mjs';
import {pageDimensions,PDF_MAX} from './pdf-core.mjs';
import {canonicalizePng} from './verify.mjs';
import {comparisonPlan} from './compare-core.mjs';
import {comparePixels} from './image-suite-core.mjs';
const $=id=>document.getElementById(id),mobile=()=>matchMedia('(pointer:coarse)').matches||innerWidth<=850;
const MAX_PREVIEW=64*1024*1024;
let gen=0,busy=false,pages=[],report=null,index=0,urls=[];
function status(text,error=false){$('status').textContent=text;$('status').classList.toggle('error',error);}
function lock(v){
 busy=v;const ready=engine.isReady();$('prepare').disabled=v||ready;
 $('original').disabled=v||!ready;$('revised').disabled=v||!ready;$('threshold').disabled=v;$('compare').disabled=v||!ready||!$('original').files?.length||!$('revised').files?.length;
 $('prev').disabled=v||index===0;$('next').disabled=v||index>=pages.length-1;$('save-diff').disabled=v||!pages[index]?.diff;$('save-report').disabled=v||!report;
}
function revoke(){for(const url of urls)URL.revokeObjectURL(url);urls=[];}
function emptyResults(){
 revoke();pages=[];report=null;index=0;$('results').hidden=true;
 for(const id of ['original','revised','diff']){$(id+'-preview').removeAttribute('src');$(id+'-preview').hidden=true;}
 lock(busy);
}
function dispose(){gen++;engine.clearEngine();emptyResults();$('original').value='';$('revised').value='';status('Prepare the workspace first.');lock(false);}
function canceled(g){if(g!==gen)throw Error('Comparison canceled.');}
function show(indexNext){
 if(!pages.length)return;index=indexNext;const row=pages[index];revoke();
 for(const type of ['original','revised','diff']){
  const img=$(type+'-preview'),none=$(type+'-empty'),blob=row[type];img.hidden=!blob;none.hidden=!!blob;
  if(blob){const url=URL.createObjectURL(blob);urls.push(url);img.src=url;}else img.removeAttribute('src');
 }
 $('page-number').textContent='Page '+(index+1)+' / '+pages.length;
 if(row.status==='comparable')$('page-status').textContent=row.changed?row.changed.toLocaleString()+' of '+row.total.toLocaleString()+' rendered pixels differ above threshold ('+(100*row.changed/row.total).toFixed(2)+'%).':'No rendered pixel changes above the selected threshold.';
 else $('page-status').textContent=row.status==='size mismatch'?'Page sizes differ. These pages are shown side-by-side and not pixel-comparable.':row.status==='only original'?'Page exists only in the original PDF.':'Page exists only in the revised PDF.';
 lock(busy);
}
function blobFromCanvas(canvas){
 return new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('Preview encoding failed.')),'image/png'));
}
async function canonical(canvas){
 const w=canvas.width,h=canvas.height,raw=await blobFromCanvas(canvas),bytes=canonicalizePng(new Uint8Array(await raw.arrayBuffer()),w,h);
 return new Blob([bytes],{type:'image/png'});
}
async function capture(file,g,which,cap,budget){
 const opened=await engine.openPdf(file,mobile());canceled(g);const output=[];
 try{
  for(let i=0;i<opened.pages.length;i++){
   canceled(g);status('Rendering '+which+' page '+(i+1)+' / '+opened.pages.length+'…');
   const orig=opened.pages[i],dim=pageDimensions(orig.pointWidth,orig.pointHeight,cap),canvas=await engine.renderPdfPage(i,dim);
   try{canceled(g);const blob=await canonical(canvas);canceled(g);budget.bytes+=blob.size;if(budget.bytes>MAX_PREVIEW)throw Error('Comparison preview budget exceeded. Split into smaller PDFs.');output.push({dim,blob});}
   finally{canvas.width=1;canvas.height=1;}
  }
 }finally{if(g===gen&&engine.isReady())await engine.closePdf();}
 return output;
}
async function pixels(blob,w,h){
 const bmp=await createImageBitmap(blob),c=new OffscreenCanvas(w,h),ctx=c.getContext('2d',{alpha:false,willReadFrequently:true});
 try{if(bmp.width!==w||bmp.height!==h)throw Error('Unexpected rendered page dimensions.');ctx.drawImage(bmp,0,0);return ctx.getImageData(0,0,w,h).data;}
 finally{bmp.close();c.width=1;c.height=1;}
}
async function comparePair(a,b,threshold,g,budget){
 const {width:w,height:h}=a.dim,p=await pixels(a.blob,w,h);canceled(g);const q=await pixels(b.blob,w,h);canceled(g);
 const d=comparePixels(p,q,w,h,threshold),canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
 try{canvas.getContext('2d',{alpha:false}).putImageData(new ImageData(d.rgba,w,h),0,0);const blob=await canonical(canvas);canceled(g);budget.bytes+=blob.size;if(budget.bytes>MAX_PREVIEW)throw Error('Comparison preview budget exceeded. Split into smaller PDFs.');return {diff:blob,changed:d.changed,total:d.total};}
 finally{canvas.width=1;canvas.height=1;}
}
$('prepare').onclick=async()=>{
 if(busy)return;const g=gen;lock(true);status('Preparing local PDF engine…');
 try{await engine.prepareEngine();canceled(g);status('Ready. Select two PDFs.');}
 catch(e){if(g===gen)status('Could not prepare the local PDF engine.',true);}
 finally{if(g===gen)lock(false);}
};
for(const id of ['original','revised','threshold'])$(id).addEventListener('input',()=>{emptyResults();lock(false);});
$('compare').onclick=async()=>{
 if(busy||!engine.isReady())return;
 const original=$('original').files?.[0],revised=$('revised').files?.[0],threshold=$('threshold').valueAsNumber;
 if(!original||!revised||original.size<12||revised.size<12||original.size>PDF_MAX||revised.size>PDF_MAX){status('Choose two PDFs, each no larger than 12 MiB.',true);return;}
 if(!Number.isSafeInteger(threshold)||threshold<0||threshold>255){status('Choose an integer threshold between 0 and 255.',true);return;}
 const g=gen,budget={bytes:0},cap=mobile()?350000:750000;emptyResults();lock(true);
 try{
  const a=await capture(original,g,'original',cap,budget);canceled(g);
  const b=await capture(revised,g,'revised',cap,budget);canceled(g);
  const plan=comparisonPlan(a.map(x=>x.dim),b.map(x=>x.dim)),results=[];
  for(const row of plan){
   canceled(g);const i=row.page-1,left=a[i],right=b[i],result={...row,original:left?.blob,revised:right?.blob,originalDim:left?.dim,revisedDim:right?.dim};
   if(row.status==='comparable'){status('Comparing page '+row.page+' / '+plan.length+'…');Object.assign(result,await comparePair(left,right,threshold,g,budget));}
   results.push(result);
  }
  canceled(g);pages=results;
  report={type:'CleanShare rendered PDF comparison',originalPageCount:a.length,revisedPageCount:b.length,threshold,renderMaxPixelsPerPage:cap,pages:results.map(({page,status,changed,total,originalDim,revisedDim})=>({page,status,changed:changed??null,total:total??null,originalDimensions:originalDim?[originalDim.width,originalDim.height]:null,revisedDimensions:revisedDim?[revisedDim.width,revisedDim.height]:null})),limitations:'Page-index raster comparison at limited resolution, not semantic comparison, signature validation, malware scanning or proof of authenticity. Hidden text, annotations, actions and signatures not compared.'};
  const changed=results.filter(x=>x.changed>0).length,same=results.filter(x=>x.status==='comparable'&&!x.changed).length,uncomp=results.length-changed-same;
  $('summary').textContent=a.length+' original pages · '+b.length+' revised pages · '+changed+' with rendered changes · '+same+' with no above-threshold changes · '+uncomp+' absent or size-mismatched.';
  $('results').hidden=false;show(0);status('Comparison completed locally.');
 }catch(e){
  if(g!==gen)return;
  engine.clearEngine();emptyResults();$('original').value='';$('revised').value='';status('Comparison blocked: '+e.message+' Prepare again to retry.',true);
 }finally{if(g===gen)lock(false);}
};
$('prev').onclick=()=>!busy&&index>0&&show(index-1);$('next').onclick=()=>!busy&&index<pages.length-1&&show(index+1);
function download(blob,name){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
$('save-diff').onclick=()=>!busy&&pages[index]?.diff&&download(pages[index].diff,'cleanshare-pdf-difference-page-'+(index+1)+'.png');
$('save-report').onclick=()=>!busy&&report&&download(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}),'cleanshare-pdf-comparison.json');
$('clear').onclick=dispose;window.addEventListener('pagehide',dispose);window.addEventListener('pageshow',e=>{if(e.persisted)dispose();});lock(false);
