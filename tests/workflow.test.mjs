import {test} from 'node:test';import assert from 'node:assert/strict';
import {buildZip,verifyZip,safeStem,normalizeWorkflow,packType} from '../public/assets/workflow-core.mjs';
import {readFileSync} from 'node:fs';
test('flat safe ZIP names; strict byte verification',()=>{
 const entries=[{name:'Photo.jpg',bytes:Uint8Array.of(1,2,3)},{name:'Marksheet.pdf',bytes:Uint8Array.of(5,6,7,8)}];
 const zip=buildZip(entries);assert.equal(new DataView(zip.buffer).getUint32(0,true),0x04034b50);
 assert.equal(verifyZip(zip,entries),true);const bad=zip.slice();bad[39]^=1;assert.throws(()=>verifyZip(bad,entries));
 for(const name of ['../x','/tmp/x','a\\b','CON.pdf','a..','a:foo',''])assert.throws(()=>buildZip([{name,bytes:Uint8Array.of(1)}]));
 assert.throws(()=>buildZip([entries[0],{...entries[0],name:'photo.JPG'}]),/duplicate/i);
});
test('safe naming and workflow whitelist',()=>{
 assert.equal(safeStem('  ASIF /\\ test.pdf  '),'ASIF-test-pdf');
 assert.equal(safeStem('CON'),'file-CON');
 assert.deepEqual(normalizeWorkflow({name:'Exam forms',steps:['clean-image','upload-form','pack']}),{name:'Exam forms',steps:['clean-image','upload-form','pack']});
 assert.throws(()=>normalizeWorkflow({name:'hidden',steps:['https://evil.test']}));assert.throws(()=>normalizeWorkflow({name:'dup',steps:['pack','pack']}));
});
test('packager derives extension from actual content',()=>{
 const a=new Uint8Array(readFileSync(new URL('./fixtures/with_metadata.png',import.meta.url)));
 const b=new Uint8Array(readFileSync(new URL('./fixtures/with_metadata.jpg',import.meta.url)));
 const c=new Uint8Array(readFileSync(new URL('./fixtures/privacy.pdf',import.meta.url)));
 assert.equal(packType(a).ext,'png');assert.equal(packType(b).ext,'jpg');assert.equal(packType(c).ext,'pdf');assert.throws(()=>packType(new Uint8Array([1,2,3])));
});
