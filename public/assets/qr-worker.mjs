import './ocr/jsQR.js';
import {normalizeRect} from './geometry.mjs';
// Only report approximate padded bounds, not the decoded QR payload.
self.onmessage=async({data:m})=>{let bitmap,canvas;try{
 const W=m.width,H=m.height;if(!(m.blob instanceof Blob)||m.blob.size>32*1024*1024||!Number.isSafeInteger(W)||!Number.isSafeInteger(H)||W<1||H<1||W*H>4_000_000)throw Error();
 bitmap=await createImageBitmap(m.blob);if(bitmap.width!==W||bitmap.height!==H)throw Error();canvas=new OffscreenCanvas(W,H);const ctx=canvas.getContext('2d',{alpha:false,willReadFrequently:true});ctx.drawImage(bitmap,0,0);
 const hits=[],tiles=[{x:0,y:0,w:W,h:H}];const ow=Math.ceil(W*.1),oh=Math.ceil(H*.1),mx=Math.floor(W/2),my=Math.floor(H/2);
 // jsQR can miss a full frame with multiple codes. Use overlapping quadrants too.
 if(W>=200&&H>=200)for(const [x0,x1] of [[0,mx+ow],[Math.max(0,mx-ow),W]])for(const [y0,y1] of [[0,my+oh],[Math.max(0,my-oh),H]])tiles.push({x:x0,y:y0,w:x1-x0,h:y1-y0});
 outer:for(const t of tiles){for(let attempt=0;attempt<4;attempt++){
  const data=ctx.getImageData(t.x,t.y,t.w,t.h);const hit=self.jsQR(data.data,t.w,t.h,{inversionAttempts:'attemptBoth'});if(!hit)break;
  const p=[hit.location.topLeftCorner,hit.location.topRightCorner,hit.location.bottomLeftCorner,hit.location.bottomRightCorner];const size=Math.max(...p.map(x=>x.x))-Math.min(...p.map(x=>x.x));const pad=Math.max(8,Math.ceil(size*.08)),x=t.x+Math.min(...p.map(p=>p.x))-pad,y=t.y+Math.min(...p.map(p=>p.y))-pad,right=t.x+Math.max(...p.map(p=>p.x))+pad,bottom=t.y+Math.max(...p.map(p=>p.y))+pad;const r=normalizeRect({x,y,w:right-x,h:bottom-y},W,H);hits.push({category:'QR code',rect:r});ctx.fillStyle='#fff';ctx.fillRect(r.x,r.y,r.w,r.h);if(hits.length>=4)break outer;
 }}self.postMessage({id:m.id,hits,limited:hits.length>=4});
 }catch{self.postMessage({id:m.id,error:true});}finally{bitmap?.close();if(canvas){canvas.width=1;canvas.height=1;}}};
self.postMessage({ready:true});
