import {createEncryptedZip} from './secure-archive-core.mjs';
let busy=false;
self.onmessage=async({data:m})=>{
 if(!m||m.type!=='protect'||!Number.isSafeInteger(m.id)||busy)return;busy=true;
 try{
  const blob=await createEncryptedZip(m.files,m.password,m.repeat);
  if(!(blob instanceof Blob)||!blob.size)throw Error('No verified archive was produced.');
  self.postMessage({type:'done',id:m.id,blob});
 }catch(e){self.postMessage({type:'error',id:m.id,message:e?.message||'Archive creation failed.'});}
 finally{m.password='';m.repeat='';busy=false;}
};
self.postMessage({type:'ready'});
