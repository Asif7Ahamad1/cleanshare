import {inspect,prepareDecode,MAX_PIXELS} from './preflight.mjs';
export function targetBytes(kb){
 if(!Number.isSafeInteger(kb)||kb<10||kb>20000)throw Error('Choose a whole-number target between 10 and 20,000 KB.');
 return kb*1000;
}
export function fitPixels(w,h,cap,maxEdge=4096){
 if(![w,h,cap,maxEdge].every(Number.isSafeInteger)||w<1||h<1||w>8192||h>8192||cap<1||cap>MAX_PIXELS||maxEdge<1||maxEdge>8192)throw Error('Invalid image dimensions or pixel budget.');
 let scale=Math.min(1,Math.sqrt(cap/(w*h)),maxEdge/Math.max(w,h));
 let width=Math.max(1,Math.floor(w*scale)),height=Math.max(1,Math.floor(h*scale));
 if(width*height>cap){if(width>=height)width=Math.max(1,Math.floor(cap/height));else height=Math.max(1,Math.floor(cap/width));}
 return {width,height};
}
export function pageForImage(w,h){
 if(![w,h].every(x=>Number.isSafeInteger(x)&&x>0&&x<=8192))throw Error('Invalid image page dimensions.');
 const k=Math.min((w>=h?842:595)/w,(w>=h?595:842)/h);
 if(w*k<1||h*k<1)throw Error('Image aspect ratio is too extreme for a PDF page.');
 return {pointWidth:w*k,pointHeight:h*k};
}
export function canonicalJpeg(bytes,w,h){
 const p=prepareDecode(bytes);
 if(p.info.kind!=='jpeg'||p.info.width!==w||p.info.height!==h)throw Error('JPEG output dimensions or encoding invalid.');
 const c=inspect(p.bytes);
 // Browser outputs must have no APP/COM blocks after canonicalization.
 if(c.categories.length||c.orientation!==1)throw Error('Unexpected JPEG output metadata.');
 return p.bytes;
}
export async function chooseJpeg(w,h,target,encode){
 if(![w,h,target].every(Number.isSafeInteger)||w<1||h<1||w>8192||h>8192||w*h>MAX_PIXELS||target<10000||target>20000000||typeof encode!=='function')throw Error('Invalid compression settings.');
 const minQ=0.28,maxQ=0.95;
 let width=w,height=h;
 const attempt=async(q)=>{const blob=await encode(width,height,q);if(!blob||!Number.isSafeInteger(blob.size)||blob.size<1)throw Error('Encoder did not return an image.');return {blob,width,height,quality:q};};
 let best=null;
 // Check low quality only until a resolution fits, then search the highest
 // tested fitting quality. Never trust estimated output sizes.
 for(let step=0;step<17;step++){
  const small=await attempt(minQ);
  if(small.blob.size<=target){best=small;break;}
  if(width===1&&height===1)break;
  const ratio=Math.min(.8,Math.max(.15,Math.sqrt(target/small.blob.size)*.9));
  width=Math.max(1,Math.floor(width*ratio));height=Math.max(1,Math.floor(height*ratio));
 }
 if(!best)throw Error('Cannot meet the target size; increase the target.');
 const high=await attempt(maxQ);if(high.blob.size<=target)return high;
 let lo=minQ, hi=maxQ;
 for(let i=0;i<7;i++){const q=(lo+hi)/2,r=await attempt(q);if(r.blob.size<=target){best=r;lo=q;}else hi=q;}
 return best;
}
