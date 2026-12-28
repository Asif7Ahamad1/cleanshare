import {inspect,MAX_BYTES,MAX_PIXELS} from './preflight.mjs';
import {inspectPdf,PDF_MAX} from './pdf-core.mjs';
import {originHints} from './authenticity.mjs';

export const MAX_SECURITY_FILE=32*1024*1024, ENCRYPTION_HEADER_SIZE=48, PBKDF2_ROUNDS=600000;
const MAX_FILENAME=180, TAG_SIZE=16, MAX_PAYLOAD=MAX_SECURITY_FILE+2+MAX_FILENAME;
export const MAX_ENVELOPE_FILE=ENCRYPTION_HEADER_SIZE+MAX_PAYLOAD+TAG_SIZE;
const textEncoder=new TextEncoder(), textDecoder=new TextDecoder('utf-8',{fatal:true});
const MAGIC=Uint8Array.of(67,83,69,78,67,48,49,0); // CSENC01 NUL
const hex=b=>Array.from(b,x=>x.toString(16).padStart(2,'0')).join('');
const starts=(a,b,at=0)=>at>=0&&a.length>=at+b.length&&b.every((v,i)=>a[at+i]===v);
const str=(a,s,at=0)=>starts(a,textEncoder.encode(s),at);
const fail=s=>{throw Error(s)};
function requireWebCrypto(){if(!globalThis.crypto?.subtle||!globalThis.crypto?.getRandomValues)fail('Secure Web Crypto is unavailable. Open CleanShare over HTTPS or the local launcher.');return globalThis.crypto;}
function checkedSize(file,max){if(!file||!Number.isSafeInteger(file.size)||file.size<0||file.size>max||typeof file.arrayBuffer!=='function')fail('File size exceeds the supported limit or is invalid.');return file.size;}
async function readFile(file,max){const n=checkedSize(file,max);const b=new Uint8Array(await file.arrayBuffer());if(b.byteLength!==n)fail('File size changed while reading.');return b;}
export async function sha256Hex(data){
 const c=requireWebCrypto();
 if(!(data instanceof Uint8Array))fail('Expected a byte array.');
 if(data.byteLength>MAX_ENVELOPE_FILE)fail('File too large to hash.');
 return hex(new Uint8Array(await c.subtle.digest('SHA-256',data)));
}
export async function digestFile(file){const b=await readFile(file,MAX_ENVELOPE_FILE);try{return await sha256Hex(b);}finally{b.fill(0)}}
function normalizedHash(h){if(typeof h!=='string'||!/^[a-f0-9]{64}$/i.test(h.trim()))fail('Enter exactly 64 hexadecimal characters for a SHA-256 hash.');return h.trim().toLowerCase();}
export function compareHash(a,b){return normalizedHash(a)===normalizedHash(b);}
const signatures={
 png:{label:'PNG image',extensions:['png']},jpeg:{label:'JPEG image',extensions:['jpg','jpeg','jpe']},
 pdf:{label:'PDF document',extensions:['pdf']},gif:{label:'GIF image',extensions:['gif']},
 bmp:{label:'BMP image',extensions:['bmp','dib']},tiff:{label:'TIFF image',extensions:['tif','tiff']},
 webp:{label:'WebP image',extensions:['webp']},wav:{label:'WAVE audio',extensions:['wav','wave']},
 avi:{label:'AVI media',extensions:['avi']},ogg:{label:'Ogg container',extensions:['ogg','oga','ogv','opus']},
 flac:{label:'FLAC audio',extensions:['flac']},zip:{label:'ZIP-family container',extensions:['zip'],related:['docx','xlsx','pptx','docm','xlsm','pptm','dotx','xltx','potx','odt','ods','odp','epub','jar','apk']},
 gzip:{label:'GZIP compressed data',extensions:['gz','gzip','tgz']},sevenzip:{label:'7-Zip archive',extensions:['7z']},
 rar:{label:'RAR archive',extensions:['rar']},ole:{label:'OLE compound-file container',extensions:[],related:['doc','xls','ppt','msi','msg']},
 elf:{label:'ELF executable/container',extensions:[],related:['elf','so','o','bin']},
 pe:{label:'Windows PE executable/container',extensions:['exe','dll','sys','scr','ocx','cpl','efi','drv']},
 mz:{label:'MZ executable-family prefix',extensions:[],related:['exe','dll','sys','scr','ocx','cpl','efi','drv','com']},
 cse:{label:'CleanShare encrypted envelope',extensions:['cse']},
 unknown:{label:'Unrecognized or unconfirmed type',extensions:[]}
};
export function detectSignature(a){
 if(!(a instanceof Uint8Array))fail('Expected a byte array.');
 let kind='unknown';
 if(starts(a,[137,80,78,71,13,10,26,10]))kind='png';
 else if(starts(a,[255,216,255]))kind='jpeg';
 else if(str(a,'%PDF-'))kind='pdf';
 else if(str(a,'GIF87a')||str(a,'GIF89a'))kind='gif';
 else if(a.length>=14&&str(a,'BM'))kind='bmp';
 else if(starts(a,[73,73,42,0])||starts(a,[77,77,0,42])||starts(a,[73,73,43,0])||starts(a,[77,77,0,43]))kind='tiff';
 else if(a.length>=12&&str(a,'RIFF')&&str(a,'WEBP',8))kind='webp';
 else if(a.length>=12&&str(a,'RIFF')&&str(a,'WAVE',8))kind='wav';
 else if(a.length>=12&&str(a,'RIFF')&&str(a,'AVI ',8))kind='avi';
 else if(str(a,'OggS'))kind='ogg';
 else if(str(a,'fLaC'))kind='flac';
 else if(starts(a,[80,75,3,4])||starts(a,[80,75,5,6])||starts(a,[80,75,7,8]))kind='zip';
 else if(starts(a,[31,139,8]))kind='gzip';
 else if(starts(a,[55,122,188,175,39,28]))kind='sevenzip';
 else if(starts(a,[82,97,114,33,26,7,0])||starts(a,[82,97,114,33,26,7,1,0]))kind='rar';
 else if(starts(a,[208,207,17,224,161,177,26,225]))kind='ole';
 else if(starts(a,[127,69,76,70]))kind='elf';
 else if(str(a,'MZ')){
  kind='mz';
  if(a.length>=64){const offset=new DataView(a.buffer,a.byteOffset,a.byteLength).getUint32(60,true);if(offset>=64&&starts(a,[80,69,0,0],offset))kind='pe';}
 }else if(starts(a,MAGIC))kind='cse';
 const v=signatures[kind];return {kind,label:v.label};
}
function extension(filename){const name=String(filename).split(/[\\/]/).pop()||'';const i=name.lastIndexOf('.');return i>0&&i<name.length-1?name.slice(i+1).toLowerCase():'';}
export function compareExtension(filename,signature){
 const ext=extension(filename), type=signatures[signature?.kind]||signatures.unknown;
 if(!ext)return{status:'missing',message:'No final filename extension was found.'};
 if(type===signatures.unknown)return{status:'unknown',message:'The inspected prefix does not establish this file type.'};
 if(type.extensions.includes(ext))return{status:'match',message:'Filename extension matches the recognized byte signature.'};
 if(type.related?.includes(ext))return{status:'ambiguous',message:'Container or executable-family prefix is compatible, but the exact subtype is not established.'};
 return{status:'mismatch',message:'Final filename extension does not match the recognized byte signature.'};
}
export function safeFilename(name){
 let n=String(name??'').split(/[\\/]/).pop().replace(/[^A-Za-z0-9._-]/g,'_').replace(/^[.]+|[.]+$/g,'').slice(0,MAX_FILENAME).replace(/[.]+$/g,'');
 if(!n)n='file.bin';
 if(/^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i.test(n))n='file-'+n;
 return n.slice(0,MAX_FILENAME).replace(/[.]+$/g,'')||'file.bin';
}
export async function inspectFile(file){
 const name=typeof file?.name==='string'?safeFilename(file.name):'file.bin', size=file?.size;
 const result={filename:name,size:Number.isSafeInteger(size)&&size>=0?size:null,signature:{kind:'unknown',label:signatures.unknown.label},extension:{status:'unknown',message:'File type has not been established.'},structure:{status:'not checked',categories:[],message:'No full body validation is available for this type.'},authenticity:{status:'Unknown',clues:[],limitation:'Metadata-only origin hints are not proof. No cryptographic credentials, certificates or signatures are verified.'},certifiedSafe:false};
 if(!Number.isSafeInteger(size)||size<0||size>MAX_ENVELOPE_FILE||typeof file?.slice!=='function')return {...result,structure:{...result.structure,message:'File is too large for this workspace or invalid.'}};
 let prefix;
 try{
  prefix=new Uint8Array(await file.slice(0,4096).arrayBuffer());
  result.signature=detectSignature(prefix);
  result.extension=compareExtension(file.name,result.signature);
 }catch{return {...result,structure:{...result.structure,message:'Could not read the file prefix.'}}}
 finally{prefix?.fill(0)}
 const kind=result.signature.kind;
 const limit=kind==='pdf'?PDF_MAX:(kind==='png'||kind==='jpeg')?MAX_BYTES:kind==='cse'?MAX_ENVELOPE_FILE:0;
 if(!limit)return result;
 if(size>limit){result.structure.message='Recognized prefix only; body exceeds this format’s inspection limit.';return result;}
 let bytes;
 try{
  bytes=await readFile(file,limit);
  if(kind==='png'||kind==='jpeg'){
   const ranges=[], r=inspect(bytes,MAX_PIXELS,ranges);
   result.structure={status:'passed',categories:r.categories,dimensions:{width:r.width,height:r.height},message:'Supported image container structure checks passed; pixels were not decoded.'};
   result.authenticity=originHints(bytes,r,ranges);
  }else if(kind==='pdf'){
   const categories=inspectPdf(bytes);
   result.structure={status:'passed',categories,message:'Supported PDF preflight checks passed; this is not full parsing or signature verification.'};
  }else{
   parseEnvelope(bytes);
   result.structure={status:'passed',categories:[],message:'Version-1 envelope framing matches; ciphertext authenticity is not checked until password decryption succeeds.'};
  }
 }catch(e){
  result.structure={status:'rejected',categories:[],message:e instanceof Error?e.message:'Unsupported or malformed file.'};
 }finally{bytes?.fill(0)}
 return result;
}
function passwordBytes(password,encrypting){
 if(typeof password!=='string'||password.length>256||!password.length||(encrypting&&Array.from(password).length<12))fail(encrypting?'Choose a password or passphrase of at least 12 characters (maximum 256 UTF-8 bytes).':'Enter the password (maximum 256 UTF-8 bytes).');
 const b=textEncoder.encode(password);if(b.length>256){b.fill(0);fail('Password exceeds 256 UTF-8 bytes.');}return b;
}
async function deriveKey(password,salt,usage){
 const c=requireWebCrypto(), b=passwordBytes(password,usage==='encrypt');
 try{const material=await c.subtle.importKey('raw',b,{name:'PBKDF2'},false,['deriveKey']);return await c.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:PBKDF2_ROUNDS},material,{name:'AES-GCM',length:256},false,[usage]);}finally{b.fill(0);}
}
export function parseEnvelope(a){
 if(!(a instanceof Uint8Array)||a.byteLength<ENCRYPTION_HEADER_SIZE+TAG_SIZE+3||a.byteLength>MAX_ENVELOPE_FILE)fail('Invalid encrypted file size.');
 if(!starts(a,MAGIC)||a[8]!==1||a[9]!==1||a[10]!==1||a[11]!==0)fail('Unsupported encrypted file version or header.');
 const v=new DataView(a.buffer,a.byteOffset,a.byteLength);
 if(v.getUint32(12)!==PBKDF2_ROUNDS)fail('Unsupported encrypted file KDF parameters.');
 const payloadLength=v.getUint32(16);
 if(payloadLength<3||payloadLength>MAX_PAYLOAD||a.byteLength!==ENCRYPTION_HEADER_SIZE+payloadLength+TAG_SIZE)fail('Encrypted file length does not match its header.');
 return {version:1,payloadLength,header:a.slice(0,ENCRYPTION_HEADER_SIZE),salt:a.slice(20,36),iv:a.slice(36,48),ciphertext:a.subarray(ENCRYPTION_HEADER_SIZE)};
}
export async function encryptFile(file,password){
 const c=requireWebCrypto();const n=checkedSize(file,MAX_SECURITY_FILE);const p=passwordBytes(password,true);p.fill(0);
 const filename=textEncoder.encode(safeFilename(file.name)), payload=new Uint8Array(n+2+filename.length), header=new Uint8Array(ENCRYPTION_HEADER_SIZE);
 let input;
 try{
  input=await readFile(file,MAX_SECURITY_FILE);new DataView(payload.buffer).setUint16(0,filename.length);payload.set(filename,2);payload.set(input,2+filename.length);input.fill(0);
  header.set(MAGIC);header.set([1,1,1,0],8);const v=new DataView(header.buffer);v.setUint32(12,PBKDF2_ROUNDS);v.setUint32(16,payload.length);
  c.getRandomValues(header.subarray(20,36));c.getRandomValues(header.subarray(36,48));
  const key=await deriveKey(password,header.slice(20,36),'encrypt');
  const encrypted=new Uint8Array(await c.subtle.encrypt({name:'AES-GCM',iv:header.slice(36),additionalData:header,tagLength:128},key,payload));
  const result=new Uint8Array(header.length+encrypted.length);result.set(header);result.set(encrypted,header.length);return result;
 }finally{input?.fill(0);payload.fill(0);filename.fill(0);}
}
export async function decryptFile(file,password){
 const c=requireWebCrypto();let input,decoded;
 try{
  input=await readFile(file,MAX_ENVELOPE_FILE);const p=parseEnvelope(input);const key=await deriveKey(password,p.salt,'decrypt');
  try{decoded=new Uint8Array(await c.subtle.decrypt({name:'AES-GCM',iv:p.iv,additionalData:p.header,tagLength:128},key,p.ciphertext));}catch{fail('Authentication failed: wrong password, damaged file or altered ciphertext. No output produced.');}
  if(decoded.length!==p.payloadLength||decoded.length<3)fail('Invalid authenticated payload.');
  const n=new DataView(decoded.buffer).getUint16(0);
  if(n<1||n>MAX_FILENAME||2+n>decoded.length||decoded.length-2-n>MAX_SECURITY_FILE)fail('Invalid authenticated payload length.');
  let filename;try{filename=textDecoder.decode(decoded.subarray(2,2+n));}catch{fail('Invalid authenticated filename.');}
  if(safeFilename(filename)!==filename)fail('Unsafe authenticated filename.');
  return{filename,bytes:decoded.slice(2+n)};
 }finally{input?.fill(0);decoded?.fill(0);}
}
export function makeReceipt(report,checklist={},digest){
 const r={schema:'cleanshare-security-receipt-v1',sizeBytes:report.size,recognizedType:report.signature.label,extensionStatus:report.extension.status,extensionMessage:report.extension.message,structure:{status:report.structure.status,categories:[...report.structure.categories],message:report.structure.message},origin:{status:report.authenticity.status,clues:[...report.authenticity.clues],verified:false},checklist:{reviewedVisible:checklist.reviewedVisible===true,reviewedMetadata:checklist.reviewedMetadata===true,reviewedRecipient:checklist.reviewedRecipient===true},certifiedSafe:false,limitations:['Not an antivirus, malware scan or content safety determination.','File signatures identify known prefixes, not complete validity.','Metadata origin hints and possible signature markers are not cryptographic verification.','Manual checklist records user confirmations only.']};
 if(checklist.includeDigest===true)r.sha256=normalizedHash(digest);
 return r;
}

// Restore a familiar extension only when the authenticated plaintext itself
// passes the existing bounded image structure checks. Never trust its filename.
export function unlockedDownloadName(bytes){
 if(!(bytes instanceof Uint8Array)||bytes.length>MAX_BYTES)return 'cleanshare-decrypted.bin';
 try{
  const kind=detectSignature(bytes).kind;
  if(kind==='jpeg'||kind==='png'){
   const i=inspect(bytes,MAX_PIXELS);
   if(i.kind===kind)return kind==='jpeg'?'cleanshare-unlocked.jpg':'cleanshare-unlocked.png';
  }
 }catch{}
 return 'cleanshare-decrypted.bin';
}
export function lockSelectionMode(current,report){return report?.signature?.kind==='cse'?'decrypt':current==='decrypt'?'decrypt':'encrypt';}
