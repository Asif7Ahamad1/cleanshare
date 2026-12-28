import {normalizeRect} from './geometry.mjs';
const dims=(w,h)=>Number.isSafeInteger(w)&&Number.isSafeInteger(h)&&w>=1&&h>=1&&w<=8192&&h<=8192&&w*h<=16000000;
export function makeMaskTemplate(width,height,masks){
 if(!dims(width,height)||!Array.isArray(masks)||masks.length<1||masks.length>200)throw Error('Choose 1–200 valid template masks.');
 const valid=masks.map(m=>{
  if(!m||![m.x,m.y,m.w,m.h].every(Number.isSafeInteger)||m.x<0||m.y<0||m.w<1||m.h<1||m.x+m.w>width||m.y+m.h>height)throw Error('Invalid template geometry.');
  return {x:m.x,y:m.y,w:m.w,h:m.h};
 });
 return {version:1,width,height,masks:valid};
}
export function applyMaskTemplate(raw,width,height){
 if(raw?.version!==1||!dims(width,height))throw Error('Unsupported mask template.');
 const t=makeMaskTemplate(raw.width,raw.height,raw.masks),sx=width/t.width,sy=height/t.height;
 if(Math.abs(sx/sy-1)>.02)throw Error('Template layout aspect ratio differs. Review and create new masks manually.');
 return t.masks.map(m=>normalizeRect({x:m.x*sx,y:m.y*sy,w:m.w*sx,h:m.h*sy},width,height));
}
