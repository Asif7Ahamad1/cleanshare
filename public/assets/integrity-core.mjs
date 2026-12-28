import {sha256} from './integrity-vendor/sha2.js';
import {inspectFile,detectSignature,compareExtension,safeFilename,encryptFile,decryptFile,MAX_ENVELOPE_FILE} from './security-tools-core.mjs';
import {buildZip,verifyZip,safeStem} from './workflow-core.mjs';
export const HASH_CHUNK=1024*1024, MAX_FILES=100, MAX_FILE=2*1024**3, MAX_TOTAL=8*1024**3, AUDIT_BUDGET=100*1024**2, BACKUP_MAX=30*1024**2, BACKUP_FILES=20, MANIFEST_MAX=128*1024;
const SHA=/^[0-9a-f]{64}$/, SCHEMA='cleanshare-sha256-manifest';
const enc=new TextEncoder(), dec=new TextDecoder('utf-8',{fatal:true});
const integer=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
const hex=b=>Array.from(b,x=>x.toString(16).padStart(2,'0')).join('');
const id=i=>'file-'+String(i+1).padStart(3,'0');
const own=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).every(k=>keys.includes(k))&&keys.every(k=>Object.hasOwn(o,k));
function validFile(f,max=MAX_FILE,allowEmpty=true){
 if(!(f instanceof Blob)||!integer(f.size,allowEmpty?0:1,max))throw Error('Invalid or oversized selected file.');
 return f;
}
function validFiles(files,{maxCount=MAX_FILES,maxEach=MAX_FILE,maxTotal=MAX_TOTAL,allowEmpty=true}={}){
 if(!Array.isArray(files)||!integer(files.length,1,maxCount))throw Error('Choose 1–'+maxCount+' files.');
 let total=0;for(const f of files){validFile(f,maxEach,allowEmpty);total+=f.size;if(total>maxTotal)throw Error('Combined selection exceeds the byte limit.');}return total;
}
function nameOf(file){return safeFilename(typeof file.name==='string'?file.name:'file.bin');}
export async function hashFile(file,progress=()=>{}){
 validFile(file);const hash=sha256.create();let offset=0;
 try{
  for(;offset<file.size;){
   const end=Math.min(file.size,offset+HASH_CHUNK),bytes=new Uint8Array(await file.slice(offset,end).arrayBuffer());
   try{if(bytes.length!==end-offset)throw Error('File size changed while reading.');hash.update(bytes);}finally{bytes.fill(0);}
   offset=end;progress(offset,file.size);
  }
  const out=hash.digest();try{return hex(out);}finally{out.fill(0);}
 }finally{hash.destroy();}
}
export async function manifestFiles(files,names=false,progress=()=>{}){
 validFiles(files);if(typeof names!=='boolean')throw Error('Invalid name setting.');
 const entries=[];
 for(let i=0;i<files.length;i++){
  const f=files[i],sha=await hashFile(f,(done,total)=>progress(i,files.length,done,total));
  entries.push({id:id(i),size:f.size,sha256:sha,...(names?{name:nameOf(f)}:{})});
 }
 return {schema:SCHEMA,version:1,algorithm:'SHA-256',names,entries};
}
export function parseManifest(text){
 if(typeof text!=='string'||!text.length||enc.encode(text).length>MANIFEST_MAX)throw Error('Choose a manifest JSON up to 128 KiB.');
 let m;try{m=JSON.parse(text);}catch{throw Error('Invalid manifest JSON.');}
 if(!own(m,['schema','version','algorithm','names','entries'])||m.schema!==SCHEMA||m.version!==1||m.algorithm!=='SHA-256'||typeof m.names!=='boolean'||!Array.isArray(m.entries)||!integer(m.entries.length,1,MAX_FILES))throw Error('Unsupported manifest.');
 let total=0;
 const entries=m.entries.map((e,i)=>{
  if(!own(e,m.names?['id','size','sha256','name']:['id','size','sha256'])||e.id!==id(i)||!integer(e.size,0,MAX_FILE)||typeof e.sha256!=='string'||!SHA.test(e.sha256)||(m.names&&(typeof e.name!=='string'||!e.name||e.name!==safeFilename(e.name))))throw Error('Invalid manifest entry.');
  total+=e.size;if(total>MAX_TOTAL)throw Error('Manifest exceeds combined byte limit.');
  return {id:e.id,size:e.size,sha256:e.sha256,...(m.names?{name:e.name}:{})};
 });
 return {schema:SCHEMA,version:1,algorithm:'SHA-256',names:m.names,entries};
}
export async function verifyManifest(manifest,files,progress=()=>{}){
 const m=parseManifest(JSON.stringify(manifest)),a=await manifestFiles(files,false,progress),key=e=>e.size+':'+e.sha256;
 const pending=new Map();for(const e of m.entries){const k=key(e),l=pending.get(k)||[];l.push(e.id);pending.set(k,l);}
 let matched=0;const extraIds=[];
 for(const e of a.entries){const list=pending.get(key(e));if(list?.length){list.shift();matched++;}else extraIds.push(e.id);}
 const missingIds=[...pending.values()].flat();
 return {ok:missingIds.length===0&&extraIds.length===0,matched,expected:m.entries.length,selected:a.entries.length,missing:missingIds.length,extra:extraIds.length,missingIds,extraIds,comparison:'Sorted order and names are not compared. Match means same bytes only, not origin or safety.'};
}
async function prefixInfo(f){
 const bytes=new Uint8Array(await f.slice(0,Math.min(4096,f.size)).arrayBuffer());
 try{const signature=detectSignature(bytes),extension=compareExtension(typeof f.name==='string'?f.name:'',signature);return {format:signature.kind,label:signature.label,extension:extension.status};}finally{bytes.fill(0);}
}
export async function auditFolder(files,progress=()=>{}){
 const total=validFiles(files);let budget=AUDIT_BUDGET;const entries=[];
 for(let i=0;i<files.length;i++){
  const f=files[i],basic=await prefixInfo(f);let categories=[],status='prefix only',details='Only the recognized byte prefix was checked.';
  // Existing inspectors have their own exact format bounds. The aggregate body read
  // budget prevents broad folder selections from parsing unbounded data.
  if(['jpeg','png','pdf','cse'].includes(basic.format)&&f.size<=budget&&f.size<=32*1024**2){
   budget-=f.size;const r=await inspectFile(f);
   categories=r.structure.categories;status=r.structure.status;details=r.structure.message;
  }else if(['jpeg','png','pdf','cse'].includes(basic.format))details='Body preflight skipped because the folder inspection budget or per-file limit was reached.';
  entries.push({id:id(i),size:f.size,...basic,status,categories,details});
  progress(i,files.length,f.size,f.size);
 }
 return {schema:'cleanshare-folder-audit-v1',totalBytes:total,entries,bodyBudgetBytes:AUDIT_BUDGET,certifiedSafe:false,limitations:'Selected files only; names, paths and raw metadata values omitted. Category hints and prefix checks are not a complete content/privacy or antivirus scan.'};
}
const kinds=['any','pdf','jpeg','png','webp','gif','bmp','tiff','zip','cse'];
export async function verifyUploadPackage(files,rules,progress=()=>{}){
 const total=validFiles(files);
 if(!rules||!integer(rules.maxEach,1,MAX_FILE)||!integer(rules.maxTotal,1,MAX_TOTAL)||!integer(rules.maxCount,1,MAX_FILES)||!kinds.includes(rules.format))throw Error('Enter positive byte and file-count limits and a supported format.');
 const entries=[];
 for(let i=0;i<files.length;i++){
  const f=files[i],basic=await prefixInfo(f),checks={size:f.size<=rules.maxEach,format:rules.format==='any'||basic.format===rules.format};
  entries.push({id:id(i),size:f.size,...basic,checks,meets:Object.values(checks).every(Boolean)});progress(i,files.length,f.size,f.size);
 }
 const countCheck=files.length<=rules.maxCount,combinedCheck=total<=rules.maxTotal;
 return {schema:'cleanshare-upload-limits-v1',meets:countCheck&&combinedCheck&&entries.every(e=>e.meets),countCheck,combinedCheck,totalBytes:total,rules:{maxEach:rules.maxEach,maxTotal:rules.maxTotal,maxCount:rules.maxCount,format:rules.format},entries,limitations:'Only measured bytes, count and recognized prefixes are compared; technical limits are not portal acceptance, full validity or safety.'};
}
function backupName(f,i,includeNames){
 let name=nameOf(f),dot=name.lastIndexOf('.'),extension=dot>0&&/^[A-Za-z0-9]{1,12}$/.test(name.slice(dot+1))?name.slice(dot+1).toLowerCase():'bin';
 return id(i)+(includeNames?'-'+safeStem(dot>0?name.slice(0,dot):name):'')+'.'+extension;
}
export async function backupFiles(files,password,includeNames=false,progress=()=>{}){
 validFiles(files,{maxCount:BACKUP_FILES,maxEach:BACKUP_MAX,maxTotal:BACKUP_MAX,allowEmpty:false});
 if(typeof includeNames!=='boolean')throw Error('Invalid name setting.');
 const entries=[];let zipped;
 try{
  for(let i=0;i<files.length;i++){const f=files[i],bytes=new Uint8Array(await f.arrayBuffer());if(bytes.length!==f.size)throw Error('File size changed.');entries.push({name:backupName(f,i,includeNames),bytes});progress(i,files.length,f.size,f.size);}
  zipped=buildZip(entries);
  // Blob creation makes a stable copy; no unencrypted ZIP download or persistence.
  return await encryptFile(new File([zipped],'workspace.zip'),password);
 }finally{zipped?.fill(0);for(const e of entries)e.bytes.fill(0);}
}
function storedBackupEntries(bytes){
 if(!(bytes instanceof Uint8Array)||!integer(bytes.length,22,BACKUP_MAX+10000))throw Error('Not a supported portable backup archive.');
 const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),entries=[];let p=0,total=0;
 while(p+4<=bytes.length&&v.getUint32(p,true)===0x04034b50){
  if(p+30>bytes.length||entries.length>=BACKUP_FILES||v.getUint16(p+6,true)!==0x800||v.getUint16(p+8,true)!==0||v.getUint16(p+28,true)!==0)throw Error('Invalid stored ZIP entry.');
  const n=v.getUint16(p+26,true),len=v.getUint32(p+22,true),start=p+30+n,end=start+len;
  if(!integer(n,1,120)||!integer(len,1,BACKUP_MAX)||end>bytes.length||v.getUint32(p+18,true)!==len)throw Error('Invalid stored ZIP bounds.');
  total+=len;if(total>BACKUP_MAX)throw Error('Backup exceeds restore limit.');
  let name;try{name=dec.decode(bytes.subarray(p+30,start));}catch{throw Error('Invalid ZIP filename.');}
  entries.push({name,bytes:bytes.subarray(start,end)});p=end;
 }
 verifyZip(bytes,entries);return entries.length;
}
export async function restoreBackup(file,password){
 validFile(file,MAX_ENVELOPE_FILE,false);
 const decoded=await decryptFile(file,password);
 try{
  if(decoded.filename!=='workspace.zip')throw Error('This is not a CleanShare portable backup. Use the general decryption tool for other encrypted files.');
  const count=storedBackupEntries(decoded.bytes);
  return {bytes:decoded.bytes,count};
 }catch(e){decoded.bytes.fill(0);throw e;}
}
export async function releaseChecksum(file,expected,progress=()=>{}){
 if(typeof expected!=='string'||!SHA.test(expected.trim().toLowerCase()))throw Error('Enter a trusted 64-character SHA-256 value.');
 const actual=await hashFile(file,progress),matches=actual===expected.trim().toLowerCase();
 return {matches,sha256:actual,size:file.size,limitation:'A match confirms byte equality with the supplied checksum only. Obtain the expected value separately from a trusted release source.'};
}
