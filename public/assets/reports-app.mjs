import {normalizeReceipt} from './reports-share-core.mjs';
const $=id=>document.getElementById(id);let report=null,seq=0;
function status(msg,error=false){$('status').textContent=msg;$('status').classList.toggle('error',error);}
function clear(){seq++;report=null;$('file').value='';$('results').hidden=true;$('kind').textContent='No receipt loaded';$('details').textContent='';$('rows').replaceChildren();$('hash-display').textContent='';$('summary').textContent='';$('download').disabled=true;$('print').disabled=true;}
function render(){
 $('kind').textContent=report.kind;$('details').textContent=[report.size===null?'':report.size.toLocaleString()+' bytes',report.pages===null?'':report.pages+' page(s)',report.masks===null?'':report.masks+' recorded mask(s)'].filter(Boolean).join(' · ');
 $('hash-display').textContent=report.sha?'Recorded SHA-256: '+report.sha:'No output hash included in receipt.';
 $('summary').textContent=report.rows.length+' recognized indicator or checklist row(s).';
 $('rows').replaceChildren();
 for(const r of report.rows){const div=document.createElement('div'),name=document.createElement('b'),v=document.createElement('span');div.className='report-row';name.textContent=(r.page?'Page '+r.page+' · ':'')+r.category;v.textContent=r.status;div.append(name,v);$('rows').append(div);}
 $('results').hidden=false;$('download').disabled=false;$('print').disabled=false;
}
$('file').onchange=async()=>{const f=$('file').files[0];clear();const id=seq;if(!f)return;try{if(f.size>262144)throw Error('Receipt file exceeds 256 KiB.');const parsed=normalizeReceipt(JSON.parse(await f.text()));if(id!==seq)return;report=parsed;render();status('Receipt imported. Review the summary.');}catch(e){if(id===seq)status(e.message,true);}};
$('download').onclick=async()=>{
 if(!report||!self.PDFLib)return;const id=seq,r=report;
 try{
  const {PDFDocument,StandardFonts,rgb}=self.PDFLib,pdf=await PDFDocument.create(),font=await pdf.embedFont(StandardFonts.Helvetica),bold=await pdf.embedFont(StandardFonts.HelveticaBold);
  let page,y;const newPage=()=>{page=pdf.addPage([595.28,841.89]);page.drawRectangle({x:0,y:763,width:595.28,height:79,color:rgb(.23,.07,.14)});page.drawText('CleanShare | Privacy receipt',{x:36,y:795,size:19,font:bold,color:rgb(.97,.85,.71)});y=735;};
  const line=(text,size=11,weight=font)=>{if(y<58)newPage();page.drawText(text,{x:36,y,size,font:weight,color:rgb(.20,.11,.14),maxWidth:520});y-=size+9;};
  newPage();line(r.kind,16,bold);line('Imported receipt - not an independent security scan.');if(r.size!==null)line('Recorded file bytes: '+r.size);if(r.pages!==null)line('Recorded pages: '+r.pages);if(r.masks!==null)line('Recorded masks: '+r.masks);if(r.sha)line('Recorded SHA-256: '+r.sha,9);
  y-=8;line('Categories and recorded status',13,bold);
  for(const item of r.rows){line((item.page?'Page '+item.page+' - ':'')+item.category+' : '+item.status,10);}
  y-=6;line('Important: no antivirus or malware-free guarantee.',11,bold);line('Review visible content and all unresolved risks manually.',11);line('Unknown imported values and raw private text are omitted.',10);
  const bytes=await pdf.save({useObjectStreams:false});if(id!==seq)return;
  const url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'})),a=document.createElement('a');a.href=url;a.download='cleanshare-readable-privacy-report.pdf';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);status('Readable PDF report downloaded.');
 }catch{status('Unable to create printable report.',true);}
};
$('print').onclick=()=>{if(report)window.print();};$('clear').onclick=()=>{clear();status('Session cleared.');};window.addEventListener('pagehide',clear);window.addEventListener('pageshow',e=>{if(e.persisted)clear();});clear();
