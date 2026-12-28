import {encryptFile,decryptFile} from './security-tools-core.mjs';
const MAX=12000,NAME='cleanshare-text.txt',encoder=new TextEncoder(),decoder=new TextDecoder('utf-8',{fatal:true});
function b64(a){let s='';for(let i=0;i<a.length;i+=8192)s+=String.fromCharCode(...a.subarray(i,i+8192));return btoa(s);}
export async function encryptText(text,password){
 if(typeof text!=='string'||!text.length||text.includes('\0'))throw Error('Enter plain text.');
 const bytes=encoder.encode(text);if(bytes.length>MAX){bytes.fill(0);throw Error('Text locker limit is 12,000 UTF-8 bytes.');}
 try{return 'CSE1:'+b64(await encryptFile(new File([bytes],NAME,{type:'text/plain'}),password));}finally{bytes.fill(0);}
}
export async function decryptText(input,password){
 if(typeof input!=='string'||input.length>16400||!/^CSE1:(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(input))throw Error('Choose a valid CSE1 text envelope.');
 let raw;try{raw=Uint8Array.from(atob(input.slice(5)),c=>c.charCodeAt(0));}catch{throw Error('Invalid text envelope.');}
 if(raw.length>MAX+256||'CSE1:'+b64(raw)!==input)throw Error('Invalid or oversized text envelope.');
 let result;
 try{
  result=await decryptFile(new File([raw],'text.cse'),password);
  if(result.filename!==NAME||result.bytes.length>MAX)throw Error('Authenticated file is not a supported text locker envelope.');
  const text=decoder.decode(result.bytes);if(!text||text.includes('\0'))throw Error('Authenticated text is not supported UTF-8.');return text;
 }finally{raw.fill(0);result?.bytes.fill(0);}
}
