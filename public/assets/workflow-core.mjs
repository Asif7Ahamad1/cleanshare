import {crc32,isPng} from './crc.mjs';
import {inspect,MAX_PIXELS} from './preflight.mjs';
import {inspectPdf} from './pdf-core.mjs';
const MAX_TOTAL=100*1024*1024,MAX_FILES=20;
const enc=new TextEncoder(),reserved=/^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i;
const u16=(v,at,n)=>v.setUint16(at,n,true),u32=(v,at,n)=>v.setUint32(at,n,true);
function validateEntries(entries){
 if(!Array.isArray(entries)||!entries.length||entries.length>MAX_FILES)throw Error('Select 1–20 files.');
 let total=0;const names=new Set();
 return entries.map(({name,bytes})=>{
  if(typeof name!=='string'||!(/^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$/.test(name))||name.includes('..')||name.endsWith('.')||reserved.test(name))throw Error('Unsafe file name.');
  const key=name.toLowerCase();if(names.has(key))throw Error('Duplicate file name.');names.add(key);
  if(!(bytes instanceof Uint8Array)||!bytes.length)throw Error('Empty or invalid file.');
  total+=bytes.length;if(total>MAX_TOTAL)throw Error('ZIP exceeds 100 MiB.');
  return {name,bytes,n:enc.encode(name),crc:crc32(bytes)};
 });
}
export function safeStem(raw){
 if(typeof raw!=='string')return 'file';
 let s=raw.normalize('NFKD').replace(/[^A-Za-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,80).replace(/-+$/,'')||'file';
 if(reserved.test(s))s='file-'+s;return s;
}
export function packType(bytes,maxPixels=MAX_PIXELS){
 if(!(bytes instanceof Uint8Array)||!bytes.length||bytes.length>20*1024*1024)throw Error('Unsupported or oversized file.');
 if(isPng(bytes)||bytes[0]===255&&bytes[1]===216){const i=inspect(bytes,maxPixels);return {ext:i.kind==='png'?'png':'jpg',kind:i.kind,dimensions:[i.width,i.height],metadata:i.categories};}
 inspectPdf(bytes);return {ext:'pdf',kind:'pdf',metadata:[]};
}
export const WORKFLOW_STEPS=Object.freeze({
 'clean-image':{label:'Inspect and redact an image',href:'/image-cleaner.html',hint:'Save the verified output if you need to remove private details.'},
 'clean-pdf':{label:'Inspect and redact a PDF',href:'/pdf.html',hint:'Review every page and save the cleaned copy.'},
 'upload-form':{label:'Prepare a photo or signature',href:'/tools.html',hint:'Enter the required file format, dimensions and byte limits.'},
 'image-pdf':{label:'Convert images to PDF',href:'/tools.html',hint:'Select the images in order and download the new PDF.'},
 'pdf-pages':{label:'Organize or compress PDFs',href:'/pdf-tools.html',hint:'Review the visible result and save the output.'},
 'document-text':{label:'Inspect document or extract text',href:'/documents.html',hint:'Review locally detected content and copy only what you intend.'},
 'security':{label:'Check format, hash or encrypt',href:'/security-tools.html',hint:'Compare actual output or protect the finished file. Format checks are not antivirus.'},
 'pack':{label:'Rename and package output files',href:'#packager',hint:'Select your final copies and create a ZIP.'}
});
export function normalizeWorkflow(raw){
 if(!raw||typeof raw.name!=='string'||!raw.name.trim()||raw.name.length>80||!Array.isArray(raw.steps)||!raw.steps.length||raw.steps.length>8||raw.steps.some(x=>typeof x!=='string'||!Object.hasOwn(WORKFLOW_STEPS,x))||new Set(raw.steps).size!==raw.steps.length)throw Error('Invalid workflow settings.');
 return {name:raw.name.trim(),steps:[...raw.steps]};
}
export function buildZip(entries){
 const list=validateEntries(entries),centralSize=list.reduce((n,e)=>n+46+e.n.length,0),dataSize=list.reduce((n,e)=>n+30+e.n.length+e.bytes.length,0);
 const bytes=new Uint8Array(dataSize+centralSize+22),v=new DataView(bytes.buffer);let pos=0,cp=dataSize;
 for(const e of list){
  const offset=pos,n=e.n.length,len=e.bytes.length;
  u32(v,pos,0x04034b50);u16(v,pos+4,20);u16(v,pos+6,0x800);u16(v,pos+8,0);u16(v,pos+12,0x21);u32(v,pos+14,e.crc);u32(v,pos+18,len);u32(v,pos+22,len);u16(v,pos+26,n);
  bytes.set(e.n,pos+30);bytes.set(e.bytes,pos+30+n);pos+=30+n+len;
  u32(v,cp,0x02014b50);u16(v,cp+4,20);u16(v,cp+6,20);u16(v,cp+8,0x800);u16(v,cp+10,0);u16(v,cp+14,0x21);u32(v,cp+16,e.crc);u32(v,cp+20,len);u32(v,cp+24,len);u16(v,cp+28,n);u32(v,cp+42,offset);bytes.set(e.n,cp+46);cp+=46+n;
 }
 u32(v,cp,0x06054b50);u16(v,cp+8,list.length);u16(v,cp+10,list.length);u32(v,cp+12,centralSize);u32(v,cp+16,dataSize);
 verifyZip(bytes,entries);return bytes;
}
export function verifyZip(bytes,entries){
 const list=validateEntries(entries);
 if(!(bytes instanceof Uint8Array)||bytes.length<22||bytes.length>MAX_TOTAL+10000)throw Error('Invalid ZIP output.');
 const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),g16=p=>v.getUint16(p,true),g32=p=>v.getUint32(p,true);
 const eq=(p,a)=>p>=0&&p+a.length<=bytes.length&&a.every((x,i)=>bytes[p+i]===x);
 const assert=x=>{if(!x)throw Error('ZIP verification failed.');};
 const end=bytes.length-22,start=g32(end+16),size=g32(end+12);
 assert(g32(end)===0x06054b50&&g16(end+4)===0&&g16(end+6)===0&&g16(end+8)===list.length&&g16(end+10)===list.length&&g16(end+20)===0&&start+size===end);
 let local=0,cp=start;
 for(const e of list){
  const n=e.n.length,len=e.bytes.length;
  assert(local+30+n+len<=start&&cp+46+n<=end);
  assert(g32(local)===0x04034b50&&g16(local+6)===0x800&&g16(local+8)===0&&g32(local+14)===e.crc&&g32(local+18)===len&&g32(local+22)===len&&g16(local+26)===n&&g16(local+28)===0&&eq(local+30,e.n)&&eq(local+30+n,e.bytes));
  assert(g32(cp)===0x02014b50&&g16(cp+8)===0x800&&g16(cp+10)===0&&g32(cp+16)===e.crc&&g32(cp+20)===len&&g32(cp+24)===len&&g16(cp+28)===n&&g16(cp+30)===0&&g16(cp+32)===0&&g16(cp+34)===0&&g32(cp+42)===local&&eq(cp+46,e.n));
  local+=30+n+len;cp+=46+n;
 }
 assert(local===start&&cp===end);return true;
}
