import test from 'node:test';
import assert from 'node:assert/strict';
import {targetBytes,makeGroups,parsePageSelection,layoutDims,fitBox,rotatedDimensions,blankSuggestion,chooseTarget,validateMark} from '../public/assets/pdf-tools-core.mjs';
test('strict decimal KB validation',()=>{assert.equal(targetBytes(123),123000);for(const n of [NaN,Infinity,9,64001,1.2])assert.throws(()=>targetBytes(n));});
test('page range is ordered, unique, bounded and does not accept junk',()=>{assert.deepEqual(parsePageSelection('3, 1-2, 2',4),[2,0,1]);for(const v of ['0','5','2-1','1-2x','1,,2',''])assert.throws(()=>parsePageSelection(v,4));});
test('N-up and booklet groups pad only where explicitly requested',()=>{const p=[0,1,2,3,4];assert.deepEqual(makeGroups(p,2,false),[[0,1],[2,3],[4]]);assert.deepEqual(makeGroups(p,2,true),[[null,0],[1,null],[null,2],[3,4]]);});
test('rotation and paper dimensions preserve aspect and obey caps',()=>{assert.deepEqual(rotatedDimensions(500,700,90),{width:700,height:500});assert.throws(()=>rotatedDimensions(2,3,13));const d=layoutDims('a4','landscape',null,2_000_000);assert.ok(d.pointWidth>d.pointHeight);assert.ok(d.width*d.height<=2_000_000);assert.ok(d.width<=4096);const f=fitBox(400,100,0,0,200,200);assert.deepEqual(f,{x:0,y:75,w:200,h:50});});
test('blank-page suggestion conservative and only signals nearly white',()=>{const a=new Uint8Array(100*4).fill(255);assert.equal(blankSuggestion(a),true);a.set([0,0,0,255],40);assert.equal(blankSuggestion(a),false);assert.throws(()=>blankSuggestion(new Uint8Array(3)));});
test('bounded target search only returns a measured fitting result',async()=>{const attempts=[];const r=await chooseTarget(50000,async s=>{attempts.push(s);return {bytes:new Uint8Array(Math.ceil(300000*s*s)),scale:s}});assert.ok(r.bytes.length<=50000);assert.equal(attempts[0],1);assert.ok(attempts.length<=10);await assert.rejects(()=>chooseTarget(10000,async()=>({bytes:new Uint8Array(50000)})),/target/i);});
test('raster marks accept bounded normalized text and drawing coordinates',()=>{assert.deepEqual(validateMark({type:'text',text:'Hello',x:0.1,y:0.2,size:.05}),{type:'text',text:'Hello',x:.1,y:.2,size:.05});assert.throws(()=>validateMark({type:'text',text:'x'.repeat(301),x:0,y:0,size:.05}));assert.throws(()=>validateMark({type:'signature',strokes:[[[0,0],[1,2]]],x:0,y:0,size:.05}));});
test('explicit orientation applies to original-size paper without changing paper area',()=>{
 const o={width:500,height:700},d=layoutDims('original','landscape',null,2_000_000,o);assert.equal(d.pointWidth,700);assert.equal(d.pointHeight,500);
 const p=layoutDims('original','portrait',null,2_000_000,{width:700,height:500});assert.equal(p.pointWidth,500);assert.equal(p.pointHeight,700);
});
test('marks reject a fully off-page origin and text must contain visible characters',()=>{
 const m={type:'text',text:'Hi',x:0,y:0,size:.05};for(const v of [{...m,x:1},{...m,y:1},{...m,text:'   '}])assert.throws(()=>validateMark(v));
 assert.equal(validateMark({...m,x:.999,y:.999}).x,.999);
});
