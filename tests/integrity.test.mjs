import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {hashFile,manifestFiles,parseManifest,verifyManifest,auditFolder,verifyUploadPackage,backupFiles,restoreBackup,releaseChecksum} from '../public/assets/integrity-core.mjs';
const f=(name,content)=>new File([content],name);
const h=s=>createHash('sha256').update(s).digest('hex');
test('incremental hashing handles empty, multi-chunk, and binary content',async()=>{
 const data=Uint8Array.from({length:2*1024*1024+33},(_,i)=>i%251);
 const b=new File([data],'private.bin');let progress=[];
 assert.equal(await hashFile(b,(at)=>progress.push(at)),h(data));
 assert.ok(progress.length>=3);assert.equal(progress.at(-1),b.size);
 assert.equal(await hashFile(f('empty','')),h(''));
});
test('manifest has no names by default; selected name opt-in excludes paths; strict multiset matching',async()=>{
 const a=f('private-name.txt','hello'),b=f('other.txt','world');
 const m=await manifestFiles([a,a,b]);assert.equal(m.names,false);assert.ok(!JSON.stringify(m).includes('private-name'));
 assert.equal(m.entries[0].sha256,h('hello'));
 const named=await manifestFiles([f('../../Secret Name.txt','hello')],true);
 assert.ok(named.entries[0].name&&!/[\/\\]/.test(named.entries[0].name));
 let parsed=parseManifest(JSON.stringify(m));
 assert.equal((await verifyManifest(parsed,[b,a,a])).ok,true);
 let diff=await verifyManifest(parsed,[a,b,f('new.txt','not matching')]);
 assert.equal(diff.ok,false);assert.equal(diff.missing,1);assert.equal(diff.extra,1);
 for(const invalid of [{...m,names:false,entries:[{...m.entries[0],name:'leak'}]},{...m,version:2},{...m,entries:[{...m.entries[0],size:-1}]}])assert.throws(()=>parseManifest(JSON.stringify(invalid)));
});
test('folder audit is category-only and explicit; no names, file content or identity claims',async()=>{
 const report=await auditFolder([f('private.pdf','%PDF-1.7\n/Metadata /JavaScript\n%%EOF\n'),f('mybank.txt','secret-content')]);
 const raw=JSON.stringify(report);assert.ok(raw.includes('Possible metadata'));assert.ok(raw.includes('Possible active'));assert.ok(!raw.includes('private.pdf'));assert.ok(!raw.includes('mybank.txt'));assert.ok(!raw.includes('secret-content'));
 assert.equal(report.entries[1].format,'unknown');
});
test('generic package technical limits compare size/count and actual signature, not extension',async()=>{
 const files=[f('hidden.jpg','%PDF-1.7\n%%EOF\n'),f('file.pdf','%PDF-1.7\n%%EOF\n')];
 const good=await verifyUploadPackage(files,{maxEach:100,maxTotal:500,maxCount:3,format:'pdf'});
 assert.equal(good.meets,true);assert.equal(good.entries[0].extension,'mismatch');assert.ok(!JSON.stringify(good).includes('hidden.jpg'));
 assert.equal((await verifyUploadPackage(files,{maxEach:10,maxTotal:500,maxCount:3,format:'pdf'})).meets,false);
 assert.equal((await verifyUploadPackage(files,{maxEach:100,maxTotal:500,maxCount:3,format:'jpeg'})).meets,false);
 assert.throws(()=>parseManifest('{"schema":"else"}'));
});
test('portable CSE backup authenticates and re-verifies stored ZIP; wrong password fails',async()=>{
 const password='test passphrase longer than twelve';
 let encrypted=await backupFiles([f('secret.txt','plaintext')],password);
 assert.equal(new TextDecoder().decode(encrypted.subarray(0,7)),'CSENC01');
 assert.ok(!new TextDecoder().decode(encrypted).includes('plaintext'));
 let restored=await restoreBackup(new Blob([encrypted]),password);
 assert.ok(restored.bytes instanceof Uint8Array);assert.equal(restored.count,1);
 assert.equal(new DataView(restored.bytes.buffer).getUint32(0,true),0x04034b50);
 await assert.rejects(restoreBackup(new Blob([encrypted]),'wrong password'));
 let check=encrypted.slice();check[check.length-1]^=1;await assert.rejects(restoreBackup(new Blob([check]),password));
});
test('release checksum comparison validates format; match is byte equality only',async()=>{
 const file=f('release.zip','released bytes');
 assert.equal((await releaseChecksum(file,h('released bytes'))).matches,true);
 assert.equal((await releaseChecksum(file,h('other bytes'))).matches,false);
 await assert.rejects(releaseChecksum(file,'not-a-checksum'));
});
