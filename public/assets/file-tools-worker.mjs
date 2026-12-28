import {prepareDecode,MAX_PIXELS,MOBILE_PIXELS,MAX_BYTES} from './preflight.mjs';
import {fitPixels,pageForImage,canonicalJpeg,targetBytes} from './file-tools-core.mjs';
import {packPage,buildRasterPdf,verifyRasterPdf,PDF_OUTPUT_MAX} from './pdf-core.mjs';
import {resolveSize,cropRect,qualityDetails,similarPhoto,printGrid,checkForm,chooseRaster,outputName,buildImageZip,canonicalWebp,comparePixels} from './image-suite-core.mjs';
import {canonicalizePng,verifyCleanPng} from './verify.mjs';
import {validateCorners,warpPerspective,suggestCorners,recommendCandidate} from './image-advanced-core.mjs';
const MAX_BATCH=100*1024*1024;
function canvas(w,h){
 const c=new OffscreenCanvas(w,h),ctx=c.getContext('2d',{alpha:false,colorSpace:'srgb',willReadFrequently:true});
 if(!ctx)throw Error('Canvas unavailable in this browser.');return {c,ctx};
}
function release(c){c.width=1;c.height=1;}
async function openImage(file,cap,withHash=false){
 if(!(file instanceof Blob)||!file.size||file.size>MAX_BYTES)throw Error('Select a JPEG or PNG up to 20 MiB.');
 const original=new Uint8Array(await file.arrayBuffer());
 const {info,bytes}=prepareDecode(original,cap);
 const hash=withHash?Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',original)),x=>x.toString(16).padStart(2,'0')).join(''):null;
 let bmp=await createImageBitmap(new Blob([bytes],{type:info.kind==='png'?'image/png':'image/jpeg'}),{imageOrientation:'none',colorSpaceConversion:'default'});
 if(bmp.width!==info.width||bmp.height!==info.height){bmp.close();throw Error('Decoded image dimensions differ.');}
 if(info.orientation!==1){
  const w=bmp.width,h=bmp.height,rotate=info.orientation>=5,{c,ctx}=canvas(rotate?h:w,rotate?w:h);
  try{
   ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);
   ctx.setTransform(...{2:[-1,0,0,1,w,0],3:[-1,0,0,-1,w,h],4:[1,0,0,-1,0,h],5:[0,1,1,0,0,0],6:[0,1,-1,0,h,0],7:[0,-1,-1,0,h,w],8:[0,-1,1,0,0,w]}[info.orientation]);
   ctx.drawImage(bmp,0,0);const b=c.transferToImageBitmap();bmp.close();bmp=b;
  }catch(e){bmp.close();throw e;}finally{release(c);}
 }
 return {bmp,info:{kind:info.kind,width:bmp.width,height:bmp.height,bytes:file.size,categories:info.categories,hash}};
}
function draw(bmp,w,h){
 const {c,ctx}=canvas(w,h);ctx.fillStyle='#fff';ctx.fillRect(0,0,w,h);ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';ctx.drawImage(bmp,0,0,w,h);return {c,ctx};
}
async function preview(bmp){
 const s=Math.min(1,320/Math.max(bmp.width,bmp.height)),{c}=draw(bmp,Math.max(1,Math.round(bmp.width*s)),Math.max(1,Math.round(bmp.height*s)));
 try{return await c.convertToBlob({type:'image/png'});}finally{release(c);}
}
function validate(files,mode){
 if(!Array.isArray(files)||files.length<1||files.length>12||files.some(f=>!(f instanceof Blob)||!f.size||f.size>MAX_BYTES)||files.reduce((n,f)=>n+f.size,0)>MAX_BATCH)throw Error('Choose 1–12 JPEG or PNG images (100 MiB total), up to 20 MiB each.');
}
function analyse(bmp){
 const w=Math.max(9,Math.min(64,bmp.width)),h=Math.max(8,Math.min(64,bmp.height)),{c,ctx}=draw(bmp,w,h);
 try{return qualityDetails(ctx.getImageData(0,0,w,h).data,w,h,bmp.width,bmp.height);}finally{release(c);}
}
function suggestPage(bmp){
 const scale=Math.min(1,128/Math.max(bmp.width,bmp.height)),w=Math.max(8,Math.round(bmp.width*scale)),h=Math.max(8,Math.round(bmp.height*scale)),{c,ctx}=draw(bmp,w,h);
 try{return suggestCorners(ctx.getImageData(0,0,w,h).data,w,h);}finally{release(c);}
}
function rectify(bmp,corners,pixelCap){
 const {c,ctx}=draw(bmp,bmp.width,bmp.height);
 let output=null;
 try{
  const v=warpPerspective(ctx.getImageData(0,0,bmp.width,bmp.height).data,bmp.width,bmp.height,corners,pixelCap);
  const out=canvas(v.width,v.height);output=out.c;out.ctx.putImageData(new ImageData(v.rgba,v.width,v.height),0,0);
  return output.transferToImageBitmap();
 }finally{release(c);if(output)release(output);}
}
const mime={jpeg:'image/jpeg',png:'image/png',webp:'image/webp'};
function transformed(bmp,w,h,opt){
 const {c,ctx}=canvas(w,h);
 try{
  ctx.fillStyle='#fff';ctx.fillRect(0,0,w,h);ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
  const r=opt.crop?cropRect(bmp.width,bmp.height,w,h,opt.xBias,opt.yBias):{x:0,y:0,width:bmp.width,height:bmp.height};
  if(opt.tilt){ctx.translate(w/2,h/2);ctx.rotate(opt.tilt*Math.PI/180);ctx.translate(-w/2,-h/2);}
  ctx.drawImage(bmp,r.x,r.y,r.width,r.height,0,0,w,h);ctx.setTransform(1,0,0,1,0,0);
  if(opt.contrast){const image=ctx.getImageData(0,0,w,h),a=image.data;for(let i=0;i<a.length;i+=4){
   const grey=.299*a[i]+.587*a[i+1]+.114*a[i+2],value=Math.max(0,Math.min(255,(grey-128)*1.55+138));a[i]=a[i+1]=a[i+2]=value;
  }ctx.putImageData(image,0,0);}
  return c;
 }catch(e){release(c);throw e;}
}
function imageOptions(opt={}){
 const kind=opt.kind??'jpeg';if(!Object.hasOwn(mime,kind))throw Error('Choose an output format.');
 const width=opt.width??0,height=opt.height??0,xBias=opt.xBias??50,yBias=opt.yBias??50,tilt=opt.tilt??0,quality=opt.quality??90;
 if(![width,height].every(x=>Number.isSafeInteger(x)&&x>=0&&x<=8192)||![xBias,yBias].every(x=>Number.isFinite(x)&&x>=0&&x<=100)||!Number.isFinite(tilt)||Math.abs(tilt)>15||!Number.isSafeInteger(quality)||quality<28||quality>95)throw Error('Invalid image settings.');
 if(opt.crop&&(!width||!height))throw Error('Enter both crop dimensions.');
 return {kind,width,height,xBias,yBias,tilt,quality,lock:opt.lock!==false,crop:opt.crop===true,contrast:opt.contrast===true,fixed:opt.fixed===true,useTarget:opt.useTarget!==false,prefix:opt.prefix??'',rule:opt.rule??null,perspective:opt.perspective==null?null:validateCorners(opt.perspective)};
}
async function canonicalOutput(raw,w,h,kind){
 if(raw.type!==mime[kind])throw Error('This browser does not support the requested output format.');
 if(raw.size>MAX_BYTES)return raw; // oversized candidate: never exported
 const bytes=new Uint8Array(await raw.arrayBuffer());
 const out=kind==='jpeg'?canonicalJpeg(bytes,w,h):kind==='png'?canonicalizePng(bytes,w,h):canonicalWebp(bytes,w,h);
 return new Blob([out],{type:mime[kind]});
}
async function verifyOutput(blob,w,h,kind){
 if(blob.size>MAX_BYTES||blob.type!==mime[kind])throw Error('Output exceeds the 20 MiB limit.');
 const bytes=new Uint8Array(await blob.arrayBuffer());
 if(kind==='png')verifyCleanPng(bytes,w,h);
 else if((kind==='jpeg'?canonicalJpeg(bytes,w,h):canonicalWebp(bytes,w,h)).length!==bytes.length)throw Error('Unexpected output metadata.');
 const check=await createImageBitmap(blob);
 try{if(check.width!==w||check.height!==h)throw Error('Output decoding failed.');return analyse(check).warnings;}
 finally{check.close();}
}
async function compress(file,cap,kb,opt){
 const options=imageOptions(opt),target=options.useTarget?targetBytes(kb):null,{bmp,info}=await openImage(file,cap);
 let current=null,lastW=0,lastH=0,source=bmp;
 try{
  if(options.perspective)source=rectify(bmp,options.perspective,cap===MOBILE_PIXELS?2e6:4e6);
  const dims=resolveSize(source.width,source.height,options.width,options.height,options.lock&&!options.crop,cap);
  const encode=async(w,h,q)=>{
   if(!current||w!==lastW||h!==lastH){if(current)release(current);current=transformed(source,w,h,options);lastW=w;lastH=h;}
   return canonicalOutput(await current.convertToBlob({type:mime[options.kind],quality:q}),w,h,options.kind);
  };
  const result=target?await chooseRaster(dims.width,dims.height,target,encode,options.fixed,options.kind!=='png'):{width:dims.width,height:dims.height,quality:options.kind==='png'?1:options.quality/100,blob:await encode(dims.width,dims.height,options.quality/100)};
  if(target&&result.blob.size>target)throw Error('Output exceeds your target.');
  const warnings=await verifyOutput(result.blob,result.width,result.height,options.kind);
  const summary={kind:options.kind,width:result.width,height:result.height,quality:Math.round(result.quality*100),originalWidth:info.width,originalHeight:info.height,originalBytes:file.size,target,bytes:result.blob.size,warnings,rectified:!!options.perspective};
  if(options.rule)summary.form=checkForm(summary,options.rule);
  return {blob:result.blob,summary};
 }finally{if(source!==bmp)source.close();bmp.close();if(current)release(current);}
}
async function batchCompress(files,cap,m,id){
 if(m.options?.perspective&&files.length!==1)throw Error('Perspective correction requires exactly one image.');
 const outputs=[];let total=0;
 for(let i=0;i<files.length;i++){
  self.postMessage({type:'progress',id,message:'Processing image '+(i+1)+' of '+files.length+'…'});
  const out=await compress(files[i],cap,m.kb,m.options);total+=out.blob.size;if(total>64*1024*1024-4096)throw Error('Batch output exceeds the 64 MiB archive limit.');
  out.name=outputName(m.options?.prefix??'',i+1,out.summary.kind);outputs.push(out);
 }
 if(outputs.length===1)return {...outputs[0],summary:outputs[0].summary};
 const blob=await buildImageZip(outputs);
 return {blob,outputs:outputs.map(o=>({name:o.name,summary:o.summary})),summary:{count:outputs.length,bytes:blob.size,allForm:outputs.every(o=>o.summary.form?.ok!==false),totalOriginal:files.reduce((n,f)=>n+f.size,0)}};
}
async function recommend(files,cap,m,id){
 if(files.length!==1||m.options?.useTarget===false)throw Error('Choose one image and enable the size target to compare formats.');
 const target=targetBytes(m.kb),candidates=[];
 for(const kind of ['jpeg','png','webp']){
  self.postMessage({type:'progress',id,message:'Measuring '+kind.toUpperCase()+' candidate under the same byte limit…'});
  try{const out=await compress(files[0],cap,m.kb,{...m.options,kind});candidates.push(out.summary);}
  catch(e){candidates.push({kind,error:String(e?.message??'Encoding failed.').slice(0,150)});}
 }
 return {candidates,recommended:recommendCandidate(candidates,target)?.kind??null,target};
}
async function compose(files,cap,opt,mobile,id){
 const kind=opt?.sheetKind==='png'?'png':'pdf',repeat=opt?.repeat===true;
 if(repeat&&files.length!==1)throw Error('Choose one image for repeated photo sheets.');
 const count=repeat?opt.copies:files.length,grid=printGrid(opt?.tileWidth,opt?.tileHeight,opt?.gap,count,10);
 const bound=mobile?2e6:4e6,scale=Math.sqrt(bound/(210*297)),w=Math.floor(210*scale),h=Math.floor(297*scale),{c,ctx}=canvas(w,h);
 const native={width:w,height:h,pointWidth:210/25.4*72,pointHeight:297/25.4*72};
 try{
  ctx.fillStyle='#fff';ctx.fillRect(0,0,w,h);ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
  let repeated=null;
  try{
   if(repeat)repeated=(await openImage(files[0],cap)).bmp;
   for(let i=0;i<grid.tiles.length;i++){
    self.postMessage({type:'progress',id,message:'Drawing tile '+(i+1)+' of '+grid.tiles.length+'…'});
    const bmp=repeat?repeated:(await openImage(files[i],cap)).bmp;
    try{const t=grid.tiles[i],x=Math.round(t.x*w/210),y=Math.round(t.y*h/297),tw=Math.round((t.x+t.width)*w/210)-x,th=Math.round((t.y+t.height)*h/297)-y;
     if(repeat||opt.fill){const r=cropRect(bmp.width,bmp.height,tw,th,opt.xBias??50,opt.yBias??50);ctx.drawImage(bmp,r.x,r.y,r.width,r.height,x,y,tw,th);}
     else{const z=Math.min(tw/bmp.width,th/bmp.height),dw=bmp.width*z,dh=bmp.height*z;ctx.drawImage(bmp,x+(tw-dw)/2,y+(th-dh)/2,dw,dh);}
    }finally{if(!repeat)bmp.close();}
   }
  }finally{repeated?.close();}
  const thumbRaw=await c.convertToBlob({type:'image/png'}),thumbBytes=canonicalizePng(new Uint8Array(await thumbRaw.arrayBuffer()),w,h),previewBlob=new Blob([thumbBytes],{type:'image/png'});
  if(kind==='png'){
   if(previewBlob.size>MAX_BYTES)throw Error('Sheet exceeds the 20 MiB image limit. Choose smaller images.');
   return {blob:previewBlob,preview:previewBlob,name:'cleanshare-sheet.png',summary:{kind,count,bytes:previewBlob.size,width:w,height:h,grid}};
  }
  const packed=await packPage(ctx.getImageData(0,0,w,h).data,w,h,native.pointWidth,native.pointHeight),bytes=buildRasterPdf([packed]),s=await verifyRasterPdf(bytes,[packed]);
  return {blob:new Blob([bytes],{type:'application/pdf'}),preview:previewBlob,name:'cleanshare-sheet.pdf',summary:{kind,count,width:w,height:h,grid,...s}};
 }finally{release(c);}
}
async function compare(files,cap,mobile,opt){
 if(files.length!==2)throw Error('Choose exactly two images to compare.');
 const threshold=opt?.threshold,worst=mobile?2e6:4e6,left=await openImage(files[0],cap);
 let right=null,cl=null,cr=null;
 try{
  right=await openImage(files[1],cap);const w=left.bmp.width,h=left.bmp.height;
  if(w!==right.bmp.width||h!==right.bmp.height||w*h>worst)throw Error('Comparison requires matching decoded dimensions within '+(mobile?'2':'4')+' MP. Resize both images first if needed.');
  cl=draw(left.bmp,w,h);cr=draw(right.bmp,w,h);
  const diff=comparePixels(cl.ctx.getImageData(0,0,w,h).data,cr.ctx.getImageData(0,0,w,h).data,w,h,threshold);
  cl.ctx.putImageData(new ImageData(diff.rgba,w,h),0,0);
  const raw=await cl.c.convertToBlob({type:'image/png'}),blob=await canonicalOutput(raw,w,h,'png');
  await verifyOutput(blob,w,h,'png');
  return {blob,name:'cleanshare-image-comparison.png',summary:{kind:'png',bytes:blob.size,width:w,height:h,threshold,changed:diff.changed,total:diff.total}};
 }finally{left.bmp.close();right?.bmp.close();if(cl)release(cl.c);if(cr)release(cr.c);}
}
async function convert(files,cap,mobile,id){
 const pages=[];let total=0,compressed=0;
 // Equal per-page allocation ensures a bounded total for many-page jobs.
 const perPage=Math.min(mobile?2e6:4e6,Math.floor((mobile?12e6:24e6)/files.length));
 for(let i=0;i<files.length;i++){
  self.postMessage({type:'progress',id,message:'Rebuilding page '+(i+1)+' of '+files.length+'…'});
  const {bmp}=await openImage(files[i],cap);let c;
  try{
   const d=fitPixels(bmp.width,bmp.height,perPage),p=pageForImage(d.width,d.height),drawn=draw(bmp,d.width,d.height);c=drawn.c;
   const packed=await packPage(drawn.ctx.getImageData(0,0,d.width,d.height).data,d.width,d.height,p.pointWidth,p.pointHeight);
   total+=d.width*d.height;compressed+=packed.compressed.length;
   if(total>(mobile?12e6:24e6)||compressed>PDF_OUTPUT_MAX-32768)throw Error('PDF exceeds output budget. Select fewer or smaller images.');
   pages.push(packed);
  }finally{bmp.close();if(c)release(c);}
 }
 const bytes=buildRasterPdf(pages),summary=await verifyRasterPdf(bytes,pages);
 return {blob:new Blob([bytes],{type:'application/pdf'}),summary};
}
let busy=false;
self.onmessage=async({data:m})=>{
 if(!m||!Number.isSafeInteger(m.id)||!['inspect','compress','pdf','compose','compare','recommend'].includes(m.type))return;
 if(busy){self.postMessage({type:'error',id:m.id,message:'Another job is running.'});return;}
 busy=true;
 try{
  const cap=m.mobile===true?MOBILE_PIXELS:MAX_PIXELS;
  validate(m.files,m.mode);
  if(m.type==='inspect'){
   const items=[];
   for(const file of m.files){const {bmp,info}=await openImage(file,cap,true);try{const q=analyse(bmp),expected=info.kind==='jpeg'?/\.jpe?g$/i:/\.png$/i;items.push({...info,preview:await preview(bmp),quality:q.warnings,signature:q.signature,suggestedCorners:suggestPage(bmp),extensionMismatch:typeof file.name==='string'&&!expected.test(file.name)});}finally{bmp.close();}}
   // Raw file hashes stay in session memory; only duplicate indices are returned.
   const clean=items.map((item,i)=>{const {hash,signature,...rest}=item;return {...rest,exact:items.map((v,j)=>j!==i&&v.hash===hash?j:-1).filter(j=>j>=0),similar:items.map((v,j)=>j!==i&&v.hash!==hash&&similarPhoto(signature,v.signature)?j:-1).filter(j=>j>=0)};});
   self.postMessage({type:'inspected',id:m.id,items:clean});return;

  }else if(m.type==='recommend'){
   const out=await recommend(m.files,cap,m,m.id);self.postMessage({type:'recommendation',id:m.id,...out});
  }else{
   const out=m.type==='compress'?await batchCompress(m.files,cap,m,m.id):m.type==='compose'?await compose(m.files,cap,m.options,m.mobile===true,m.id):m.type==='compare'?await compare(m.files,cap,m.mobile===true,m.options):await convert(m.files,cap,m.mobile===true,m.id);
   self.postMessage({type:'done',id:m.id,...out});
  }
 }catch(e){self.postMessage({type:'error',id:m.id,message:e instanceof Error?e.message:'File processing failed.'});}
 finally{busy=false;}
};
self.postMessage({type:'ready'});
