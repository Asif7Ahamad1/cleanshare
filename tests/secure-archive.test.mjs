import {test} from 'node:test';
import assert from 'node:assert/strict';
import {archiveEntries,validateEncryptedZip,createEncryptedZip,MAX_ARCHIVE_BYTES} from '../public/assets/secure-archive-core.mjs';
const files=[new File([Uint8Array.of(1,2,9,55)],'same.TXT'),new File([Uint8Array.of(21,31,11)],'../same.txt'),new File([new Uint8Array()], 'empty.bin')];
const pw='sample-long-random-zip-password-9873';
test('archive planning is flat, deterministic, collision free, and bounded',()=>{
 const plan=archiveEntries(files);
 assert.equal(plan.length,3);assert.equal(plan[0].name,'01-same.TXT');assert.equal(plan[1].name,'02-same.txt');
 assert(plan.every(p=>!p.name.includes('/')&&!p.name.includes('\\')));
 assert.throws(()=>archiveEntries([]));assert.throws(()=>archiveEntries(Array(13).fill(files[0])));
 assert.throws(()=>archiveEntries([{name:'large',size:MAX_ARCHIVE_BYTES+1}]));
});
test('actual AES-256 AE-2 creation verifies all original bytes, no downgrade even for empty entry',async()=>{
 const expected=archiveEntries(files),blob=await createEncryptedZip(files,pw,pw);
 const a=new Uint8Array(await blob.arrayBuffer()),result=validateEncryptedZip(a,expected);
 assert.equal(result.length,3);assert(result.every(r=>r.strength===3&&r.aesVersion===2));
 const central=result[0].centralOffset;
 const bad=a.slice();bad[central+10]=0;bad[central+11]=0;assert.throws(()=>validateEncryptedZip(bad,expected));
 const local=a.slice();local[result[0].localOffset+8]=0;local[result[0].localOffset+9]=0;assert.throws(()=>validateEncryptedZip(local,expected));
 assert.throws(()=>validateEncryptedZip(a.subarray(0,-1),expected));
 await assert.rejects(createEncryptedZip(files,pw,'different'),/match/);
});
