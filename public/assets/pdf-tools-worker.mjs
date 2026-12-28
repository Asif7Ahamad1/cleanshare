import {packPage,buildRasterPdf,verifyRasterPdf,PDF_OUTPUT_MAX,PDF_PAGE_PIXELS,PDF_TOTAL_PIXELS,PDF_PAGES} from './pdf-core.mjs';
import {targetBytes,makeGroups,rotatedDimensions,layoutDims,validateSettings,drawSheet,chooseTarget} from './pdf-tools-core.mjs';
import {canonicalizePng} from './verify.mjs';
import {canonicalJpeg} from './file-tools-core.mjs';
let active=false;
const send=(id,type,value={})=>self.postMessage({id,type,...value});
function verifySources(pages,mobile){
 if(!Array.isArray(pages)||pages.length<1||pages.length>PDF_PAGES)throw Error('Choose 1–12 pages.');
 let pixels=0;
 for(const p of pages){
  if(!(p.bitmap instanceof ImageBitmap)||p.bitmap.width<1||p.bitmap.height<1||p.bitmap.width>4096||p.bitmap.height>4096||p.bitmap.width*p.bitmap.height>(mobile?2_000_000:PDF_PAGE_PIXELS))throw Error('Invalid source bitmap.');
  pixels+=p.bitmap.width*p.bitmap.height;rotatedDimensions(p.pointWidth,p.pointHeight,p.rotation);
 }
 if(pixels>(mobile?12_000_000:PDF_TOTAL_PIXELS))throw Error('Source pixel budget exceeded.');
}
function sheetDim(pages,group,s,cap,scale){
 const page=pages[group[0]],single=s.n===1;
 const original=single&&page?rotatedDimensions(page.pointWidth,page.pointHeight,page.rotation):null;
 const paper=s.paper==='original'&&!single?'a4':s.paper;
 const orientation=s.booklet?'landscape':s.orientation==='original'&&!single?'landscape':s.orientation;
 return layoutDims(paper,orientation,s.custom,cap,original,scale);
}
function makeSheet(pages,group,s,cap,scale){
 const d=sheetDim(pages,group,s,cap,scale),c=new OffscreenCanvas(d.width,d.height);
 const ctx=drawSheet(c,pages,group,s,s.n,d);
 return {c,ctx,d};
}
async function preview(c){
 const k=Math.min(1,1600/Math.max(c.width,c.height)),w=Math.max(1,Math.floor(c.width*k)),h=Math.max(1,Math.floor(c.height*k));
 const p=new OffscreenCanvas(w,h);
 try{const x=p.getContext('2d',{alpha:false});x.drawImage(c,0,0,w,h);return await p.convertToBlob({type:'image/png'});}
 finally{p.width=1;p.height=1;}
}
async function candidate(pages,groups,s,cap,scale,id){
 const packs=[];for(let i=0;i<groups.length;i++){
  send(id,'progress',{text:`Rebuilding sheet ${i+1}/${groups.length} · ${Math.round(scale*100)}% raster resolution…`});
  const {c,ctx,d}=makeSheet(pages,groups[i],s,cap,scale);
  try{packs.push(await packPage(ctx.getImageData(0,0,c.width,c.height).data,c.width,c.height,d.pointWidth,d.pointHeight));}
  finally{c.width=1;c.height=1;}
 }
 return {bytes:buildRasterPdf(packs),packs,scale};
}
async function verifyAndPreview(cand,pages,groups,s,cap,id){
 send(id,'progress',{text:'Independently checking generated PDF structure and raster hashes…'});
 const v=await verifyRasterPdf(cand.bytes,cand.packs);
 const views=[];
 for(let i=0;i<groups.length;i++){
  const {c,ctx}=makeSheet(pages,groups[i],s,cap,cand.scale);
  try{
   // Compare a fresh RGB raster hash before preview; ensures the displayed pixels
   // have the same colors as the verified output, excluding thumbnail resampling.
   const rgba=ctx.getImageData(0,0,c.width,c.height).data;
   const rgb=new Uint8Array(c.width*c.height*3);
   for(let j=0,k=0;j<rgba.length;j+=4,k+=3){rgb[k]=rgba[j];rgb[k+1]=rgba[j+1];rgb[k+2]=rgba[j+2];}
   const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',rgb)),x=>x.toString(16).padStart(2,'0')).join('');
   if(hash!==cand.packs[i].sha256)throw Error('Output preview pixels did not match verified raster.');
   views.push({blob:await preview(c),width:c.width,height:c.height});
  }finally{c.width=1;c.height=1;}
 }
 return {blob:new Blob([cand.bytes],{type:'application/pdf'}),name:'cleanshare-document.pdf',sha256:v.sha256,bytes:v.bytes,pages:v.pages,scale:Math.round(cand.scale*100),views};
}
async function imageExport(pages,groups,s,cap,format,id){
 const files=[];
 for(let i=0;i<groups.length;i++){
  send(id,'progress',{text:`Converting image ${i+1}/${groups.length}…`});const {c}=makeSheet(pages,groups[i],s,cap,1);
  try{
   const type=format==='png'?'image/png':'image/jpeg',raw=await c.convertToBlob({type,quality:.92});
   if(raw.type!==type)throw Error('Requested image format unavailable in browser.');
   const a=new Uint8Array(await raw.arrayBuffer()),b=format==='png'?canonicalizePng(a,c.width,c.height):canonicalJpeg(a,c.width,c.height);
   const blob=new Blob([b],{type}),decoded=await createImageBitmap(blob);
   try{if(decoded.width!==c.width||decoded.height!==c.height)throw Error('Image output dimensions did not verify.');
    const pc=new OffscreenCanvas(decoded.width,decoded.height);try{pc.getContext('2d',{alpha:false}).drawImage(decoded,0,0);files.push({name:`cleanshare-page-${String(i+1).padStart(2,'0')}.${format==='png'?'png':'jpg'}`,blob,bytes:b.length,width:c.width,height:c.height,views:[{blob:await preview(pc),width:c.width,height:c.height}]});}finally{pc.width=1;pc.height=1;}
   }finally{decoded.close();}
  }finally{c.width=1;c.height=1;}
  if(files.reduce((sum,f)=>sum+f.bytes,0)>PDF_OUTPUT_MAX)throw Error('Combined image output exceeds 64 MiB.');
 }
 return files;
}
self.addEventListener('message',async e=>{
 const m=e.data;if(active||!m||!Number.isSafeInteger(m.id)||m.type!=='build')return;
 active=true;const {id,pages}=m;
 try{
  if(!['pdf','split','png','jpg'].includes(m.format)||typeof m.mobile!=='boolean')throw Error('Invalid output format.');
  verifySources(pages,m.mobile);const s=validateSettings(m.settings),groups=makeGroups(m.selection,s.n,s.booklet);
  if(m.format!=='pdf'&&m.target!==null)throw Error('A combined byte target requires PDF output.');
  if(m.format==='split'&&s.n!==1)throw Error('Select one page per sheet for separate PDFs.');
  const target=m.target===null?null:targetBytes(m.target);
  // 20 MP ensures even an incompressible 3-byte RGB stream fits under 64 MiB.
  const cap=Math.min(m.mobile?2_000_000:PDF_PAGE_PIXELS,Math.floor((m.mobile?12_000_000:20_000_000)/groups.length));
  let files;
  if(m.format==='png'||m.format==='jpg')files=await imageExport(pages,groups,s,cap,m.format,id);
  else if(m.format==='split'){
   files=[];for(let i=0;i<groups.length;i++){
    const g=[groups[i]],c=await candidate(pages,g,s,cap,1,id),f=await verifyAndPreview(c,pages,g,s,cap,id);
    f.name=`cleanshare-page-${String(i+1).padStart(2,'0')}.pdf`;files.push(f);
    if(files.reduce((n,x)=>n+x.bytes,0)>PDF_OUTPUT_MAX)throw Error('Combined PDF output exceeds 64 MiB.');
   }
  }else{
   const build=scale=>candidate(pages,groups,s,cap,scale,id);
   const c=target===null?await build(1):await chooseTarget(target,build);
   if(target!==null&&c.bytes.length>target)throw Error('Output exceeds requested byte target.');
   files=[await verifyAndPreview(c,pages,groups,s,cap,id)];
   if(target!==null&&files[0].bytes>target)throw Error('Verified output exceeds requested byte target.');
  }
  send(id,'result',{files,target});
 }catch(e){send(id,'error',{message:e?.message||'PDF output could not be prepared.'});}
 finally{if(Array.isArray(pages))for(const p of pages)try{p.bitmap?.close();}catch{}active=false;}
});
send(0,'ready');
