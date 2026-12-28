import {MAX_PIXELS, MAX_BYTES} from './preflight.mjs';
import {ascii} from './crc.mjs';
import {buildZip} from './workflow-core.mjs';
const int=(x,min,max)=>Number.isSafeInteger(x)&&x>=min&&x<=max;
export function resolveSize(w,h,requestedW,requestedH,lock,cap=MAX_PIXELS){
 if(!int(w,1,8192)||!int(h,1,8192)||!int(requestedW,0,8192)||!int(requestedH,0,8192)||!int(cap,1,MAX_PIXELS))throw Error('Invalid dimensions.');
 let width=w,height=h;
 if(requestedW||requestedH){
  if(lock){const s=Math.min(requestedW?requestedW/w:Infinity,requestedH?requestedH/h:Infinity);width=Math.max(1,Math.floor(w*s+1e-7));height=Math.max(1,Math.floor(h*s+1e-7));}
  else {if(!requestedW||!requestedH)throw Error('Enter both dimensions when unlocking the aspect ratio.');width=requestedW;height=requestedH;}
 }
 if(!int(width,1,8192)||!int(height,1,8192)||width*height>cap)throw Error('Output dimensions exceed the pixel limit.');
 return {width,height};
}
export function cropRect(w,h,width,height,xBias=50,yBias=50){
 if(![w,h,width,height].every(x=>Number.isFinite(x)&&x>0)||![xBias,yBias].every(x=>Number.isFinite(x)&&x>=0&&x<=100))throw Error('Invalid crop dimensions.');
 const ratio=width/height,cw=Math.min(w,h*ratio),ch=Math.min(h,w/ratio);
 return {x:(w-cw)*xBias/100,y:(h-ch)*yBias/100,width:cw,height:ch};
}
export function checkForm(actual,rule={}){
 if(!actual||!['jpeg','png','webp'].includes(actual.kind)||!int(actual.bytes,1,MAX_BYTES)||!int(actual.width,1,8192)||!int(actual.height,1,8192))throw Error('Invalid measured output.');
 if(rule.kind&&!['jpeg','png','webp'].includes(rule.kind))throw Error('Invalid required format.');
 for(const [lo,hi,max] of [['minBytes','maxBytes',MAX_BYTES],['minWidth','maxWidth',8192],['minHeight','maxHeight',8192]]){
  if(rule[lo]!=null&&!int(rule[lo],0,max)||rule[hi]!=null&&!int(rule[hi],1,max)||rule[lo]!=null&&rule[hi]!=null&&rule[lo]>rule[hi])throw Error('Invalid form bounds. Minimum must not exceed maximum.');
 }
 const checks=[];if(rule.kind)checks.push({label:'Actual format',ok:actual.kind===rule.kind,value:actual.kind.toUpperCase(),required:rule.kind.toUpperCase()});
 for(const [field,lo,hi,label,unit] of [['bytes','minBytes','maxBytes','File size',' bytes'],['width','minWidth','maxWidth','Width',' px'],['height','minHeight','maxHeight','Height',' px']]){
  if(rule[lo]!=null||rule[hi]!=null)checks.push({label,ok:(rule[lo]==null||actual[field]>=rule[lo])&&(rule[hi]==null||actual[field]<=rule[hi]),value:String(actual[field])+unit,required:(rule[lo]!=null?String(rule[lo]):'Any')+' to '+(rule[hi]!=null?String(rule[hi]):'Any')+unit});
 }
 return {ok:checks.every(c=>c.ok),checks};
}
export function qualityDetails(rgba,w,h,originalW,originalH){
 if(!ArrayBuffer.isView(rgba)||!int(w,2,128)||!int(h,2,128)||rgba.length!==w*h*4||!int(originalW,1,8192)||!int(originalH,1,8192))throw Error('Invalid quality sample.');
 const grey=new Float32Array(w*h);let sum=0,low=255,high=0,red=0,green=0,blue=0,edges=0,edgeN=0;
 for(let i=0;i<grey.length;i++){const o=i*4,g=.299*rgba[o]+.587*rgba[o+1]+.114*rgba[o+2];grey[i]=g;sum+=g;red+=rgba[o];green+=rgba[o+1];blue+=rgba[o+2];low=Math.min(low,g);high=Math.max(high,g);if(i%w){edges+=Math.abs(g-grey[i-1]);edgeN++;}if(i>=w){edges+=Math.abs(g-grey[i-w]);edgeN++;}}
 const mean=sum/grey.length,edge=edges/Math.max(1,edgeN),warnings=[];
 if(originalW<300||originalH<300)warnings.push('Low resolution');if(mean<65)warnings.push('Possibly dark');if(mean>220)warnings.push('Possibly bright');if(high-low<65)warnings.push('Low contrast');if(edge<3.2)warnings.push('Few visible edges / possible blur');
 const hash=[];for(let y=0;y<8;y++)for(let x=0;x<8;x++){const row=Math.min(h-1,Math.floor(y*h/8)),x1=Math.min(w-1,Math.floor(x*(w-1)/8)),x2=Math.min(w-1,Math.floor((x+1)*(w-1)/8));hash.push(grey[row*w+x1]>grey[row*w+x2]?1:0);}
 return {warnings,signature:{hash,r:Math.round(red/grey.length),g:Math.round(green/grey.length),b:Math.round(blue/grey.length),ratio:originalW/originalH}};
}
export function similarPhoto(a,b){
 if(!a||!b||a.hash?.length!==64||b.hash?.length!==64)return false;
 const distance=a.hash.reduce((s,n,i)=>s+(n!==b.hash[i]),0),col=Math.abs(a.r-b.r)+Math.abs(a.g-b.g)+Math.abs(a.b-b.b);
 return distance<=6&&col<=35&&Math.abs(Math.log(a.ratio/b.ratio))<=.20;
}
export function printGrid(w,h,gap,count,margin=10){
 if(![w,h,gap,margin].every(x=>Number.isFinite(x)&&x>=0)||w<10||h<10||w>190||h>277||gap>30||margin>30||!int(count,1,60))throw Error('Choose valid tile dimensions (10–190 × 10–277 mm), spacing and count.');
 const columns=Math.floor((210-2*margin+gap)/(w+gap)),rows=Math.floor((297-2*margin+gap)/(h+gap));
 if(columns<1||rows<1||count>columns*rows)throw Error('The requested tiles do not fit on one A4 page. Reduce sizes or count.');
 const tiles=Array.from({length:count},(_,i)=>({x:margin+(i%columns)*(w+gap),y:margin+Math.floor(i/columns)*(h+gap),width:w,height:h}));return {columns,rows,tiles};
}
export function outputName(prefix,index,kind){
 if(!int(index,1,12)||!['jpeg','png','webp'].includes(kind))throw Error('Invalid output name settings.');
 let p=typeof prefix==='string'&&/^[a-zA-Z0-9 _-]{1,40}$/.test(prefix)?prefix.trim().replace(/ +/g,'-'):'cleanshare';
 if(!p||!(/^[a-zA-Z0-9]/.test(p))||/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(p))p='cleanshare';
 return p+'-'+String(index).padStart(2,'0')+'.'+(kind==='jpeg'?'jpg':kind);
}
const MAX_ZIP=64*1024*1024;
export async function buildImageZip(entries){
 if(!Array.isArray(entries)||entries.length<1||entries.length>12||entries.some(e=>!(e.blob instanceof Blob)||e.blob.size<1||e.blob.size>MAX_BYTES||typeof e.name!=='string'||!/^[a-zA-Z0-9_-]{1,60}\.(?:jpg|png|webp)$/.test(e.name))||new Set(entries.map(e=>e.name.toLowerCase())).size!==entries.length)throw Error('Invalid batch archive.');
 if(entries.reduce((a,e)=>a+e.blob.size,0)>MAX_ZIP-4096)throw Error('Batch output exceeds the 64 MiB archive limit. Use fewer images.');
 const input=[];for(const e of entries)input.push({name:e.name,bytes:new Uint8Array(await e.blob.arrayBuffer())});
 return new Blob([buildZip(input)],{type:'application/zip'});
}
export function canonicalWebp(a,w,h){
 if(!(a instanceof Uint8Array)||a.length<20||a.length>MAX_BYTES||!int(w,1,8192)||!int(h,1,8192)||w*h>MAX_PIXELS||ascii(a,0,4)!=='RIFF'||ascii(a,8,4)!=='WEBP')throw Error('Invalid WebP output.');
 const v=new DataView(a.buffer,a.byteOffset,a.byteLength);if(v.getUint32(4,true)!==a.length-8)throw Error('Unexpected WebP trailing data.');
 let pos=12,chunk=null,extended=false,seen=new Set();
 while(pos<a.length){if(pos+8>a.length)throw Error('Truncated WebP output.');
  const type=ascii(a,pos,4),n=v.getUint32(pos+4,true),p=pos+8,end=p+n,padded=end+(n%2);if(!n||padded>a.length||n%2&&a[end]!==0||seen.has(type))throw Error('Invalid WebP chunk.');seen.add(type);
  if(type==='VP8X'){if(extended||pos!==12||n!==10||(a[p]&~0x2c)!==0||a[p+1]||a[p+2]||a[p+3]||1+a[p+4]+(a[p+5]<<8)+(a[p+6]<<16)!==w||1+a[p+7]+(a[p+8]<<8)+(a[p+9]<<16)!==h)throw Error('Unexpected extended WebP output.');extended=true;}
  else if(type==='VP8 '||type==='VP8L'){
   if(chunk)throw Error('Multiple WebP images.');
   if(type==='VP8 '){if(n<10||(a[p]&1)||a[p+3]!==0x9d||a[p+4]!==1||a[p+5]!==0x2a||(v.getUint16(p+6,true)&0x3fff)!==w||(v.getUint16(p+8,true)&0x3fff)!==h)throw Error('Unexpected WebP frame size.');}
   else {if(n<5||a[p]!==0x2f)throw Error('Invalid lossless WebP output.');const bits=v.getUint32(p+1,true);if((bits&0x3fff)+1!==w||((bits>>>14)&0x3fff)+1!==h||(bits>>>28)!==0)throw Error('Unexpected WebP frame size or alpha.');}
   chunk=a.slice(pos,padded);
  }else if(!['EXIF','XMP ','ICCP'].includes(type))throw Error('Unsupported WebP chunk.');
  pos=padded;
 }
 if(!chunk)throw Error('No WebP image data.');
 const out=new Uint8Array(12+chunk.length);out.set([82,73,70,70,0,0,0,0,87,69,66,80]);new DataView(out.buffer).setUint32(4,out.length-8,true);out.set(chunk,12);return out;
}
export async function chooseRaster(w,h,target,encode,fixed=false,lossy=true){
 if(!int(w,1,8192)||!int(h,1,8192)||w*h>MAX_PIXELS||!int(target,1,MAX_BYTES)||typeof encode!=='function')throw Error('Invalid compression settings.');
 let width=w,height=h,best=null;const attempt=async quality=>{const blob=await encode(width,height,quality);if(!int(blob?.size,1,64*1024*1024))throw Error('Encoder output exceeds bounds.');return {blob,width,height,quality};};
 for(let step=0;step<17;step++){const low=await attempt(lossy?.28:1);if(low.blob.size<=target){best=low;break;}if(fixed||width===1&&height===1)break;const s=Math.min(.8,Math.max(.15,Math.sqrt(target/low.blob.size)*.9));width=Math.max(1,Math.floor(width*s));height=Math.max(1,Math.floor(height*s));}
 if(!best)throw Error(fixed?'Cannot meet target at fixed dimensions. Increase the byte limit or adjust dimensions.':'Cannot meet target size. Increase the byte limit.');
 if(!lossy)return best;
 const high=await attempt(.95);if(high.blob.size<=target)return high;
 let lo=.28,hi=.95;for(let i=0;i<7;i++){const q=(lo+hi)/2,r=await attempt(q);if(r.blob.size<=target){lo=q;best=r;}else hi=q;}return best;
}
export function comparePixels(left,right,w,h,threshold=0){
 if(!int(w,1,8192)||!int(h,1,8192)||w*h>4_000_000||!ArrayBuffer.isView(left)||!ArrayBuffer.isView(right)||left.length!==w*h*4||right.length!==left.length||!int(threshold,0,255))throw Error('Invalid image comparison sample.');
 const rgba=new Uint8ClampedArray(left.length);let changed=0;
 for(let i=0;i<rgba.length;i+=4){
  if(Math.max(Math.abs(left[i]-right[i]),Math.abs(left[i+1]-right[i+1]),Math.abs(left[i+2]-right[i+2]))>threshold){rgba[i]=255;rgba[i+1]=40;rgba[i+2]=110;changed++;}
  else{const g=Math.round(150+(.299*left[i]+.587*left[i+1]+.114*left[i+2])*.4);rgba[i]=rgba[i+1]=rgba[i+2]=g;}
  rgba[i+3]=255;
 }
 return {changed,total:w*h,rgba};
}
