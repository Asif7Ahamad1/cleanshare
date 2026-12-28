import {test} from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {normalizeReceipt,preparePublicPng,createDualPackage} from '../public/assets/reports-share-core.mjs';
import {prepareDecode} from '../public/assets/preflight.mjs';
import {canonicalizePng} from '../public/assets/verify.mjs';
import {decryptFile} from '../public/assets/security-tools-core.mjs';
const fixture=n=>new Uint8Array(readFileSync(new URL('./fixtures/'+n,import.meta.url)));
test('imported categories shown only from fixed labels, no private strings',()=>{
 const r=normalizeReceipt({app:'CleanShare',format:'PNG',bytes:123,sha256:'a'.repeat(64),risks:{metadata:[{category:'Location (GPS)',status:'removed from verified output'},{category:'PRIVATE SECRET 477',status:'private-secret'}],visible:[{category:'Email address',status:'needs review'}]},filename:'private-user.txt'});
 assert(r.rows.some(x=>x.category==='Location (GPS)'&&x.status==='Removed from output'));assert(r.rows.some(x=>x.status==='Needs review'));assert(!JSON.stringify(r).includes('PRIVATE'));assert(!JSON.stringify(r).includes('private-user'));
 assert.throws(()=>normalizeReceipt({app:'other',data:'ignored'}));
});
test('public copy must be canonical rebuilt PNG; original encrypted in package',async()=>{
 const a=fixture('with_metadata.png'),parsed=prepareDecode(a),clean=canonicalizePng(parsed.bytes,parsed.info.width,parsed.info.height);
 assert.throws(()=>preparePublicPng(a));assert.equal(preparePublicPng(clean).width,parsed.info.width);
 const original=new File([a],'original.png',{type:'image/png'}),pw='synthetic long password 123';
 const result=await createDualPackage(new File([clean],'public.png'),original,pw,pw);
 assert.equal(result.publicBytes.length,clean.length);assert(result.lockedBytes.length>a.length);assert.deepEqual((await decryptFile(new File([result.lockedBytes],'private.cse'),pw)).bytes,a);
 assert(!new TextDecoder().decode(result.zip).includes('original.png'));
 await assert.rejects(createDualPackage(new File([clean],'public.png'),new File([clean],'same.png'),pw,pw),/identical/i);
});
