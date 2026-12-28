import {MAX_PIXELS} from './preflight.mjs';
const int=(x,min,max)=>Number.isSafeInteger(x)&&x>=min&&x<=max;
export const DEFAULT_CORNERS=Object.freeze([[0,0],[100,0],[100,100],[0,100]].map(Object.freeze));
export function validateCorners(corners){
 if(!Array.isArray(corners)||corners.length!==4||corners.some(p=>!Array.isArray(p)||p.length!==2||p.some(v=>!Number.isFinite(v)||v<0||v>100)))throw Error('Enter four corners within 0–100% of the source.');
 const q=corners.map(p=>[...p]);let area=0;
 for(let i=0;i<4;i++){
  const [x,y]=q[i],[x2,y2]=q[(i+1)%4],[x3,y3]=q[(i+2)%4],cross=(x2-x)*(y3-y2)-(y2-y)*(x3-x2);
  if(Math.hypot(x2-x,y2-y)<2||cross<=5)throw Error('Corners must form a non-crossing convex page in order: top-left, top-right, bottom-right, bottom-left.');
  area+=x*y2-y*x2;
 }
 if(area<500)throw Error('Selected page is too small to rectify safely.');
 return q;
}
function project(q){
 const [[x0,y0],[x1,y1],[x2,y2],[x3,y3]]=q;
 const dx1=x1-x2,dx2=x3-x2,dy1=y1-y2,dy2=y3-y2,sx=x0-x1+x2-x3,sy=y0-y1+y2-y3;
 const divisor=dx1*dy2-dx2*dy1;if(Math.abs(divisor)<1e-6)throw Error('Page perspective is too extreme.');
 const g=(sx*dy2-dx2*sy)/divisor,h=(dx1*sy-sx*dy1)/divisor;
 if(![1,1+g,1+h,1+g+h].every(x=>Number.isFinite(x)&&x>=.02&&x<=50))throw Error('Page perspective is too extreme.');
 return [x1-x0+g*x1,x3-x0+h*x3,x0,y1-y0+g*y1,y3-y0+h*y3,y0,g,h];
}
export function warpPerspective(rgba,w,h,corners,cap=4_000_000){
 if(!int(w,2,8192)||!int(h,2,8192)||w*h>MAX_PIXELS||!(rgba instanceof Uint8ClampedArray)||rgba.length!==w*h*4||!int(cap,4,4_000_000))throw Error('Source pixels exceed rectification limits.');
 const p=validateCorners(corners).map(([x,y])=>[x*(w-1)/100,y*(h-1)/100]),distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
 let width=Math.round(Math.max(distance(p[0],p[1]),distance(p[3],p[2])))+1,height=Math.round(Math.max(distance(p[0],p[3]),distance(p[1],p[2])))+1;
 const s=Math.min(1,4096/width,4096/height,Math.sqrt(cap/(width*height)));width=Math.max(2,Math.floor(width*s));height=Math.max(2,Math.floor(height*s));if(width*height>cap)throw Error('Page proportions exceed rectification limits.');
 const [a,b,c,d,e,f,g,k]=project(p),out=new Uint8ClampedArray(width*height*4);
 const du=1/(width-1),dv=1/(height-1);
 for(let y=0;y<height;y++){const v=y*dv;for(let x=0;x<width;x++){
  const u=x*du,den=g*u+k*v+1,px=Math.max(0,Math.min(w-1,(a*u+b*v+c)/den)),py=Math.max(0,Math.min(h-1,(d*u+e*v+f)/den)),ix=Math.floor(px),iy=Math.floor(py),fx=px-ix,fy=py-iy;
  const i00=(iy*w+ix)*4,i10=(iy*w+Math.min(w-1,ix+1))*4,i01=(Math.min(h-1,iy+1)*w+ix)*4,i11=(Math.min(h-1,iy+1)*w+Math.min(w-1,ix+1))*4,j=(y*width+x)*4;
  const w00=(1-fx)*(1-fy),w10=fx*(1-fy),w01=(1-fx)*fy,w11=fx*fy;
  const a00=rgba[i00+3]/255,a10=rgba[i10+3]/255,a01=rgba[i01+3]/255,a11=rgba[i11+3]/255;
  const opaque=a00===1&&a10===1&&a01===1&&a11===1;
  for(let z=0;z<3;z++)out[j+z]=opaque?rgba[i00+z]*w00+rgba[i10+z]*w10+rgba[i01+z]*w01+rgba[i11+z]*w11:(rgba[i00+z]*a00+255*(1-a00))*w00+(rgba[i10+z]*a10+255*(1-a10))*w10+(rgba[i01+z]*a01+255*(1-a01))*w01+(rgba[i11+z]*a11+255*(1-a11))*w11;
  out[j+3]=255;
 }}
 return {width,height,rgba:out};
}
export function suggestCorners(rgba,w,h){
 if(!int(w,8,128)||!int(h,8,128)||!(rgba instanceof Uint8ClampedArray)||rgba.length!==w*h*4)return null;
 const grey=new Float32Array(w*h),border=[];
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=y*w+x,j=i*4,g=.299*rgba[j]+.587*rgba[j+1]+.114*rgba[j+2];grey[i]=g;if(y===0||x===0||y===h-1||x===w-1)border.push(g);}
 border.sort((x,y)=>x-y);const median=border[border.length>>1],spread=border[Math.floor(border.length*.9)]-border[Math.floor(border.length*.1)];
 if(spread>50)return null;
 const mask=Uint8Array.from(grey,x=>Math.abs(x-median)>Math.max(35,spread+15)?1:0),queue=new Int32Array(w*h);let best=null;
 for(let i=0;i<mask.length;i++){
  if(!mask[i])continue;mask[i]=0;let head=0,tail=1,touches=false;queue[0]=i;
  const extremes=[null,null,null,null],scores=[Infinity,-Infinity,-Infinity,Infinity];
  while(head<tail){
   const p=queue[head++],x=p%w,y=Math.floor(p/w);if(!x||!y||x===w-1||y===h-1)touches=true;
   const s=[x+y,x-y,x+y,x-y];
   for(let j=0;j<4;j++)if((j===0||j===3)?s[j]<scores[j]:s[j]>scores[j]){scores[j]=s[j];extremes[j]=[x,y];}
   const push=v=>{if(mask[v]){mask[v]=0;queue[tail++]=v;}};
   if(x)push(p-1);if(x<w-1)push(p+1);if(y)push(p-w);if(y<h-1)push(p+w);
  }
  if(!touches&&tail>=w*h*.15&&tail<=w*h*.90&&(!best||tail>best.area))best={area:tail,corners:extremes};
 }
 if(!best)return null;
 try{return validateCorners(best.corners.map(([x,y])=>[Math.round(x/(w-1)*1000)/10,Math.round(y/(h-1)*1000)/10]));}catch{return null;}
}
export function recommendCandidate(candidates,target=null){
 if(!Array.isArray(candidates)||candidates.length>3)throw Error('Invalid candidate set.');
 const usable=candidates.filter(c=>c&&['png','jpeg','webp'].includes(c.kind)&&int(c.width,1,8192)&&int(c.height,1,8192)&&int(c.bytes,1,20*1024*1024)&&(!target||c.bytes<=target)&&c.form?.ok!==false);
 usable.sort((a,b)=>b.width*b.height-a.width*a.height||Number(b.kind==='png')-Number(a.kind==='png')||a.bytes-b.bytes);
 return usable[0]??null;
}
