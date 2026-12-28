export const REVIEW_TEXT_MAX=20_000,EXTRAS_MAX_PAGES=12;
const ascii=/^[\x20-\x7e]*$/;
export async function rasterFingerprint(data,w,h){
 if(!Number.isSafeInteger(w)||!Number.isSafeInteger(h)||w<1||h<1||w*h>4_000_000||!(data instanceof Uint8Array||data instanceof Uint8ClampedArray)||data.length!==w*h*4)throw Error('Invalid raster dimensions.');
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),b=>b.toString(16).padStart(2,'0')).join('');
 return `${w}x${h}:${hash}`;
}
export function duplicateMatches(hashes){
 if(!Array.isArray(hashes)||hashes.length>EXTRAS_MAX_PAGES||hashes.some(h=>typeof h!=='string'))throw Error('Invalid page fingerprints.');
 return hashes.map((h,i)=>h?hashes.flatMap((v,j)=>v===h&&i!==j?[j]:[]):[]);
}
export function normalizeReviewedText(text){
 if(typeof text!=='string'||text.length>REVIEW_TEXT_MAX)throw Error('Reviewed text exceeds 20,000 characters per page.');
 const lines=text.replace(/\r\n?/g,'\n').split('\n');
 if(lines.length>200)throw Error('Reviewed text exceeds 200 lines per page.');
 const out=lines.map(v=>v.replace(/\t/g,' ').replace(/ +/g,' ').trim());
 if(out.some(v=>!ascii.test(v)))throw Error('Searchable copy supports printable English/ASCII text only. Edit unsupported characters or remove the text.');
 return out.filter(v=>v.length).join('\n');
}
export function matchingText(text){return text.replace(/\s+/gu,' ').trim();}
export function reviewedBookmarks(titles,count){
 if(!Number.isSafeInteger(count)||count<1||count>EXTRAS_MAX_PAGES||!Array.isArray(titles)||titles.length!==count)throw Error('Bookmark count does not match the pages.');
 return titles.flatMap((v,i)=>{
  if(typeof v!=='string'||v.length>100||!ascii.test(v))throw Error('Each bookmark title must be printable ASCII, at most 100 characters.');
  const title=v.trim();return title?[{title,page:i}]:[];
 });
}
export function parseFormLabels(text){
 if(typeof text!=='string'||text.length>2000)throw Error('Enter bounded form labels.');
 const lines=text.replace(/\r\n?/g,'\n').split('\n').map(v=>v.trim()).filter(Boolean);
 if(lines.length<1||lines.length>12)throw Error('Author 1–12 form field labels, one per line.');
 return lines.map(line=>{
  const check=line.startsWith('[ ]');const label=(check?line.slice(3):line).trim();
  if(!label||label.length>100||!ascii.test(label))throw Error('Each field label must be printable ASCII, 1–100 characters.');
  return {label,type:check?'check':'text'};
 });
}
export function validateTitle(title){
 if(typeof title!=='string'||!title.trim()||title.length>80||!ascii.test(title))throw Error('Enter an ASCII form title of 1–80 characters.');
 return title.trim();
}
export function sourceLines(items){
 if(!Array.isArray(items)||items.length>20_000)throw Error('Too many source text items.');
 let text='';for(const i of items){
  if(typeof i?.str!=='string')continue;
  text+=i.str+(i.hasEOL?'\n':' ');if(text.length>REVIEW_TEXT_MAX)throw Error('Source text exceeds 20,000 characters on one page.');
 }
 return text.trim();
}
// PDF.js 6 returns several parser dictionaries as structured-cloned Map
// instances. Treating them as Object.entries would silently miss active fields.
export function collectionEntries(value){
 if(value===null||value===undefined)return [];
 if(value instanceof Map)return [...value.entries()];
 if(typeof value==='object'&&!Array.isArray(value)&&(Object.getPrototypeOf(value)===Object.prototype||Object.getPrototypeOf(value)===null))return Object.entries(value);
 throw Error('Unexpected PDF parser dictionary.');
}
