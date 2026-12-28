import {safeFilename,sha256Hex} from './security-tools-core.mjs';
import {ZipWriter,ZipReader,BlobReader,BlobWriter,Uint8ArrayWriter,configure} from './secure-archive/vendor/zip-native.min.mjs';
export const MAX_ARCHIVE_BYTES=32*1024*1024,MAX_ARCHIVE_FILES=12,MAX_ZIP_BYTES=MAX_ARCHIVE_BYTES+128*1024;
const enc=new TextEncoder(),dec=new TextDecoder('utf-8',{fatal:true});
function fail(m){throw Error(m)}
export function archiveEntries(list){
 const files=Array.from(list||[]);if(!files.length||files.length>MAX_ARCHIVE_FILES)fail('Select 1–12 files.');
 let total=0;return files.map((file,index)=>{
  if(!Number.isSafeInteger(file?.size)||file.size<0||file.size>MAX_ARCHIVE_BYTES)fail('Invalid file or archive size limit exceeded.');
  total+=file.size;if(total>MAX_ARCHIVE_BYTES)fail('Total original file size must not exceed 32 MiB.');
  return {name:String(index+1).padStart(2,'0')+'-'+safeFilename(file.name),size:file.size,file};
 });
}
function validatePassword(pw,repeat){
 if(typeof pw!=='string'||pw.length<16||pw.length>100||!/^[\x21-\x7e][\x20-\x7e]*[\x21-\x7e]$/.test(pw))fail('Use 16–100 printable English-keyboard characters, without leading or trailing spaces. Prefer a generated random password.');
 if(pw!==repeat)fail('Passwords do not match.');
}
function readAesExtra(a,v,offset,length){
 const end=offset+length;let aes=null;
 while(offset<end){
  if(offset+4>end)fail('Malformed ZIP extra fields.');
  const tag=v.getUint16(offset,true),n=v.getUint16(offset+2,true);offset+=4;
  if(offset+n>end)fail('Truncated ZIP extra field.');
  if(tag===0x9901){
   if(aes||n!==7||v.getUint16(offset,true)!==2||a[offset+2]!==65||a[offset+3]!==69||a[offset+4]!==3||v.getUint16(offset+5,true)!==0)fail('ZIP entry is not WinZip AES-256 AE-2 with stored content.');
   aes={aesVersion:2,strength:3};
  }else fail('Unexpected ZIP extra field in generated archive.');
  offset+=n;
 }
 if(!aes)fail('ZIP entry does not contain AES-256 metadata.');
 return aes;
}
// Read only our own bounded, non-ZIP64, stored AE-2 outputs. This is intentionally
// not a general-purpose parser for arbitrary untrusted ZIP files.
export function validateEncryptedZip(a,expected){
 if(!(a instanceof Uint8Array)||a.length<22||a.length>MAX_ZIP_BYTES||!Array.isArray(expected)||expected.length<1||expected.length>MAX_ARCHIVE_FILES)fail('Invalid generated ZIP size.');
 const v=new DataView(a.buffer,a.byteOffset,a.byteLength),end=a.length-22;
 if(v.getUint32(end,true)!==0x06054b50||v.getUint16(end+4,true)||v.getUint16(end+6,true)||v.getUint16(end+8,true)!==expected.length||v.getUint16(end+10,true)!==expected.length||v.getUint16(end+20,true)!==0)fail('Unexpected generated ZIP directory ending.');
 const centralLength=v.getUint32(end+12,true),centralStart=v.getUint32(end+16,true);
 if(centralStart+centralLength!==end)fail('Invalid ZIP central directory range.');
 let at=centralStart,localEnd=0;const entries=[];
 for(let i=0;i<expected.length;i++){
  const expect=expected[i],centralOffset=at;
  if(at+46>end||v.getUint32(at,true)!==0x02014b50)fail('Malformed ZIP directory entry.');
  const flags=v.getUint16(at+8,true),method=v.getUint16(at+10,true),crc=v.getUint32(at+16,true),stored=v.getUint32(at+20,true),source=v.getUint32(at+24,true);
  const fn=v.getUint16(at+28,true),ex=v.getUint16(at+30,true),cm=v.getUint16(at+32,true),local=v.getUint32(at+42,true);
  // Allow UTF-8 flag only in addition to encrypted; writer disables descriptor.
  if((flags&~0x0801)!==0||!(flags&1)||method!==99||crc!==0||source!==expect.size||stored!==source+28||!fn||cm||v.getUint16(at+34,true)!==0||at+46+fn+ex>end||local!==localEnd)fail('Unexpected or downgraded ZIP directory entry.');
  const name=dec.decode(a.subarray(at+46,at+46+fn));if(name!==expect.name||/[\\/]/.test(name))fail('Invalid generated ZIP filename.');
  const aes=readAesExtra(a,v,at+46+fn,ex);
  if(local+30>centralStart||v.getUint32(local,true)!==0x04034b50||v.getUint16(local+6,true)!==flags||v.getUint16(local+8,true)!==99||v.getUint32(local+14,true)!==0||v.getUint32(local+18,true)!==stored||v.getUint32(local+22,true)!==source)fail('ZIP local header does not match the AES directory entry.');
  const lfn=v.getUint16(local+26,true),lex=v.getUint16(local+28,true),dataStart=local+30+lfn+lex;
  if(lfn!==fn||dataStart+stored>centralStart||dec.decode(a.subarray(local+30,local+30+lfn))!==name)fail('Invalid local ZIP name or size.');
  readAesExtra(a,v,local+30+lfn,lex);localEnd=dataStart+stored;
  entries.push({...aes,name,localOffset:local,centralOffset});at+=46+fn+ex;
 }
 if(at!==end||localEnd!==centralStart)fail('Unexpected trailing or prepended ZIP entry data.');
 return entries;
}
export async function createEncryptedZip(list,password,repeat){
 if(!globalThis.crypto?.getRandomValues||!globalThis.crypto?.subtle)fail('Secure Web Crypto unavailable.');
 validatePassword(password,repeat);
 const plan=archiveEntries(list);if(plan.some(p=>!(p.file instanceof Blob)))fail('Select valid local file objects.');
 configure({useWebWorkers:false,useCompressionStream:true});
 const writer=new ZipWriter(new BlobWriter('application/zip'));
 const opts={password,encrypted:true,zipCrypto:false,encryptionStrength:3,level:0,zip64:false,dataDescriptor:false,extendedTimestamp:false,lastModDate:new Date(1980,0,1,0,0,0)};
 let reader;
 try{
  for(const p of plan)await writer.add(p.name,new BlobReader(p.file),opts);
  const blob=await writer.close();if(blob.size>MAX_ZIP_BYTES)fail('Archive output exceeds the bounded size.');
  const raw=new Uint8Array(await blob.arrayBuffer());validateEncryptedZip(raw,plan);raw.fill(0);
  reader=new ZipReader(new BlobReader(blob));const entries=await reader.getEntries();if(entries.length!==plan.length)fail('Archive entry count verification failed.');
  for(let i=0;i<entries.length;i++){
   const e=entries[i],p=plan[i];if(e.filename!==p.name||e.directory||!e.encrypted||e.zipCrypto||e.uncompressedSize!==p.size)fail('Archive verification failed.');
   let decoded,original;
   try{
    decoded=await e.getData(new Uint8ArrayWriter(),{password,checkSignature:true,checkAuthenticationCode:true});
    original=new Uint8Array(await p.file.arrayBuffer());
    if(decoded.length!==original.length||await sha256Hex(decoded)!==await sha256Hex(original))fail('Restored archive bytes do not match selected original.');
   }finally{decoded?.fill(0);original?.fill(0);}
  }
  let rejected=false;try{const wrong=await entries[0].getData(new Uint8ArrayWriter(),{password:password+'-wrong',checkSignature:true,checkAuthenticationCode:true});wrong?.fill(0);}catch{rejected=true;}
  if(!rejected)fail('Incorrect archive password unexpectedly accepted.');
  return blob;
 }finally{try{await reader?.close()}catch{}password='';repeat='';opts.password='';}
}
