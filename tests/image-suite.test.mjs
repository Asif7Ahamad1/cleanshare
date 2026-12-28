import {test} from 'node:test';
import a from 'node:assert/strict';
import {resolveSize,cropRect,checkForm,qualityDetails,similarPhoto,printGrid,buildImageZip,canonicalWebp,chooseRaster,outputName} from '../public/assets/image-suite-core.mjs';
test('resize keeps aspect ratio or exact target and caps work',()=>{
 a.deepEqual(resolveSize(1200,900,600,0,true,16000000),{width:600,height:450});
 a.deepEqual(resolveSize(1200,900,100,100,true,16000000),{width:100,height:75});
 a.deepEqual(resolveSize(1200,900,100,100,false,16000000),{width:100,height:100});
 a.throws(()=>resolveSize(1200,900,8192,8192,false,16000000));
 a.throws(()=>resolveSize(1200,900,100,0,false,16000000));
});
test('cover crop geometry supports horizontal and vertical alignment',()=>{
 a.deepEqual(cropRect(400,300,100,100,0,100),{x:0,y:0,width:300,height:300});
 a.deepEqual(cropRect(400,300,100,100,100,50),{x:100,y:0,width:300,height:300});
 a.deepEqual(cropRect(300,400,100,100,50,100),{x:0,y:100,width:300,height:300});
});
test('form rules compare actual format, byte sizes, pixel bounds',()=>{
 let r=checkForm({kind:'jpeg',bytes:49969,width:400,height:400},{kind:'jpeg',minBytes:4000,maxBytes:50000,minWidth:200,maxHeight:400});
 a.equal(r.ok,true);
 a.equal(checkForm({kind:'png',bytes:3000,width:400,height:400},{kind:'jpeg',minBytes:4000,maxBytes:50000}).ok,false);
 a.throws(()=>checkForm({kind:'jpeg',bytes:500,width:10,height:10},{minBytes:1000,maxBytes:10}));
});
test('quality analysis is bounded and visual similarity distinguishes color',()=>{
 const rgba=new Uint8ClampedArray(9*8*4);for(let i=0;i<rgba.length;i+=4){rgba[i]=rgba[i+1]=rgba[i+2]=30;rgba[i+3]=255;}
 const q=qualityDetails(rgba,9,8,100,80),r=qualityDetails(rgba,9,8,100,80);a.ok(q.warnings.includes('Low resolution'));a.ok(q.warnings.includes('Possibly dark'));a.ok(similarPhoto(q.signature,r.signature));
 const white=qualityDetails(new Uint8ClampedArray(rgba.length).fill(255),9,8,100,80);a.equal(similarPhoto(q.signature,white.signature),false);
});
test('printed tiles fit A4 and invalid overflows fail',()=>{
 const p=printGrid(35,45,3,6,0);a.equal(p.tiles.length,6);a.equal(p.tiles[0].width,35);a.equal(p.tiles[0].height,45);
 a.throws(()=>printGrid(210,297,2,1,0));a.throws(()=>printGrid(35,45,3,80,0));
});
test('output names are generated without private data or path tricks',()=>{
 a.equal(outputName('../private',1,'jpeg'),'cleanshare-01.jpg');
 a.equal(outputName('application',12,'png'),'application-12.png');
 a.equal(outputName('a b',2,'webp'),'a-b-02.webp');
});
test('stored image zip bounded, magic and crc directory',async()=>{
 const b=await buildImageZip([{name:'safe-01.png',blob:new Blob([Uint8Array.of(1,2,3)])},{name:'safe-02.jpg',blob:new Blob([Uint8Array.of(4,5)])}]);
 const x=new Uint8Array(await b.arrayBuffer()),v=new DataView(x.buffer);
 a.equal(v.getUint32(0,true),0x04034b50);a.equal(v.getUint32(x.length-22,true),0x06054b50);a.equal(v.getUint16(x.length-12,true),2);
 await a.rejects(buildImageZip([{name:'../escape.png',blob:new Blob([Uint8Array.of(1)])}]));
 await a.rejects(buildImageZip([{name:'same.png',blob:new Blob(['a'])},{name:'same.png',blob:new Blob(['b'])}]));
});
function webp(chunks){const p=chunks.flatMap(([tag,payload])=>[...Buffer.from(tag),payload.length,0,0,0,...payload,...(payload.length%2?[0]:[])]);const n=p.length+4;return Uint8Array.from([...Buffer.from('RIFF'),n&255,n>>8,0,0,...Buffer.from('WEBP'),...p]);}
test('WebP output canonicalizer only retains bounded static image chunk',()=>{
 const vp8=[0,0,0,0x9d,1,0x2a,20,0,10,0,0,0];const b=webp([['EXIF',[1,2,3]],['VP8 ',vp8]]);
 const c=canonicalWebp(b,20,10);a.equal(Buffer.from(c).includes(Buffer.from('EXIF')),false);
 a.throws(()=>canonicalWebp(b,21,10));a.throws(()=>canonicalWebp(webp([['ANIM',[0]],['VP8 ',vp8]]),20,10));
});
test('generic raster encoder supports bounded fixed dimensions and arbitrary targets',async()=>{
 const e=async(w,h,q)=>({size:Math.ceil(w*h*(.2+q))});
 const r=await chooseRaster(100,100,2000,e,false,true);a.ok(r.blob.size<=2000);a.ok(r.width<100);
 await a.rejects(chooseRaster(100,100,100,e,true,true),/dimensions|target/i);
});
test('pixel comparison identifies changed pixels without confusing equal colors',async()=>{
 const {comparePixels}=await import('../public/assets/image-suite-core.mjs'),left=new Uint8ClampedArray([0,0,0,255,200,200,200,255]),right=new Uint8ClampedArray([12,0,0,255,200,200,200,255]);
 const d=comparePixels(left,right,2,1,10);a.equal(d.changed,1);a.equal(d.total,2);a.deepEqual([...d.rgba.slice(0,4)],[255,40,110,255]);a.equal(comparePixels(left,right,2,1,20).changed,0);
 a.throws(()=>comparePixels(left,right,2,2,0));
});
