// Only freshly authored content enters pdf-lib. Never load a source PDF with it.
import './protected-pdf/vendor/pdf-lib.min.js';
import {normalizeReviewedText,reviewedBookmarks,parseFormLabels,validateTitle} from './pdf-extras-core.mjs';
import {canonicalizePng} from './verify.mjs';
const LIB=self.PDFLib,MAX=64*1024*1024,VERIFY_MAX=12*1024*1024;
function authoredMetadata(doc,title){doc.setTitle(title);doc.setAuthor('');doc.setSubject('');doc.setKeywords([]);doc.setCreator('CleanShare');doc.setProducer('CleanShare');}
function addBookmarks(doc,bookmarks,pages){
 if(!bookmarks.length)return;
 const {PDFName,PDFHexString}=LIB,c=doc.context,d=c.obj({Type:'Outlines',Count:bookmarks.length}),parent=c.register(d),refs=bookmarks.map(()=>c.nextRef());
 for(let i=0;i<bookmarks.length;i++){
  const b=bookmarks[i],item=c.obj({Title:PDFHexString.fromText(b.title),Parent:parent,Dest:[pages[b.page].ref,PDFName.of('Fit')]});
  if(i)item.set(PDFName.of('Prev'),refs[i-1]);if(i+1<refs.length)item.set(PDFName.of('Next'),refs[i+1]);c.assign(refs[i],item);
 }
 d.set(PDFName.of('First'),refs[0]);d.set(PDFName.of('Last'),refs.at(-1));doc.catalog.set(PDFName.of('Outlines'),parent);
}
function invisibleText(page,font,text){
 if(!text)return;
 const {beginText,endText,setFontAndSize,setTextRenderingMode,TextRenderingMode,setTextMatrix,showText,pushGraphicsState,popGraphicsState}=LIB;
 if(!TextRenderingMode||TextRenderingMode.Invisible!==3)throw Error('Invisible text mode unavailable.');
 const key=page.node.newFontDictionary(font.name,font.ref),lines=text.split('\n'),{width:w,height:h}=page.getSize(),spacing=h/(lines.length+2);
 for(let i=0;i<lines.length;i++){
  const line=lines[i],unitWidth=font.widthOfTextAtSize(line,1),size=Math.min(12,spacing*.72,(w*.9)/Math.max(1,unitWidth));
  if(size<.15)throw Error('Reviewed text is too dense for a useful text layer. Split the page.');
  page.pushOperators(pushGraphicsState(),beginText(),setFontAndSize(key,size),setTextRenderingMode(TextRenderingMode.Invisible),setTextMatrix(1,0,0,1,w*.05,h-spacing*(i+1)),showText(font.encodeText(line)),endText(),popGraphicsState());
 }
}
async function authoredRaster(m){
 if(!Array.isArray(m.pages)||!m.pages.length||m.pages.length>12||!['search','bookmarks'].includes(m.mode))throw Error('Invalid authored page count.');
 const texts=m.pages.map(p=>normalizeReviewedText(p.text??'')),bookmarks=reviewedBookmarks(m.pages.map(p=>p.bookmark??''),m.pages.length);
 if(m.mode==='search'&&!texts.some(Boolean))throw Error('No reviewed OCR text. Use the raster PDF toolbox for an image-only copy.');
 if(m.mode==='bookmarks'&&!bookmarks.length)throw Error('Enter at least one page bookmark.');
 if(m.mode==='bookmarks'&&texts.some(Boolean))throw Error('Bookmark-only output must not carry a text layer.');
 const doc=await LIB.PDFDocument.create();authoredMetadata(doc,m.mode==='search'?'CleanShare searchable OCR copy':'CleanShare raster copy with bookmarks');
 const font=m.mode==='search'?await doc.embedFont(LIB.StandardFonts.Helvetica):null,pages=[];let pixels=0;
 for(let i=0;i<m.pages.length;i++){
  const p=m.pages[i];if(!(p.png instanceof Blob)||!p.png.size||p.png.size>MAX||![p.width,p.height].every(v=>Number.isSafeInteger(v)&&v>0&&v<=4096)||p.width*p.height>4_000_000||![p.pointWidth,p.pointHeight].every(v=>Number.isFinite(v)&&v>=1&&v<=10000))throw Error('Invalid final reviewed raster.');
  pixels+=p.width*p.height;if(pixels>24_000_000)throw Error('Combined page raster budget exceeded.');
  self.postMessage({id:m.id,type:'progress',text:`Building final page ${i+1}/${m.pages.length}…`});
  const a=canonicalizePng(new Uint8Array(await p.png.arrayBuffer()),p.width,p.height),img=await doc.embedPng(a);
  if(img.width!==p.width||img.height!==p.height)throw Error('Image dimensions do not match reviewed raster.');
  const page=doc.addPage([p.pointWidth,p.pointHeight]);page.drawImage(img,{x:0,y:0,width:p.pointWidth,height:p.pointHeight});pages.push(page);
  if(font)invisibleText(page,font,texts[i]);
 }
 addBookmarks(doc,bookmarks,pages);
 return {bytes:await doc.save({useObjectStreams:false,addDefaultPage:false}),count:pages.length,texts,bookmarks,fields:[]};
}
async function blankForm(m){
 const title=validateTitle(m.title),labels=parseFormLabels(m.labels),doc=await LIB.PDFDocument.create();authoredMetadata(doc,'CleanShare authored blank form');
 const font=await doc.embedFont(LIB.StandardFonts.Helvetica),form=doc.getForm(),fields=[];
 const page=doc.addPage([595.276,841.89]),w=page.getWidth(),h=page.getHeight();
 const titleSize=Math.min(23,(w-84)/Math.max(1,font.widthOfTextAtSize(title,1)));
 page.drawText(title,{x:42,y:h-58,size:titleSize,font,color:LIB.rgb(.12,.2,.3)});
 let y=h-104;
 for(let i=0;i<labels.length;i++){
  const entry=labels[i],name=`field_${String(i+1).padStart(2,'0')}`,labelSize=Math.min(11,Math.floor((w-84)/Math.max(1,font.widthOfTextAtSize(entry.label,1))));
  if(labelSize<7)throw Error('One form label is too long for readable layout.');
  if(entry.type==='check'){
   page.drawRectangle({x:42,y:y-5,width:17,height:17,borderColor:LIB.rgb(.2,.25,.3),borderWidth:1});const field=form.createCheckBox(name);field.addToPage(page,{x:42,y:y-5,width:17,height:17,borderWidth:1});page.drawText(entry.label,{x:66,y,size:Math.min(labelSize,(w-108)/Math.max(1,font.widthOfTextAtSize(entry.label,1))),font});fields.push({name,type:'checkbox'});
  }else{
   page.drawText(entry.label,{x:42,y,size:labelSize,font});
   page.drawRectangle({x:42,y:y-24,width:w-84,height:20,borderColor:LIB.rgb(.2,.25,.3),borderWidth:1});const field=form.createTextField(name);field.setMaxLength(200);field.addToPage(page,{x:42,y:y-24,width:w-84,height:20,borderWidth:1,font});fields.push({name,type:'text'});
  }
  y-=56;
 }
 form.updateFieldAppearances(font);
 return {bytes:await doc.save({useObjectStreams:false,addDefaultPage:false,updateFieldAppearances:true}),count:1,texts:[],bookmarks:[],fields};
}
let active=false;
self.addEventListener('message',async e=>{
 const m=e.data;if(active||!m||m.type!=='build'||!Number.isSafeInteger(m.id))return;active=true;
 try{
  const out=m.mode==='form'?await blankForm(m):await authoredRaster(m);
  if(!out.bytes.length||out.bytes.length>VERIFY_MAX)throw Error('Authored output exceeds the 12 MiB independent-verification limit. Split into fewer pages.');
  self.postMessage({id:m.id,type:'result',...out},[out.bytes.buffer]);
 }catch(e){self.postMessage({id:m.id,type:'error',message:e?.message||'Local PDF authoring failed.'});}
 finally{active=false;}
});
if(LIB?.PDFDocument)self.postMessage({id:0,type:'ready'});
else self.postMessage({id:0,type:'error',message:'Pinned PDF authoring library could not prepare.'});
