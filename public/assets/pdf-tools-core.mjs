import {pageDimensions,PDF_OUTPUT_MAX,PDF_PAGES,PDF_PAGE_PIXELS} from './pdf-core.mjs';

export function targetBytes(kb){
  if(!Number.isSafeInteger(kb)||kb<10||kb>64000)throw Error('Choose a whole-number target from 10 to 64,000 KB.');
  return kb*1000;
}
export function parsePageSelection(text,count){
  if(!Number.isSafeInteger(count)||count<1||count>PDF_PAGES||typeof text!=='string'||text.length>100)throw Error('Invalid page selection.');
  const chosen=[];
  for(const segment of text.split(',')){
    const m=/^\s*(\d{1,2})(?:\s*-\s*(\d{1,2}))?\s*$/.exec(segment);
    if(!m)throw Error('Use page numbers and ranges such as 1,3-5.');
    const a=Number(m[1]),b=Number(m[2]??a);
    if(a<1||b<a||b>count)throw Error('Selected page range is outside this document.');
    for(let i=a;i<=b;i++)if(!chosen.includes(i-1))chosen.push(i-1);
  }
  return chosen;
}
export function makeGroups(pages,n,booklet=false){
  if(!Array.isArray(pages)||pages.length<1||pages.length>PDF_PAGES||new Set(pages).size!==pages.length||pages.some(i=>!Number.isSafeInteger(i)||i<0||i>=PDF_PAGES)||![1,2,4].includes(n))throw Error('Invalid sheet layout.');
  if(booklet){
    if(n!==2)throw Error('Booklet requires two pages per side.');
    const a=[...pages];while(a.length%4)a.push(null);const groups=[];
    for(let l=0,r=a.length-1;l<r;l+=2,r-=2)groups.push([a[r],a[l]],[a[l+1],a[r-1]]);
    return groups;
  }
  const groups=[];for(let i=0;i<pages.length;i+=n)groups.push(pages.slice(i,i+n));return groups;
}
export function rotatedDimensions(width,height,r){
  if(![width,height].every(v=>Number.isFinite(v)&&v>=1&&v<=10000)||![0,90,180,270].includes(r))throw Error('Invalid rotation or dimensions.');
  return r===90||r===270?{width:height,height:width}:{width,height};
}
export function layoutDims(paper,orientation,custom,cap,original=null,scale=1){
  let w,h;if(!['original','portrait','landscape'].includes(orientation))throw Error('Invalid paper orientation.');
  if(paper==='original'){
    if(!original)throw Error('Select a paper size for combined sheets.');
    ({width:w,height:h}=original);
  }else if(paper==='custom'){
    if(!custom||![custom.width,custom.height].every(v=>Number.isFinite(v)&&v>=20&&v<=1000))throw Error('Custom paper dimensions must be 20–1,000 mm.');
    w=custom.width*72/25.4;h=custom.height*72/25.4;
  }else{
    const sizes={a4:[595.276,841.89],a3:[841.89,1190.551],letter:[612,792]};
    if(!Object.hasOwn(sizes,paper))throw Error('Unsupported paper size.');
    [w,h]=sizes[paper];
  }
  if(orientation!=='original'&&((orientation==='portrait'&&w>h)||(orientation==='landscape'&&h>w)))[w,h]=[h,w];
  if(!Number.isSafeInteger(cap)||cap<100||cap>PDF_PAGE_PIXELS||!Number.isFinite(scale)||scale<=0||scale>1)throw Error('Invalid page budget.');
  const d=pageDimensions(w,h,cap);
  return {...d,width:Math.max(1,Math.floor(d.width*scale)),height:Math.max(1,Math.floor(d.height*scale)),scale:d.scale*scale};
}
export function fitBox(sw,sh,x,y,w,h){
  if(![sw,sh,w,h].every(v=>Number.isFinite(v)&&v>0)||![x,y].every(Number.isFinite))throw Error('Invalid layout.');
  const ratio=Math.min(w/sw,h/sh),rw=sw*ratio,rh=sh*ratio;return {x:x+(w-rw)/2,y:y+(h-rh)/2,w:rw,h:rh};
}
export function blankSuggestion(data){
  if(!ArrayBuffer.isView(data)||!data.length||data.length%4)throw Error('Invalid page sample.');
  let dark=0,n=0;for(let i=0;i<data.length;i+=4){n++;if(data[i]<245||data[i+1]<245||data[i+2]<245||data[i+3]!==255)dark++;}
  return dark/n<=0.002;
}
export async function chooseTarget(target,build){
  if(!Number.isSafeInteger(target)||target<10000||target>PDF_OUTPUT_MAX||typeof build!=='function')throw Error('Invalid size target.');
  let scale=1;
  for(let attempt=0;attempt<10;attempt++){
    const candidate=await build(scale);
    if(!(candidate?.bytes instanceof Uint8Array)||!candidate.bytes.length)throw Error('Invalid candidate output.');
    if(candidate.bytes.length<=target)return candidate;
    candidate.release?.();
    // Shrink actual dimensions using measured byte counts; never claim a guarantee.
    const factor=Math.min(.82,Math.max(.35,Math.sqrt(target/candidate.bytes.length)*.88));
    if(scale*factor<.10){if(scale<=.10)break;scale=.10;}else scale*=factor;
  }
  throw Error('Could not meet this target without reducing below the minimum preview resolution. Increase the KB limit or split the PDF.');
}
const finiteNorm=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=1;
export function validateMark(m){
  if(!m||!['text','check','signature'].includes(m.type)||!finiteNorm(m.x)||!finiteNorm(m.y)||!Number.isFinite(m.size)||m.size<.015||m.size>.3)throw Error('Invalid mark placement or size.');
  if(m.x===1||m.y===1)throw Error('Place the mark origin inside the page (0 to less than 100%).');
  if(m.type==='text'&&(typeof m.text!=='string'||!m.text.trim()||m.text.length>300||/[\u0000-\u001f\u007f]/.test(m.text)))throw Error('Enter up to 300 characters of plain text on one line.');
  if(m.type==='signature'&&(!Array.isArray(m.strokes)||!m.strokes.length||m.strokes.length>100||m.strokes.reduce((n,s)=>n+(Array.isArray(s)?s.length:10001),0)>4096||m.strokes.some(s=>!Array.isArray(s)||s.length<1||s.some(p=>!Array.isArray(p)||p.length!==2||!p.every(finiteNorm)))))throw Error('Invalid drawn mark.');
  return {type:m.type,...(m.type==='text'?{text:m.text}:m.type==='signature'?{strokes:m.strokes.map(s=>s.map(p=>[...p]))}:{}),x:m.x,y:m.y,size:m.size};
}
export function validateSettings(s){
  if(!s||!['original','a4','a3','letter','custom'].includes(s.paper)||!['original','portrait','landscape'].includes(s.orientation)||![1,2,4].includes(s.n)||typeof s.booklet!=='boolean'||!['none','gray','contrast'].includes(s.cleanup)||!Number.isFinite(s.deskew)||Math.abs(s.deskew)>15||!Number.isFinite(s.crop)||s.crop<0||s.crop>15||typeof s.watermark!=='string'||s.watermark.length>120||/[\u0000-\u001f\u007f]/.test(s.watermark)||!Number.isFinite(s.opacity)||s.opacity<.05||s.opacity>.5)throw Error('Invalid PDF settings.');
  if(s.booklet&&s.n!==2)throw Error('Booklet requires two pages per side.');
  if(s.paper==='custom'&&(!s.custom||![s.custom.width,s.custom.height].every(v=>Number.isFinite(v)&&v>=20&&v<=1000)))throw Error('Custom paper dimensions must be 20–1,000 mm.');
  return s;
}
// Draw a plain, flattened raster. Source annotations, scripts and object data never enter this operation.
function markOn(ctx,m,w,h){
  m=validateMark(m);const size=m.size*Math.min(w,h),x=m.x*w,y=m.y*h;ctx.save();ctx.fillStyle='#163e6a';ctx.strokeStyle='#163e6a';
  ctx.lineWidth=Math.max(1,size*.10);ctx.lineCap='round';ctx.lineJoin='round';
  if(m.type==='text'){ctx.font=`${Math.max(5,size)}px sans-serif`;ctx.textBaseline='top';ctx.fillText(m.text,x,y,Math.max(1,w-x));}
  else if(m.type==='check'){ctx.beginPath();ctx.moveTo(x,y+size*.5);ctx.lineTo(x+size*.35,y+size*.88);ctx.lineTo(x+size,y);ctx.stroke();}
  else{
    const sw=size*3,sh=size;
    for(const stroke of m.strokes){ctx.beginPath();for(let i=0;i<stroke.length;i++){const v=stroke[i];if(!i)ctx.moveTo(x+v[0]*sw,y+v[1]*sh);else ctx.lineTo(x+v[0]*sw,y+v[1]*sh);}if(stroke.length===1){const v=stroke[0];ctx.lineTo(x+v[0]*sw+.01,y+v[1]*sh+.01);}ctx.stroke();}
  }ctx.restore();
}
export function drawPage(ctx,page,box,settings){
  const img=page.bitmap??page.canvas,iw=img.width,ih=img.height,r=page.rotation??0;
  const dim=rotatedDimensions(iw,ih,r);
  const f=fitBox(dim.width,dim.height,box.x,box.y,box.w,box.h);
  ctx.save();ctx.beginPath();ctx.rect(f.x,f.y,f.w,f.h);ctx.clip();
  ctx.fillStyle='#fff';ctx.fillRect(f.x,f.y,f.w,f.h);
  // Rotate and optionally deskew within the same white frame; deskew doesn't crop by itself.
  ctx.save();ctx.translate(f.x+f.w/2,f.y+f.h/2);ctx.rotate((r+settings.deskew)*Math.PI/180);
  const a=settings.deskew*Math.PI/180,cos=Math.abs(Math.cos(a)),sin=Math.abs(Math.sin(a));
  const rw=dim.width*cos+dim.height*sin,rh=dim.width*sin+dim.height*cos;
  const zoom=Math.min(f.w/rw,f.h/rh);
  if(settings.cleanup!=='none'){
    if(!('filter' in ctx))throw Error('Scan enhancement is unavailable in this browser.');
    ctx.filter=settings.cleanup==='gray'?'grayscale(1)':'grayscale(1) contrast(1.45)';
    if(ctx.filter==='none')throw Error('Scan enhancement is unavailable in this browser.');
  }
  const crop=settings.crop/100,sx=iw*crop,sy=ih*crop,sw=iw-2*sx,sh=ih-2*sy;
  ctx.drawImage(img,sx,sy,sw,sh,-iw*zoom/2,-ih*zoom/2,iw*zoom,ih*zoom);
  ctx.restore();
  ctx.translate(f.x,f.y);const w=f.w,h=f.h;
  if(settings.watermark){ctx.save();ctx.translate(w/2,h/2);ctx.rotate(-Math.PI/7);ctx.globalAlpha=settings.opacity;ctx.fillStyle='#3a5464';ctx.font=`bold ${Math.max(8,Math.min(w,h)*.08)}px sans-serif`;ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(settings.watermark,0,0,w*.85);ctx.restore();}
  if(!Array.isArray(page.marks)||page.marks.length>60)throw Error('Invalid mark count.');
  for(const m of page.marks)markOn(ctx,m,w,h);
  ctx.restore();
}
export function drawSheet(canvas,pages,group,s,n,dim){
  canvas.width=dim.width;canvas.height=dim.height;const ctx=canvas.getContext('2d',{alpha:false,willReadFrequently:true});if(!ctx)throw Error('Canvas unavailable.');
  ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
  const cols=n===1?1:2,rows=n===4?2:1,pad=n===1?0:Math.max(2,Math.min(canvas.width,canvas.height)*.018),cw=canvas.width/cols,ch=canvas.height/rows;
  group.forEach((i,slot)=>{if(i===null)return;const p=pages[i];if(!p)throw Error('Unknown page.');const x=(slot%cols)*cw+pad,y=Math.floor(slot/cols)*ch+pad;drawPage(ctx,p,{x,y,w:cw-2*pad,h:ch-2*pad},s);});
  return ctx;
}
