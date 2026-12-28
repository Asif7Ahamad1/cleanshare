import {test} from 'node:test';
import assert from 'node:assert/strict';
import {targetBytes, fitPixels, pageForImage, chooseJpeg, canonicalJpeg} from '../public/assets/file-tools-core.mjs';
import {readFileSync} from 'node:fs';
test('decimal KB, bounds and invalid inputs',()=>{
  for(const [n,b] of [[10,10000],[50,50000],[100,100000],[20000,20000000]])assert.equal(targetBytes(n),b);
  for(const n of [0,9,-1,NaN,Infinity,20001,10.2,'50'])assert.throws(()=>targetBytes(n));
});
test('dimension limits preserve aspect ratio and never enlarge',()=>{
  assert.deepEqual(fitPixels(4000,3000,4e6),{width:2309,height:1732});
  assert.deepEqual(fitPixels(50,30,4e6),{width:50,height:30});
  assert.deepEqual(fitPixels(8192,1,2e6),{width:4096,height:1});
  assert.throws(()=>fitPixels(0,10,1e6));
});
test('image PDF page dimensions preserve orientation and fit A4 bounds',()=>{
  const p=pageForImage(4000,3000);assert(Math.abs(p.pointWidth/p.pointHeight-4/3)<0.00001);
  assert(p.pointWidth<=842&&p.pointHeight<=595);
  const v=pageForImage(3000,4000);assert(v.pointWidth<=595&&v.pointHeight<=842);
});
test('adaptive encoder respects byte ceiling, preferring resolution before quality',async()=>{
  let calls=0;
  const encoder=async(w,h,q)=>({size: Math.ceil(w*h*(0.2+q)),w,h,q});
  const r=await chooseJpeg(1000,800,500000,async(...a)=>{calls++;return encoder(...a)});
  assert.equal(r.width,1000);assert.equal(r.height,800);assert(r.blob.size<=500000);assert(r.quality>0.35);
  const s=await chooseJpeg(1000,800,10000,encoder);assert(s.width<1000);assert(s.blob.size<=10000);
  assert(calls<=12);
});
test('target impossible never returns an oversized file; bounded attempts',async()=>{
  let calls=0;await assert.rejects(chooseJpeg(2000,2000,10000,async()=>{calls++;return {size:20000}}),/target/i);
  assert(calls<=30);
});
test('JPEG canonicalization strips source metadata and checks dimensions',()=>{
  const data=new Uint8Array(readFileSync(new URL('./fixtures/with_metadata.jpg',import.meta.url)));
  const result=canonicalJpeg(data,40,30);assert(result.length<data.length);
  assert.throws(()=>canonicalJpeg(data,41,30));
  assert.throws(()=>canonicalJpeg(Uint8Array.from([...data,32]),40,30));
});
