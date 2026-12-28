let lib=null,raw=null,worker=null,task=null,generation=0,ready=false,warned=false,render=null;
const timeout=(p,ms=30000)=>{let t;return Promise.race([p,new Promise((_,reject)=>t=setTimeout(()=>reject(Error('PDF verification timed out.')),ms))]).finally(()=>clearTimeout(t));};
export function disposeVerifier(){generation++;ready=false;try{render?.cancel();}catch{}try{raw?.terminate();}catch{}try{worker?.destroy();}catch{}raw=worker=task=render=null;warned=false;}
export async function prepareVerifier(){
 disposeVerifier();const g=generation;
 try{
  lib=await import('./pdfjs/pdf.mjs');
  if(g!==generation||lib.version!=='6.5.438')throw Error('PDF verification engine unavailable.');
  const w=raw=new Worker('/assets/pdf-parser-worker.mjs',{type:'module'});
  w.addEventListener('message',e=>{if(raw===w&&e.data?.cleansharePdfWarning===true)warned=true;});
  await timeout(new Promise((resolve,reject)=>{
   const listen=e=>{if(e.data?.sourceName==='worker'&&e.data?.targetName==='main'&&e.data?.action==='ready'){w.removeEventListener('message',listen);if(!(e.data.data instanceof Uint8Array))reject(Error('Invalid verification engine handshake.'));else resolve();}};
   w.addEventListener('message',listen);w.addEventListener('error',()=>reject(Error('PDF verification engine failed.')),{once:true});
  }),15000);
  if(g!==generation)throw Error('Canceled.');
  worker=new lib.PDFWorker({port:w,verbosity:1});await timeout(worker.promise,15000);ready=true;
 }catch(e){if(g===generation)disposeVerifier();throw e;}
}
function begin(bytes,password){
 if(!ready||!worker)throw Error('Prepare the PDF verification engine.');
 return lib.getDocument({data:bytes.slice(),password,worker,disableRange:true,disableStream:true,disableAutoFetch:true,useWorkerFetch:false,useWasm:false,enableXfa:false,enableScripting:false,isEvalSupported:false,stopAtErrors:true,disableWorkerRendering:true,disableFontFace:true,useSystemFonts:false,maxImageSize:4_000_000,canvasMaxAreaInBytes:32*1024*1024,verbosity:1});
}
async function probe(bytes,password,expectedCode){
 const t=task=begin(bytes,password);
 let prompted=false,rejected=false;
 t.onPassword=(update,reason)=>{prompted=reason===expectedCode;update(Error('Verification password probe stopped.'));};
 try{await timeout(t.promise,30000);}catch{rejected=true;}
 finally{try{await timeout(t.destroy(),15000);}catch{}if(task===t)task=null;}
 if(!prompted||!rejected)throw Error('PDF did not require the expected opening password. No file produced.');
}
export async function verifyProtectedPdf(bytes,password,expected){
 const g=generation;
 try{
  warned=false;
  await probe(bytes,'',lib.PasswordResponses.NEED_PASSWORD);if(g!==generation)throw Error('Canceled.');
  const wrong='wrong-'+Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
  await probe(bytes,wrong,lib.PasswordResponses.INCORRECT_PASSWORD);if(g!==generation)throw Error('Canceled.');
  warned=false;
  const t=task=begin(bytes,password);t.onPassword=update=>update(Error('Generated password did not unlock the PDF.'));
  try{
   const pages=Array.isArray(expected?.pages)?expected.pages:[expected];
   if(!pages.length||pages.length>12)throw Error('Invalid reviewed page count.');
   const doc=await timeout(t.promise,30000);if(g!==generation||doc.numPages!==pages.length||doc.isPureXfa)throw Error('Unexpected output page structure.');
   for(let index=0;index<pages.length;index++){
    const comparison=pages[index];let bitmap,c,reference,page;
    try{
     page=await timeout(doc.getPage(index+1));const v=page.getViewport({scale:1});
     if(Math.abs(v.width-comparison.pointWidth)>.01||Math.abs(v.height-comparison.pointHeight)>.01)throw Error('Protected PDF page size changed.');
     bitmap=await createImageBitmap(comparison.preview);
     c=document.createElement('canvas');c.width=bitmap.width;c.height=bitmap.height;const ctx=c.getContext('2d',{alpha:false,willReadFrequently:true});ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);
     const vp=page.getViewport({scale:Math.min(c.width/v.width,c.height/v.height)});
     render=page.render({canvas:c,canvasContext:ctx,viewport:vp,background:'#ffffff',annotationMode:lib.AnnotationMode.DISABLE,intent:'display'});await timeout(render.promise,30000);render=null;
     reference=document.createElement('canvas');reference.width=c.width;reference.height=c.height;const rc=reference.getContext('2d',{alpha:false,willReadFrequently:true});rc.fillStyle='#fff';rc.fillRect(0,0,c.width,c.height);rc.drawImage(bitmap,0,0,vp.width,vp.height);
     const a=ctx.getImageData(0,0,c.width,c.height).data,b=rc.getImageData(0,0,c.width,c.height).data;let difference=0;
     for(let i=0;i<a.length;i+=4)difference+=Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2]);
     if(g!==generation||warned||difference/(c.width*c.height*3)>18)throw Error('Protected PDF did not render as expected on page '+(index+1)+'. No file produced.');
    }finally{bitmap?.close();if(c){c.width=1;c.height=1;}if(reference){reference.width=1;reference.height=1;}page?.cleanup();}
   }
  }finally{try{await timeout(t.destroy(),15000);}catch{}if(task===t)task=null;}
  if(g!==generation)throw Error('Canceled.');return true;
 }catch(e){if(g===generation)disposeVerifier();throw e;}
 finally{password='';}
}
