import {inspect,MAX_BYTES,MAX_PIXELS} from './preflight.mjs';
import {verifyCleanPng} from './verify.mjs';
import {encryptFile,decryptFile,digestFile,sha256Hex,MAX_SECURITY_FILE} from './security-tools-core.mjs';
import {buildZip} from './workflow-core.mjs';
const categories=new Set([
 'Author','Camera / device','Color profile / APP2 data','Color profile','Comment metadata','Date / time','EXIF','Embedded thumbnail / extra metadata','Extended camera / capture metadata','IPTC / Photoshop metadata','Location (GPS)','Other ancillary data','Resolution metadata','Text metadata','XMP / other APP1 metadata','JFIF / resolution data','Other application metadata','Email address','Possible IP address','Possible credential','Possible phone number','Possible identity number','Possible payment data','Possible name / address','QR code','Possible active actions / JavaScript','Possible embedded files','Possible metadata','Possible form fields','Possible annotations','Possible optional layers','Possible digital signatures','Possible hidden revisions'
]);
const statuses={
 'removed from verified output':'Removed from output',
 'covered in verified output':'Covered in output',
 'cropped out of verified output':'Excluded by crop',
 'needs review':'Needs review',
 'detected':'Indicator reported',
 'selected for redaction':'Selected for redaction; not verified',
 'selected for exclusion':'Selected for exclusion; not verified',
 'source object structures not copied':'Source structure not copied',
 'Source structures not copied; visible content requires review.':'Source structure not copied'
};
const bounded=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
export function normalizeReceipt(r){
 if(!r||typeof r!=='object'||Array.isArray(r)||!(r.app==='CleanShare'||r.schema==='cleanshare-security-receipt-v1'))throw Error('Choose a supported CleanShare receipt JSON.');
 let kind='File security checklist',rows=[],size=null,pages=null,masks=null,sha=null;
 const append=(v,group,page=null)=>{
  if(!Array.isArray(v))return;
  for(const x of v.slice(0,500)){
   if(rows.length>=500)break;
   const c=typeof x==='string'?x:x?.category;if(typeof c!=='string')continue;
   const category=categories.has(c)?c:'Other reported indicator';
   const status=typeof x==='string'?'Indicator reported':statuses[x?.status]||'Unverified status';
   rows.push({group,page,category,status});
  }
 };
 if(r.risks&&r.app==='CleanShare'){
  kind='Image privacy receipt';append(r.risks.metadata,'Metadata');append(r.risks.visible,'Visible suggestion');
  masks=bounded(r.redactions,0,200)?r.redactions:null;size=bounded(r.bytes,0,100*1024*1024)?r.bytes:null;
 }else if(r.app==='CleanShare'&&Array.isArray(r.pages)){
  kind='PDF privacy receipt';pages=Math.min(12,r.pages.length);append(r.sourceIndicators,'Source structure');
  for(let i=0;i<pages;i++){append(r.pages[i]?.risks,'Page suggestion',i+1);}
  masks=r.pages.slice(0,pages).reduce((s,p)=>s+(bounded(p?.masks,0,200)?p.masks:0),0);size=bounded(r.bytes,0,100*1024*1024)?r.bytes:null;
 }else if(r.app==='CleanShare'&&r.tool==='PDF toolbox'&&Array.isArray(r.files)){
  kind='PDF toolbox receipt';append(r.sourceIndicators,'Source structure');size=bounded(r.outputBytes,0,100*1024*1024)?r.outputBytes:null;
 }else if(r.schema==='cleanshare-security-receipt-v1'&&r.structure){
  append(r.structure.categories,'File indicator');size=bounded(r.sizeBytes,0,100*1024*1024)?r.sizeBytes:null;
  for(const [k,label] of [['reviewedVisible','Visible content reviewed'],['reviewedMetadata','Metadata reviewed'],['reviewedRecipient','Recipient reviewed']])rows.push({group:'User checklist',page:null,category:label,status:r.checklist?.[k]===true?'User confirmed':'Not confirmed'});
 }else throw Error('Unsupported or incomplete CleanShare receipt.');
 if(typeof r.sha256==='string'&&/^[a-fA-F0-9]{64}$/.test(r.sha256))sha=r.sha256.toLowerCase();
 return {kind,size,pages,masks,sha,rows,limitation:'Imported receipt, not a security certificate or antivirus verdict. No guarantee that all private information or threats were found.'};
}
export function preparePublicPng(a){
 if(!(a instanceof Uint8Array)||a.length<1||a.length>MAX_BYTES)throw Error('Choose a rebuilt PNG up to 20 MiB.');
 const info=inspect(a,MAX_PIXELS);
 if(info.kind!=='png')throw Error('Choose a PNG exported from Image cleaner.');
 verifyCleanPng(a,info.width,info.height);return {width:info.width,height:info.height,bytes:a.length};
}
export async function createDualPackage(publicFile,originalFile,password,repeat){
 if(password!==repeat)throw Error('Passwords do not match.');
 if(!(publicFile instanceof Blob)||!publicFile.size||publicFile.size>MAX_BYTES||!(originalFile instanceof Blob)||!originalFile.size||originalFile.size>MAX_SECURITY_FILE)throw Error('Select the public PNG and private original within the listed limits.');
 const publicBytes=new Uint8Array(await publicFile.arrayBuffer());preparePublicPng(publicBytes);
 const a=await sha256Hex(publicBytes),b=await digestFile(originalFile);
 if(a===b)throw Error('Public preview and private original are identical. Clean or redact the public copy first.');
 const lockedBytes=await encryptFile(originalFile,password);
 let recovered;
 try{recovered=await decryptFile(new Blob([lockedBytes]),password);if(await sha256Hex(recovered.bytes)!==b)throw Error('Private original verification failed.');}
 finally{recovered?.bytes?.fill(0);}
 const zip=buildZip([{name:'public-preview.png',bytes:publicBytes},{name:'private-original.cse',bytes:lockedBytes}]);return {publicBytes,lockedBytes,zip};
}
