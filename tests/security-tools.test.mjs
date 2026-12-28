import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {sha256Hex, compareHash, detectSignature, compareExtension, inspectFile, encryptFile, decryptFile, parseEnvelope, ENCRYPTION_HEADER_SIZE, MAX_SECURITY_FILE, MAX_ENVELOPE_FILE, makeReceipt, safeFilename} from '../public/assets/security-tools-core.mjs';
const enc=new TextEncoder(), fixture=n=>new Uint8Array(readFileSync(new URL('./fixtures/'+n,import.meta.url)));
const file=(name,bytes)=>new File([bytes],name);
const pw='a strong sample passphrase';
test('SHA-256 exact bytes and known digest; invalid digest rejected',async()=>{
 const d=await sha256Hex(enc.encode('abc'));
 assert.equal(d,'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
 assert.equal(compareHash(d,d.toUpperCase().trim()),true);
 assert.equal(compareHash(d,'0'.repeat(64)),false);
 assert.throws(()=>compareHash(d,'abc'));
});
test('extension match, clear mismatch and generic ZIP ambiguity',()=>{
 assert.equal(compareExtension('photo.JPEG',detectSignature(fixture('ordinary.jpg'))).status,'match');
 assert.equal(compareExtension('file.png',detectSignature(fixture('ordinary.jpg'))).status,'mismatch');
 assert.equal(compareExtension('x.docx',detectSignature(Uint8Array.of(80,75,3,4,0,0,0,0))).status,'ambiguous');
 assert.equal(compareExtension('x.txt',detectSignature(enc.encode('hello'))).status,'unknown');
 assert.equal(compareExtension('x',detectSignature(fixture('ordinary.jpg'))).status,'missing');
 assert.equal(compareExtension('x.jpg.exe',detectSignature(fixture('ordinary.jpg'))).status,'mismatch');
 assert.equal(detectSignature(enc.encode('GIF89a')).kind,'gif');
 assert.equal(detectSignature(fixture('unsupported.webp')).kind,'webp');
 assert.equal(detectSignature(Uint8Array.of(137,80,78,71)).kind,'unknown');
});
test('full JPEG/PNG/PDF inspection is bounded, category-only and never safety certification',async()=>{
 const a=await inspectFile(file('private.jpg',fixture('with_metadata.jpg')));
 assert.equal(a.signature.kind,'jpeg');assert.equal(a.structure.status,'passed');
 assert(a.structure.categories.includes('Location (GPS)'));assert.equal(a.authenticity.status,'Camera metadata present — origin unverified');
 assert(!JSON.stringify(a).includes('PRIVATE_AUTHOR'));
 assert.equal(a.filename,'private.jpg');assert(!a.certifiedSafe);
 const b=await inspectFile(file('private.png',fixture('with_metadata.png')));assert(b.structure.categories.includes('Text metadata'));
 assert(!JSON.stringify(b).includes('SYNTHETIC_PRIVATE_CANARY'));
 const c=await inspectFile(file('sample.pdf',fixture('privacy.pdf')));assert.equal(c.signature.kind,'pdf');assert(c.structure.categories.length);
 const malformed=await inspectFile(file('oops.jpg',fixture('ordinary.jpg').slice(0,-3)));assert.equal(malformed.structure.status,'rejected');
 const a2=await inspectFile({name:'big.jpg',size:MAX_SECURITY_FILE+1,arrayBuffer(){throw Error('must not read')},slice(){throw Error('must not read')}});
 assert.equal(a2.structure.status,'not checked'); assert.equal(a2.signature.kind,'unknown');
});
test('safe filename never carries path, reserved Windows basename or controls',()=>{
 assert.equal(safeFilename('../../secret.jpg'), 'secret.jpg');
 assert.equal(safeFilename('CON.txt'),'file-CON.txt');
 assert.equal(safeFilename('bad\u0000\u202E.exe'),'bad__.exe');
 assert.equal(safeFilename(''),'file.bin');
});
test('password AES-GCM round-trip, random ciphertext, filename private and authenticated',async()=>{
 const plain=enc.encode('secret content'), original=file('private-name.txt',plain);
 const a=await encryptFile(original,pw), b=await encryptFile(original,pw);
 assert.notDeepEqual(a,b);
 assert(!Buffer.from(a).includes(Buffer.from('private-name.txt')));assert(!Buffer.from(a).includes(Buffer.from('secret content')));
 assert.equal(parseEnvelope(a).version,1);assert.equal(parseEnvelope(a).header.byteLength,ENCRYPTION_HEADER_SIZE);
 const recovered=await decryptFile(file('safe.cse',a),pw);assert.deepEqual(recovered.bytes,plain);
 assert.equal(recovered.filename,'private-name.txt');
 await assert.rejects(decryptFile(file('safe.cse',a),'wrong password'),/authentication/i);
 const tamper=a.slice();tamper[tamper.length-1]^=1;
 await assert.rejects(decryptFile(file('safe.cse',tamper),pw),/authentication/i);
 const saltTamper=a.slice();saltTamper[20]^=1;
 await assert.rejects(decryptFile(file('safe.cse',saltTamper),pw),/authentication/i);
});
test('envelope parser rejects unknown version, KDF inflation, truncation and trailing bytes before password',async()=>{
 const a=await encryptFile(file('zero.bin',new Uint8Array()),pw);
 assert.throws(()=>parseEnvelope(a.subarray(0,20)));
 for(const i of [8,9,10,11,12,15,16,19]){
  const m=a.slice();m[i]^=1;assert.throws(()=>parseEnvelope(m), 'header field '+i);
 }
 assert.throws(()=>parseEnvelope(a.subarray(0,-1)));
 assert.throws(()=>parseEnvelope(Uint8Array.from([...a,0])));
 await assert.rejects(encryptFile({name:'x',size:MAX_SECURITY_FILE+1,arrayBuffer(){throw Error('must not read')}},pw),/size/i);
 await assert.rejects(decryptFile({name:'x',size:MAX_ENVELOPE_FILE+1,arrayBuffer(){throw Error('must not read')}},pw),/size/i);
 await assert.rejects(encryptFile(file('x',enc.encode('x')),'short'),/password|passphrase/i);
});
test('privacy receipt deliberately omits filename and digest unless user opted in',async()=>{
 const report=await inspectFile(file('private.jpg',fixture('with_metadata.jpg')));
 const r=makeReceipt(report,{reviewedVisible:true,reviewedMetadata:true,reviewedRecipient:false,includeDigest:false},'a'.repeat(64));
 const s=JSON.stringify(r);
 assert(!s.includes('private.jpg'));assert(!s.includes('PRIVATE_AUTHOR'));assert(!s.includes('a'.repeat(64)));assert.equal(r.checklist.reviewedRecipient,false);
 const h=makeReceipt(report,{includeDigest:true},'a'.repeat(64));assert.equal(h.sha256,'a'.repeat(64));
});
