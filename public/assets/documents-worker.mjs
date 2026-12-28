import './ocr/jsQR.js';
import {prepareDecode,MAX_BYTES,MAX_PIXELS,MOBILE_PIXELS} from './preflight.mjs';
import {fitPixels} from './file-tools-core.mjs';
import {canonicalizePng} from './verify.mjs';
import {parseCsv,cleanCsv,inspectOffice,qrMatrix,qrCanvasPixels,qrPayloadType} from './documents-core.mjs';
let csvRows=null,busy=false;
async function imageRaster(file,mobile){
 if(!(file instanceof Blob)||!file.size||file.size>MAX_BYTES)throw Error('Choose one JPEG or PNG up to 20 MiB.');
 const {info,bytes}=prepareDecode(new Uint8Array(await file.arrayBuffer()),mobile?MOBILE_PIXELS:MAX_PIXELS);
 const bmp=await createImageBitmap(new Blob([bytes],{type:info.kind==='png'?'image/png':'image/jpeg'}),{imageOrientation:'none',colorSpaceConversion:'default'});
 let canvas;
 try{
  if(bmp.width!==info.width||bmp.height!==info.height)throw Error('Unexpected decoded dimensions.');
  const w=bmp.width,h=bmp.height,rotate=info.orientation>=5,d=fitPixels(rotate?h:w,rotate?w:h,mobile?2_000_000:4_000_000);
  canvas=new OffscreenCanvas(d.width,d.height);const ctx=canvas.getContext('2d',{alpha:false,willReadFrequently:true});
  if(!ctx)throw Error('Canvas is unavailable.');
  ctx.fillStyle='#fff';ctx.fillRect(0,0,d.width,d.height);
  ctx.scale(d.width/(rotate?h:w),d.height/(rotate?w:h));ctx.transform(...{1:[1,0,0,1,0,0],2:[-1,0,0,1,w,0],3:[-1,0,0,-1,w,h],4:[1,0,0,-1,0,h],5:[0,1,1,0,0,0],6:[0,1,-1,0,h,0],7:[0,-1,-1,0,h,w],8:[0,-1,1,0,0,w]}[info.orientation]);
  ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';ctx.drawImage(bmp,0,0);
  return {canvas,ctx};
 }catch(e){if(canvas){canvas.width=1;canvas.height=1;}throw e;}
 finally{bmp.close();}
}
async function run(m){
 if(m.type==='reset'){csvRows=null;return {};}
 if(m.type==='csv-parse'){
  csvRows=null;if(!(m.file instanceof Blob)||m.file.size>5*1024*1024)throw Error('Choose a UTF-8 CSV up to 5 MiB.');
  let s;try{s=new TextDecoder('utf-8',{fatal:true}).decode(await m.file.arrayBuffer());}catch{throw Error('CSV must be UTF-8.');}
  csvRows=parseCsv(s);return {headers:csvRows[0].map((h,i)=>({index:i,label:h.slice(0,120)})),rows:csvRows.length-1};
 }
 if(m.type==='csv-export'){if(!csvRows)throw Error('Choose a CSV first.');const {text,...summary}=cleanCsv(csvRows,m.columns);return {blob:new Blob([text],{type:'text/csv;charset=utf-8'}),...summary};}
 if(m.type==='office'){
  if(!(m.file instanceof Blob)||m.file.size>20*1024*1024)throw Error('Choose one Office document up to 20 MiB.');
  return await inspectOffice(new Uint8Array(await m.file.arrayBuffer()));
 }
 if(m.type==='qr-generate'){
  const matrix=qrMatrix(m.text),{data,width}=qrCanvasPixels(matrix,10);
  const decoded=self.jsQR(data,width,width,{inversionAttempts:'dontInvert'});
  if(!decoded||decoded.data!==m.text)throw Error('Generated QR did not verify. Try shorter text.');
  const c=new OffscreenCanvas(width,width),ctx=c.getContext('2d',{alpha:false});
  try{
   ctx.putImageData(new ImageData(data,width,width),0,0);
   const b=await c.convertToBlob({type:'image/png'});if(b.type!=='image/png')throw Error('PNG encoding unavailable.');
   const clean=new Blob([canonicalizePng(new Uint8Array(await b.arrayBuffer()),width,width)],{type:'image/png'});
   const check=await createImageBitmap(clean);
   try{if(check.width!==width||check.height!==width)throw Error('PNG dimensions differ.');ctx.clearRect(0,0,width,width);ctx.drawImage(check,0,0);const verify=ctx.getImageData(0,0,width,width);if(self.jsQR(verify.data,width,width,{inversionAttempts:'dontInvert'})?.data!==m.text)throw Error('Output PNG did not verify.');}
   finally{check.close();}
   return {blob:clean,width,verified:true};
  }
  finally{c.width=1;c.height=1;}
 }
 if(m.type==='image-raster'||m.type==='qr-inspect'){
  const {canvas,ctx}=await imageRaster(m.file,m.mobile===true);
  try{
   if(m.type==='image-raster')return {blob:await canvas.convertToBlob({type:'image/png'})};
   const data=ctx.getImageData(0,0,canvas.width,canvas.height);
   const hit=self.jsQR(data.data,data.width,data.height,{inversionAttempts:'attemptBoth'});
   if(!hit||typeof hit.data!=='string')throw Error('No readable QR code found. Use a sharp, centered image with a quiet border.');
   if(hit.data.length>10000)throw Error('QR payload exceeds preview limit.');
   return {payload:hit.data,kind:qrPayloadType(hit.data)};
  }finally{canvas.width=1;canvas.height=1;}
 }
 throw Error('Unsupported document action.');
}
self.onmessage=async({data:m})=>{
 if(!m||!Number.isSafeInteger(m.id))return;
 if(busy){self.postMessage({id:m.id,error:'Another document operation is running.'});return;}
 busy=true;
 try{self.postMessage({id:m.id,result:await run(m)});}
 catch(e){self.postMessage({id:m.id,error:e?.message??'Document processing failed.'});}
 finally{busy=false;}
};
self.postMessage({ready:true});
