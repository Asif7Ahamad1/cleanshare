import {inspectPdf,pageDimensions,PDF_MAX,PDF_PAGES,PDF_PAGE_PIXELS,PDF_TOTAL_PIXELS} from './pdf-core.mjs';
import {collectionEntries} from './pdf-extras-core.mjs';
let raw=null,worker=null,task=null,doc=null,render=null,lib=null,resources=null,gen=0,ready=false,resourceFailed=false,parserWarned=false;
export const isReady=()=>ready;
function timeout(p,ms=30000){let timer;return Promise.race([p,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('PDF processing time limit reached.')),ms);})]).finally(()=>clearTimeout(timer));}
export function clearEngine(){gen++;ready=false;try{render?.cancel();}catch{}render=null;try{raw?.terminate();}catch{}try{worker?.destroy();}catch{}task=null;doc=null;raw=null;worker=null;resourceFailed=false;parserWarned=false;}
export async function prepareEngine(){clearEngine();const g=gen;try{[lib,{default:resources}]=await Promise.all([import('./pdfjs/pdf.mjs'),import('./pdfjs/resources.mjs')]);if(g!==gen)throw Error('Canceled.');if(lib.version!=='6.5.438')throw Error('Unsupported PDF engine version.');const instance=new Worker('/assets/pdf-parser-worker.mjs',{type:'module'});raw=instance;instance.addEventListener('message',e=>{if(raw===instance&&e.data?.cleansharePdfWarning===true)parserWarned=true;});await timeout(new Promise((resolve,reject)=>{const listener=e=>{if(e.data?.sourceName==='worker'&&e.data?.targetName==='main'&&e.data?.action==='ready'){instance.removeEventListener('message',listener);if(!(e.data.data instanceof Uint8Array))reject(Error('Invalid PDF worker handshake.'));else resolve();}};instance.addEventListener('message',listener);instance.addEventListener('error',()=>reject(Error('PDF worker did not load.')),{once:true});}),15000);if(g!==gen)throw Error('Canceled.');worker=new lib.PDFWorker({port:instance,verbosity:1});await worker.promise;ready=true;}catch(e){if(g===gen)clearEngine();throw e;}}
class MemoryResources{async fetch({kind,filename}){const key=`${kind}:${filename}`;const data=Object.hasOwn(resources??{},key)?resources[key]:null;if(!data){resourceFailed=true;throw Error('Unsupported PDF resource.');}const decoded=atob(data);return Uint8Array.from(decoded,c=>c.charCodeAt(0));}}
export async function openPdf(file,mobile=false){if(!ready||!worker||doc||!(file instanceof Blob)||file.size>PDF_MAX||file.size<12)throw Error('Prepare the workspace and choose a PDF up to 12 MiB.');const g=gen;try{const a=new Uint8Array(await file.arrayBuffer());if(g!==gen)throw Error('Canceled.');const indicators=inspectPdf(a);task=lib.getDocument({data:a,worker,disableRange:true,disableStream:true,disableAutoFetch:true,useWorkerFetch:false,useWasm:false,enableXfa:false,enableScripting:false,isEvalSupported:false,stopAtErrors:true,disableWorkerRendering:true,disableFontFace:true,useSystemFonts:false,isImageDecoderSupported:false,isOffscreenCanvasSupported:true,maxImageSize:16_000_000,canvasMaxAreaInBytes:64*1024*1024,BinaryDataFactory:MemoryResources,standardFontDataUrl:'memory:/font/',cMapUrl:'memory:/cmap/',cMapPacked:true,verbosity:1});task.onPassword=update=>update(Error('Encrypted PDF not supported.'));const opened=await timeout(task.promise);if(g!==gen)throw Error('Canceled.');doc=opened;if(!Number.isSafeInteger(doc.numPages)||doc.numPages<1||doc.numPages>PDF_PAGES)throw Error('PDF must contain 1–12 pages.');if(doc.isPureXfa)throw Error('Dynamic XFA forms are not supported.');if(parserWarned)throw Error('PDF parser reported incomplete or unsupported content.');const pages=[];let total=0;const cap=mobile?2_000_000:PDF_PAGE_PIXELS;for(let i=1;i<=doc.numPages;i++){const p=await timeout(doc.getPage(i));if(g!==gen)throw Error('Canceled.');const v=p.getViewport({scale:1});const d=pageDimensions(v.width,v.height,cap);total+=d.width*d.height;if(total>(mobile?12_000_000:PDF_TOTAL_PIXELS))throw Error('PDF exceeds the total page pixel budget. Split into smaller documents.');pages.push(d);p.cleanup();}return{pages,indicators,size:file.size};}catch(e){if(g===gen)clearEngine();throw Error(e?.message==='Encrypted PDF not supported.'?e.message:(e?.name==='PasswordException'?'Encrypted PDF not supported.':e?.message??'PDF could not be opened.'));}}
export async function renderPdfPage(index,dim){if(!doc||!ready)throw Error('Open a PDF first.');const g=gen;let canvas;resourceFailed=false;try{const p=await timeout(doc.getPage(index+1));if(g!==gen)throw Error('Canceled.');const vp=p.getViewport({scale:dim.scale});canvas=document.createElement('canvas');canvas.width=dim.width;canvas.height=dim.height;const ctx=canvas.getContext('2d',{alpha:false,willReadFrequently:true});ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);render=p.render({canvas,canvasContext:ctx,viewport:vp,background:'#ffffff',annotationMode:lib.AnnotationMode.DISABLE,intent:'display'});await timeout(render.promise);if(g!==gen||resourceFailed||parserWarned)throw Error('PDF renderer reported incomplete or unsupported content.');render=null;p.cleanup();return canvas;}catch(e){if(canvas){canvas.width=1;canvas.height=1;}if(g===gen)clearEngine();throw e;}}
// A caller-provided PDFWorker is not owned by the document loading task.
// Destroy only the completed source document; retain the already prepared
// worker and in-memory resource tables for the next file in this session.
export async function closePdf(){
 if(!ready||!doc||!task)throw Error('No opened PDF.');
 const g=gen;
 try{await timeout(task.destroy(),15000);if(g!==gen)throw Error('Canceled.');doc=null;task=null;render=null;resourceFailed=false;parserWarned=false;}
 catch(e){if(g===gen)clearEngine();throw Error('Could not close the source document safely.');}
}
// Explicit text-layer read. Never called by raster rendering or OCR extraction.
export async function readTextLayer(index){
 if(!ready||!doc||!Number.isSafeInteger(index)||index<0||index>=doc.numPages)throw Error('Open a PDF first.');
 const g=gen,start=performance.now(),items=[];let reader=null,chars=0;
 try{
  const page=await timeout(doc.getPage(index+1),15000);if(g!==gen)throw Error('Canceled.');
  reader=page.streamTextContent({includeMarkedContent:false,disableNormalization:true}).getReader();
  for(;;){
   const remaining=30000-(performance.now()-start);if(remaining<=0)throw Error('Text layer read timed out.');
   const {done,value}=await timeout(reader.read(),remaining);if(g!==gen)throw Error('Canceled.');
   if(done)break;
   for(const item of value?.items??[]){if(typeof item?.str!=='string')continue;chars+=item.str.length+1;if(chars>20_000||items.length>=20_000)throw Error('Source text layer exceeds 20,000 characters or items per page.');items.push({str:item.str,hasEOL:!!item.hasEOL});}
  }
  if(parserWarned)throw Error('Text layer parser reported unsupported content.');return items;
 }finally{try{if(reader)await timeout(reader.cancel(),2000);}catch{}try{reader?.releaseLock();}catch{}}
}
export async function readTagHint(){
 if(!ready||!doc)throw Error('Open a PDF first.');
 try{const v=await timeout(doc.getMarkInfo(),10000);return v?.Marked===true?true:v?.Marked===false?false:null;}catch{return null;}
}
// Verify newly authored PDFs only: output must have no attachments, launch action,
// JavaScript, unexpected form fields, or bookmark destinations other than pages.
export async function readAuthoredStructure(){
 if(!ready||!doc)throw Error('Open a PDF first.');
 const g=gen,[attachments,openAction,actions,fields,outline,hasJs]=await timeout(Promise.all([doc.getAttachments(),doc.getOpenAction(),doc.getJSActions(),doc.getFieldObjects(),doc.getOutline(),doc.hasJSActions()]),20000);
 if(g!==gen||parserWarned)throw Error('Authored output parser rejected the PDF.');
 if(collectionEntries(attachments).length||openAction||collectionEntries(actions).length||hasJs)throw Error('Unexpected active objects in authored PDF.');
 const bookmarks=[];
 for(const item of outline??[]){
  if(item.items?.length||item.url||item.unsafeUrl||typeof item.title!=='string'||!Array.isArray(item.dest)||item.dest.length<2||!item.dest[0]||typeof item.dest[0]!=='object')throw Error('Unexpected authored bookmark structure.');
  bookmarks.push({title:item.title,page:await timeout(doc.getPageIndex(item.dest[0]),10000)});
 }
 const formFields=collectionEntries(fields).map(([name,entries])=>{if(!Array.isArray(entries)||entries.length<1||entries.length>2)throw Error('Unexpected authored form widget count.');const widgets=entries.filter(f=>['text','checkbox'].includes(f?.type)),parents=entries.filter(f=>f?.type==='');if(widgets.length!==1||parents.length>1||widgets.length+parents.length!==entries.length)throw Error('Unexpected authored form widget hierarchy.');const f=widgets[0];if(parents.length){const p=parents[0];if(collectionEntries(p.actions).length||!Array.isArray(p.kidIds)||p.kidIds.length!==1||p.kidIds[0]!==f.id)throw Error('Unexpected authored form parent behavior.');}if(collectionEntries(f.actions).length||f.hidden||f.editable!==true||f.type==='text'&&!['',null,undefined].includes(f.value)||f.type==='checkbox'&&!['Off',null,undefined].includes(f.value))throw Error('Unexpected authored form field behavior.');return {name,type:f.type};});
 return {bookmarks,formFields};
}
// Independently check text-painting operator modes in a generated raster+text page.
export async function checkInvisibleText(index,expectText){
 if(!ready||!doc)throw Error('Open a PDF first.');
 const g=gen,page=await timeout(doc.getPage(index+1),15000),list=await timeout(page.getOperatorList({intent:'display',annotationMode:lib.AnnotationMode.DISABLE}),30000);
 if(g!==gen||parserWarned)throw Error('Authored output parser rejected page operators.');
 const OPS=lib.OPS,shows=new Set([OPS.showText,OPS.showSpacedText,OPS.nextLineShowText,OPS.nextLineSetSpacingShowText]);let mode=0,count=0;const stack=[];
 for(let i=0;i<list.fnArray.length;i++){
  const fn=list.fnArray[i];if(fn===OPS.save)stack.push(mode);
  else if(fn===OPS.restore)mode=stack.pop()??0;
  else if(fn===OPS.setTextRenderingMode)mode=list.argsArray[i]?.[0];
  else if(shows.has(fn)){count++;if(mode!==3)throw Error('Generated search text is not invisible.');}
 }
 if(!!count!==!!expectText)throw Error('Unexpected text layer in generated page.');
 return true;
}
