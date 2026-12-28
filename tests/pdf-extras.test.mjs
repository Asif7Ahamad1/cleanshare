import test from 'node:test';
import assert from 'node:assert/strict';
import {rasterFingerprint,duplicateMatches,normalizeReviewedText,reviewedBookmarks,parseFormLabels,sourceLines} from '../public/assets/pdf-extras-core.mjs';
test('duplicates compare exact dimensions and RGBA, independent of filenames',async()=>{
 const pix=new Uint8ClampedArray(16).fill(255),other=pix.slice();other[0]=254;
 const a=await rasterFingerprint(pix,2,2),b=await rasterFingerprint(other,2,2),c=await rasterFingerprint(pix,1,4);
 assert.notEqual(a,b);assert.notEqual(a,c);assert.deepEqual(duplicateMatches([a,b,a,c,a]),[[2,4],[],[0,4],[],[0,2]]);
});
test('reviewed text is bounded ASCII and whitespace normalized without silent truncation',()=>{
 assert.equal(normalizeReviewedText('  A   B\r\n\tC '),'A B\nC');assert.equal(normalizeReviewedText(' '),'');
 for(const v of ['Hindi: नमस्ते','a\u0000b','a'.repeat(20001),Array(201).fill('x').join('\n')])assert.throws(()=>normalizeReviewedText(v));
});
test('bookmark titles are explicit reviewed ASCII, mapped only to current pages',()=>{
 assert.deepEqual(reviewedBookmarks([' Intro ','','Results'],3),[{title:'Intro',page:0},{title:'Results',page:2}]);
 assert.throws(()=>reviewedBookmarks(['one','two'],1));assert.throws(()=>reviewedBookmarks(['é'],1));
});
test('blank form labels are bounded authored text fields or checkboxes, no hidden scripts',()=>{
 assert.deepEqual(parseFormLabels('Name\n[ ] Accept terms'),[{label:'Name',type:'text'},{label:'Accept terms',type:'check'}]);
 for(const v of ['','[ ]','x\u0000y',Array(13).fill('Name').join('\n'),'क'])assert.throws(()=>parseFormLabels(v));
});
test('source text read preserves Unicode and uses explicit line endings; reports no hidden inference',()=>{
 assert.equal(sourceLines([{str:'Hello ',hasEOL:false},{str:'世界',hasEOL:true},{str:'next',hasEOL:false}]),'Hello  世界\nnext');
 assert.throws(()=>sourceLines([{str:'x'.repeat(20001)}]));
});
test('PDF.js structured Map fields are not mistaken for empty plain objects',async()=>{
 const {collectionEntries}=await import('../public/assets/pdf-extras-core.mjs');
 assert.deepEqual(collectionEntries(new Map([['field_01',[{type:'text'}]]])),[['field_01',[{type:'text'}]]]);
 assert.deepEqual(collectionEntries({JS:['action']}),[['JS',['action']]]);assert.deepEqual(collectionEntries(null),[]);
 assert.throws(()=>collectionEntries(['not a dictionary']));
});
