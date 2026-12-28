import {test} from 'node:test';import a from 'node:assert/strict';
import {validateCorners,warpPerspective,suggestCorners,recommendCandidate} from '../public/assets/image-advanced-core.mjs';
const full=[[0,0],[100,0],[100,100],[0,100]];
test('corner validation accepts ordered convex quad and rejects invalid geometry',()=>{
 a.deepEqual(validateCorners(full),full);
 for(const q of [[[0,0],[100,100],[100,0],[0,100]],[[0,0],[100,0],[50,50],[0,100]],[[0,0],[1,0],[1,1],[0,1]],[[0,0],[101,0],[100,100],[0,100]],[[0,0],[100,0],[100,100],[100,100]]])a.throws(()=>validateCorners(q));
});
test('identity rectification and ordered trapezoid produce expected bounded pixels',()=>{
 const w=5,h=5,rgba=new Uint8ClampedArray(w*h*4);for(let y=0;y<h;y++)for(let x=0;x<w;x++){let i=(y*w+x)*4;rgba[i]=x*50;rgba[i+1]=y*50;rgba[i+3]=255;}
 const identity=warpPerspective(rgba,w,h,full,4e6);a.equal(identity.width,w);a.equal(identity.height,h);a.deepEqual(identity.rgba,rgba);
 const q=[[20,0],[80,0],[100,100],[0,100]],corrected=warpPerspective(rgba,w,h,q,4e6);a.equal(corrected.width,5);a.equal(corrected.height,5);a.ok(corrected.rgba[0]>0);
});
test('rectification bounds output by pixel cap and preserves alpha white',()=>{
 const w=100,h=100,rgba=new Uint8ClampedArray(w*h*4).fill(255),r=warpPerspective(rgba,w,h,full,1000);a.ok(r.width*r.height<=1000);
 const transparent=new Uint8ClampedArray(16);a.deepEqual([...warpPerspective(transparent,2,2,full,4).rgba],Array(16).fill(255));
 a.throws(()=>warpPerspective(rgba,w,h,[[0,0],[100,0],[1,1],[0,100]],1000));
});
test('edge suggestion finds contrasting document but refuses uniform or border-touching image',()=>{
 const w=80,h=100,rgba=new Uint8ClampedArray(w*h*4);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=(y*w+x)*4;rgba[i]=rgba[i+1]=rgba[i+2]=x>=15&&x<=65&&y>=10&&y<=90?240:25;rgba[i+3]=255;}
 const q=suggestCorners(rgba,w,h);a.ok(q);a.ok(Math.abs(q[0][0]-19)<3&&Math.abs(q[3][1]-91)<3);
 a.equal(suggestCorners(new Uint8ClampedArray(rgba.length).fill(255),w,h),null);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=(y*w+x)*4;rgba[i]=rgba[i+1]=rgba[i+2]=x<=65&&y>=10&&y<=90?240:25;}
 a.equal(suggestCorners(rgba,w,h),null);
});
test('format recommendation ranks measured eligible pixels then lossless PNG then actual bytes',()=>{
 const c=[{kind:'jpeg',width:100,height:100,bytes:80,form:{ok:true}},{kind:'webp',width:100,height:100,bytes:70,form:{ok:true}},{kind:'png',width:100,height:100,bytes:90,form:{ok:true}}];
 a.equal(recommendCandidate(c,100).kind,'png');a.equal(recommendCandidate(c.filter(x=>x.kind!=='png'),100).kind,'webp');
 a.equal(recommendCandidate([{...c[0],width:200,bytes:110},c[1]],100).kind,'webp');
 a.equal(recommendCandidate(c.map(x=>({...x,form:{ok:false}})),100),null);
 a.equal(recommendCandidate([{...c[0],bytes:1,width:80},c[1]],100).kind,'webp');
});
