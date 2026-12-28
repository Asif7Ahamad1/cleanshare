/* Dedicated classic worker. Static, pinned vendor assets load before any input. */
importScripts('/assets/protected-pdf/vendor/pdf-lib.min.js','/assets/protected-pdf/vendor/pdf-encrypt.umd.js');
let plain=null,info=null,busy=false,active=0;
const libs=Promise.all([import('./preflight.mjs'),import('./file-tools-core.mjs'),import('./pdf-core.mjs'),import('./protected-pdf-core.mjs')]);
function canvas(w,h){const c=new OffscreenCanvas(w,h),ctx=c.getContext('2d',{alpha:false,colorSpace:'srgb',willReadFrequently:true});if(!ctx)throw Error('Local canvas unavailable.');return {c,ctx};}
function clear(){plain?.fill(0);plain=null;info=null;active=0;}
function release(c){if(c){c.width=1;c.height=1;}}
async function prepare(file,mobile){
 const [{prepareDecode,MAX_BYTES,MAX_PIXELS,MOBILE_PIXELS},{fitPixels,pageForImage},{packPage,buildRasterPdf,verifyRasterPdf}]=await libs;
 if(!(file instanceof Blob)||!file.size||file.size>MAX_BYTES)throw Error('Choose one supported JPEG or PNG up to 20 MiB.');
 const {info:source,bytes}=prepareDecode(new Uint8Array(await file.arrayBuffer()),mobile?MOBILE_PIXELS:MAX_PIXELS);
 let bmp,c,oriented,previewCanvas;
 try{
  bmp=await createImageBitmap(new Blob([bytes],{type:source.kind==='png'?'image/png':'image/jpeg'}),{imageOrientation:'none',colorSpaceConversion:'default'});
  if(bmp.width!==source.width||bmp.height!==source.height)throw Error('Image dimensions do not match the source.');
  if(source.orientation!==1){
   const w=bmp.width,h=bmp.height,turn=source.orientation>=5;let v=canvas(turn?h:w,turn?w:h);oriented=v.c;
   v.ctx.fillStyle='#fff';v.ctx.fillRect(0,0,oriented.width,oriented.height);
   v.ctx.setTransform(...{2:[-1,0,0,1,w,0],3:[-1,0,0,-1,w,h],4:[1,0,0,-1,0,h],5:[0,1,1,0,0,0],6:[0,1,-1,0,h,0],7:[0,-1,-1,0,h,w],8:[0,-1,1,0,0,w]}[source.orientation]);
   v.ctx.drawImage(bmp,0,0);
  }
  const img=oriented||bmp,d=fitPixels(img.width,img.height,mobile?2_000_000:4_000_000),v=canvas(d.width,d.height);c=v.c;
  v.ctx.fillStyle='#fff';v.ctx.fillRect(0,0,c.width,c.height);v.ctx.imageSmoothingQuality='high';v.ctx.drawImage(img,0,0,c.width,c.height);
  const page=pageForImage(c.width,c.height),p=await packPage(v.ctx.getImageData(0,0,c.width,c.height).data,c.width,c.height,page.pointWidth,page.pointHeight);
  const a=buildRasterPdf([p]);await verifyRasterPdf(a,[p]);
  const scale=Math.min(1,700/Math.max(c.width,c.height)),pv=canvas(Math.max(1,Math.round(c.width*scale)),Math.max(1,Math.round(c.height*scale)));previewCanvas=pv.c;pv.ctx.drawImage(c,0,0,previewCanvas.width,previewCanvas.height);
  const preview=await previewCanvas.convertToBlob({type:'image/png'});
  clear();plain=a;info={width:c.width,height:c.height,originalWidth:img.width,originalHeight:img.height,pointWidth:p.pointWidth,pointHeight:p.pointHeight,metadata:source.categories,originalBytes:file.size,preview};
  return info;
 }finally{bmp?.close();bytes.fill(0);release(c);release(oriented);release(previewCanvas);}
}
// Input created solely by the bounded renderer and packPage; arbitrary PDFs
// cannot be passed into the vendor encryption parser.
async function preparePdfPages(pages){
 const [,,{buildRasterPdf,verifyRasterPdf},{PROTECTED_PDF_MAX}]=await libs;
 if(!Array.isArray(pages)||!pages.length||pages.length>12)throw Error('Choose a PDF with 1–12 pages.');
 const a=buildRasterPdf(pages);
 try{await verifyRasterPdf(a,pages);if(a.length>PROTECTED_PDF_MAX-65536)throw Error('Reconstructed PDF exceeds protected output budget. Split into smaller files.');}
 catch(e){a.fill(0);throw e;}
 clear();plain=a;info={kind:'pdf',pagesCount:pages.length};
 return info;
}
async function describeEncrypted(a){
 const {PDFDocument,PDFName}=self.PDFLib,doc=await PDFDocument.load(a,{ignoreEncryption:true,updateMetadata:false});
 if(!doc.isEncrypted)throw Error('No PDF encryption was found.');
 const dict=doc.context.lookup(doc.context.trailerInfo.Encrypt);
 const get=(obj,k)=>obj.lookup(PDFName.of(k)),cf=get(get(dict,'CF'),'StdCF'),desc={};
 for(const k of ['V','R','Length'])desc[k]=get(dict,k).asNumber();
 for(const k of ['Filter','StmF','StrF'])desc[k]=get(dict,k).toString();
 desc.CFM=get(cf,'CFM').toString();desc.AuthEvent=get(cf,'AuthEvent').toString();desc.CFLength=get(cf,'Length').asNumber();desc.EncryptMetadata=get(dict,'EncryptMetadata').asBoolean();
 for(const k of ['UE','OE','U','O','Perms'])desc[k]=get(dict,k).asBytes().length;
 return desc;
}
async function encrypt(password,repeat){
 const [,,,{validatePDFPassword,assertAES6,PROTECTED_PDF_MAX}]=await libs;
 if(!plain||!info)throw Error('Choose a photo or PDF first.');validatePDFPassword(password,repeat);
 let tagged;
 try{
  // Only our previously verified raster PDF is passed to these libraries, never an arbitrary source PDF.
  const {PDFDocument,PDFName,PDFNumber}=self.PDFLib;
  const pdf=await PDFDocument.load(plain,{updateMetadata:false});
  pdf.catalog.set(PDFName.of('Extensions'),pdf.context.obj({ADBE:{BaseVersion:PDFName.of('1.7'),ExtensionLevel:PDFNumber.of(8)}}));
  tagged=await pdf.save({useObjectStreams:false,updateFieldAppearances:false});
  const ownerBytes=crypto.getRandomValues(new Uint8Array(32)),owner=Array.from(ownerBytes,x=>x.toString(16).padStart(2,'0')).join('');ownerBytes.fill(0);
  const result=await self.PDFEncrypt.encryptPDF(tagged,password,{algorithm:'AES-256',ownerPassword:owner});
  if(!(result instanceof Uint8Array)||!result.length||result.length>PROTECTED_PDF_MAX)throw Error('Protected PDF exceeds the allowed output size.');
  assertAES6(await describeEncrypted(result));
  return result;
 }finally{tagged?.fill(0);password='';repeat='';}
}
self.onmessage=async({data:m})=>{
 if(!m||!Number.isSafeInteger(m.id)||!['inspect','inspect-pdf','encrypt','clear'].includes(m.type)||busy)return;
 busy=true;
 try{
  if(m.type==='clear'){clear();self.postMessage({type:'cleared',id:m.id});}
  else if(m.type==='inspect'){clear();const details=await prepare(m.file,m.mobile===true);active=m.id;self.postMessage({type:'inspected',id:m.id,details});}
  else if(m.type==='inspect-pdf'){clear();const details=await preparePdfPages(m.pages);active=m.id;self.postMessage({type:'inspected',id:m.id,details});}
  else{
   if(m.source!==active||!plain)throw Error('Select the photo again.');
   const out=await encrypt(m.password,m.repeat);
   self.postMessage({type:'encrypted',id:m.id,bytes:out,pointWidth:info.pointWidth,pointHeight:info.pointHeight},[out.buffer]);
  }
 }catch(e){if(m.type==='inspect'||m.type==='inspect-pdf')clear();self.postMessage({type:'error',id:m.id,message:m.type==='encrypt'?'Could not create a verified encrypted PDF. Check password settings and try again.':(e?.message||'Unable to process photo.')});}
 finally{busy=false;}
};
libs.then(()=>{if(!self.PDFLib?.PDFDocument||!self.PDFEncrypt?.encryptPDF)throw Error('Encryption library unavailable.');self.postMessage({type:'ready'});}).catch(()=>self.postMessage({type:'fatal'}));
