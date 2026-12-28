import {crc32,read32,ascii,isPng,PNG_SIG} from './crc.mjs';
export const MAX_OUTPUT=64*1024*1024;
function walk(a,w,h,strip=false){if(!(a instanceof Uint8Array)||a.length>MAX_OUTPUT||!isPng(a))throw Error('Output is not a supported PNG.');let pos=8,num=0,bytes=0,closed=false,ended=false;const keep=[];
 while(pos<a.length){if(++num>10000||pos+12>a.length)throw Error('Invalid output chunk.');const len=read32(a,pos),name=ascii(a,pos+4,4),d=pos+8,e=d+len;if(!/^[A-Za-z]{4}$/.test(name)||e+4>a.length||crc32(a,pos+4,e)!==read32(a,e))throw Error('Damaged output chunk.');if(num===1){if(name!=='IHDR'||len!==13||read32(a,d)!==w||read32(a,d+4)!==h||a[d+8]!==8||![2,6].includes(a[d+9])||a[d+10]||a[d+11]||a[d+12])throw Error('Unexpected output dimensions or encoding.');keep.push(a.subarray(pos,e+4));}
 else if(name==='IDAT'){if(closed)throw Error('Noncontiguous output chunks.');bytes+=len;keep.push(a.subarray(pos,e+4));}
 else if(name==='IEND'){if(len||!bytes||e+4!==a.length)throw Error('Invalid end or trailing data.');keep.push(a.subarray(pos,e+4));ended=true;break;}
 else{if(bytes)closed=true;if(!strip||name[0]===name[0].toUpperCase()||['acTL','fcTL','fdAT','tRNS'].includes(name))throw Error('Unexpected output chunk.');}pos=e+4;}
 if(!ended)throw Error('Incomplete output.');return keep;}
export function verifyCleanPng(a,w,h){walk(a,w,h);return {width:w,height:h,verified:true};}
export function canonicalizePng(a,w,h){const pieces=walk(a,w,h,true);const total=8+pieces.reduce((s,p)=>s+p.length,0);let out=new Uint8Array(total);out.set(PNG_SIG);let at=8;for(const p of pieces){out.set(p,at);at+=p.length;}verifyCleanPng(out,w,h);return out;}
