import {packType,buildZip} from './workflow-core.mjs';
import {MAX_PIXELS,MOBILE_PIXELS} from './preflight.mjs';
let busy=false;
self.onmessage=async({data:m})=>{
 if(!m||!Number.isSafeInteger(m.id)||!['inspect','zip'].includes(m.type)||busy)return;
 busy=true;
 try {
  if(!Array.isArray(m.files)||!m.files.length||m.files.length>20||m.files.some(f=>!(f instanceof Blob)||!f.size||f.size>20*1024*1024)||m.files.reduce((s,f)=>s+f.size,0)>100*1024*1024)throw Error('Select 1–20 supported files (100 MiB total).');
  const cap=m.mobile===true?MOBILE_PIXELS:MAX_PIXELS,items=[],entries=[];
  for(let i=0;i<m.files.length;i++){
   const f=m.files[i],bytes=new Uint8Array(await f.arrayBuffer()),type=packType(bytes,cap);
   items.push({...type,bytes:f.size});
   if(m.type==='zip'){
    const name=m.names?.[i];if(typeof name!=='string'||!name.endsWith('.'+type.ext))throw Error('Output extension does not match actual file type.');
    entries.push({name,bytes});
   }
  }
  if(m.type==='inspect')self.postMessage({type:'inspected',id:m.id,items});
  else{
   const zip=buildZip(entries);self.postMessage({type:'zip',id:m.id,blob:new Blob([zip],{type:'application/zip'}),count:entries.length,bytes:zip.length});
  }
 }catch(e){self.postMessage({type:'error',id:m.id,message:e?.message||'Local processing failed.'});}
 finally{busy=false;}
};
self.postMessage({type:'ready'});
