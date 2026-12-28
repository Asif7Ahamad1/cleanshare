let w=null,pending=null,ready=false,seq=0,gen=0;
export const isOcrReady=()=>ready;
export function stopOcr(){
 gen++;ready=false;w?.terminate();w=null;
 if(pending){const p=pending;pending=null;clearTimeout(p.timer);p.reject(Error('Text extraction canceled.'));}
}
function call(action,payload,ms=60000){
 if(!w||pending)throw Error('OCR worker is not available.');
 return new Promise((resolve,reject)=>{
  const jobId=String(++seq),timer=setTimeout(()=>stopOcr(),ms);pending={jobId,action,resolve,reject,timer};
  try{w.postMessage({workerId:'cleanshare-documents',jobId,action,payload});}catch(e){stopOcr();}
 });
}
function from64(s){return Uint8Array.from(atob(s),v=>v.charCodeAt(0));}
export async function prepareOcr(){
 stopOcr();const g=gen;
 try{
  const [eng,hin]=await Promise.all([import('./ocr/eng.mjs'),import('./ocr/hin.mjs')]);if(g!==gen)throw Error('Canceled.');
  const instance=new Worker('/assets/ocr/worker.min.js');w=instance;
  instance.onmessage=({data:m})=>{
   if(w!==instance||!pending||!m||m.jobId!==pending.jobId||m.action!==pending.action||m.status==='progress')return;
   const p=pending;pending=null;clearTimeout(p.timer);
   if(m.status==='resolve')p.resolve(m.data);else p.reject(Error('Local OCR could not complete.'));
  };
  instance.onerror=()=>{if(w===instance)stopOcr();};
  await call('load',{options:{corePath:location.origin+'/assets/ocr/tesseract-core-lstm.wasm.js',lstmOnly:true,logging:false}});
  await call('loadLanguage',{langs:[{code:'eng',data:from64(eng.default)},{code:'hin',data:from64(hin.default)}],options:{cacheMethod:'none',gzip:true,lstmOnly:true}});
  await call('initialize',{langs:'eng+hin',oem:1,config:{}});
  // Default page segmentation treats ordinary document text as blocks.
  await call('setParameters',{params:{tessedit_pageseg_mode:'3'}});
  if(g!==gen)throw Error('Canceled.');ready=true;
 }catch(e){if(g===gen)stopOcr();throw e;}
}
export async function recognizeText(blob){
 if(!ready||!(blob instanceof Blob)||!blob.size||blob.size>32*1024*1024)throw Error('Prepare local OCR first, and use a smaller raster.');
 const g=gen,image=new Uint8Array(await blob.arrayBuffer());if(g!==gen)throw Error('Canceled.');
 const data=await call('recognize',{image,options:{},output:{text:true,blocks:false}},60000);
 if(g!==gen)throw Error('Canceled.');
 if(typeof data?.text!=='string')throw Error('OCR did not return text.');
 if(data.text.length>200000)throw Error('Extracted text exceeds 200,000 characters. Use fewer pages.');
 return data.text;
}
