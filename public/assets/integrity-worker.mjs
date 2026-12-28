import {manifestFiles,parseManifest,verifyManifest,auditFolder,verifyUploadPackage,backupFiles,restoreBackup,releaseChecksum,MANIFEST_MAX} from './integrity-core.mjs';
let busy=false;
const send=(id,value)=>self.postMessage({id,...value});
self.onmessage=async({data:m})=>{
 if(!m||!Number.isSafeInteger(m.id)||busy)return;
 busy=true;const id=m.id;
 const progress=(index,count,done,total)=>send(id,{type:'progress',index,count,done,total});
 try{
  let report,blob,name,recovered=false;
  if(m.action==='manifest-make'){
   report=await manifestFiles(m.files,m.names,progress);name='cleanshare-manifest.json';
  }else if(m.action==='manifest-verify'){
   if(!(m.reference instanceof Blob)||!m.reference.size||m.reference.size>MANIFEST_MAX)throw Error('Choose a manifest JSON up to 128 KiB.');
   report=await verifyManifest(parseManifest(await m.reference.text()),m.files,progress);name='cleanshare-manifest-check.json';
  }else if(m.action==='audit'){
   report=await auditFolder(m.files,progress);name='cleanshare-folder-audit.json';
  }else if(m.action==='upload'){
   report=await verifyUploadPackage(m.files,m.rules,progress);name='cleanshare-upload-check.json';
  }else if(m.action==='backup-make'){
   const bytes=await backupFiles(m.files,m.password,m.names,progress);
   try{blob=new Blob([bytes],{type:'application/octet-stream'});report={kind:'backup',bytes:blob.size,count:m.files.length};name='cleanshare-workspace.cse';}finally{bytes.fill(0);}
  }else if(m.action==='backup-restore'){
   const x=await restoreBackup(m.file,m.password);
   try{blob=new Blob([x.bytes],{type:'application/zip'});report={kind:'restore',bytes:blob.size,count:x.count};name='cleanshare-restored-workspace.zip';recovered=true;}finally{x.bytes.fill(0);}
  }else if(m.action==='release'){
   report=await releaseChecksum(m.file,m.expected,(done,total)=>progress(0,1,done,total));name='cleanshare-release-check.json';
  }else throw Error('Unsupported integrity action.');
  if(!blob)blob=new Blob([JSON.stringify(report,null,2)],{type:'application/json'});
  send(id,{type:'result',report,blob,name,recovered});
 }catch(e){send(id,{type:'error',message:e?.message||'Local processing failed.'});}
 finally{m.password='';busy=false;}
};
self.postMessage({type:'ready'});
