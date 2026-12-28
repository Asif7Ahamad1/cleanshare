import {crc32} from './crc.mjs';

const CSV_MAX=5*1024*1024,MAX_ROWS=10001,MAX_COLS=128,MAX_CELL=65536,MAX_CELLS=200000;
const encoder=new TextEncoder(),decoder=new TextDecoder('utf-8',{fatal:true});
export function parseCsv(text){
 if(typeof text!=='string'||text.length>CSV_MAX||encoder.encode(text).length>CSV_MAX)throw Error('CSV exceeds 5 MiB.');
 if(text.startsWith('\uFEFF'))text=text.slice(1);
 if(!text||text.includes('\0'))throw Error('Empty or unsupported CSV.');
 let rows=[],row=[],field='',state=0,total=0,expected=null,lastEnd=false;
 const fieldEnd=()=>{if(field.length>MAX_CELL||row.length>=MAX_COLS||++total>MAX_CELLS)throw Error('CSV field or table exceeds limits.');row.push(field);field='';state=0;};
 const rowEnd=()=>{fieldEnd();if(expected===null)expected=row.length;if(row.length!==expected)throw Error('CSV rows have different numbers of columns.');if(rows.length>=MAX_ROWS)throw Error('CSV exceeds 10,000 data rows.');rows.push(row);row=[];lastEnd=true;};
 for(let i=0;i<text.length;i++){
  const c=text[i];lastEnd=false;
  if(state===1){if(c==='"'){if(text[i+1]==='"'){field+='"';i++;}else state=2;}else field+=c;}
  else if(c===','){fieldEnd();}
  else if(c==='\r'||c==='\n'){if(c==='\r'&&text[i+1]==='\n')i++;rowEnd();}
  else if(state===2)throw Error('Unexpected character following a quoted field.');
  else if(c==='"'){if(field)throw Error('Unexpected quote in CSV field.');state=1;}
  else field+=c;
  if(field.length>MAX_CELL)throw Error('CSV field exceeds length limit.');
 }
 if(state===1)throw Error('Unterminated quoted CSV field.');
 if(!lastEnd)rowEnd();
 return rows;
}
function formulaLike(value){const normal=value.normalize('NFKC');return /^[\p{White_Space}\p{Cf}]*[\t\r\n]/u.test(normal)||/^[\p{White_Space}\p{Cc}\p{Cf}]*[=+\-@]/u.test(normal);}
function quote(s){return '"'+s.replaceAll('"','""')+'"';}
export function cleanCsv(rows,columns){
 if(!Array.isArray(rows)||!rows.length||rows.length>MAX_ROWS||!Array.isArray(rows[0])||rows[0].length>MAX_COLS||rows[0].length<1||!Array.isArray(columns)||!columns.length)throw Error('Select at least one column.');
 const n=rows[0].length;if(rows.length*n>MAX_CELLS||columns.some(c=>!Number.isSafeInteger(c)||c<0||c>=n)||new Set(columns).size!==columns.length)throw Error('Invalid column selection.');
 let formulas=0,total=0;
 const lines=rows.map(row=>{
  if(!Array.isArray(row)||row.length!==n||row.some(v=>typeof v!=='string'||v.length>MAX_CELL||v.includes('\0')))throw Error('Invalid CSV rows.');
  const line=columns.map(c=>{const raw=row[c];if(formulaLike(raw)){formulas++;return quote("'"+raw);}return quote(raw);}).join(',');
  total+=encoder.encode(line).length+2;if(total>12*1024*1024)throw Error('Output exceeds byte budget.');return line;
 });
 return {text:lines.join('\r\n')+'\r\n',formulas,columns:columns.length,rows:rows.length-1};
}

const ZIP_MAX=20*1024*1024,MAX_ENTRIES=1000,MAX_ENTRY=16*1024*1024,MAX_EXPANDED=96*1024*1024,MAX_XML=5*1024*1024;
function zipRecords(a){
 if(!(a instanceof Uint8Array)||a.length<22||a.length>ZIP_MAX)throw Error('Choose an OOXML file up to 20 MiB.');
 const v=new DataView(a.buffer,a.byteOffset,a.byteLength),u16=p=>v.getUint16(p,true),u32=p=>v.getUint32(p,true);
 const ok=(p,n)=>Number.isSafeInteger(p)&&Number.isSafeInteger(n)&&p>=0&&n>=0&&p+n<=a.length;
 let e=-1;for(let i=a.length-22;i>=Math.max(0,a.length-65557);i--){if(u32(i)===0x06054b50&&i+22+u16(i+20)===a.length){e=i;break;}}
 if(e<0||u16(e+4)||u16(e+6)||u16(e+8)!==u16(e+10))throw Error('Unsupported or incomplete ZIP archive.');
 const count=u16(e+10),size=u32(e+12),start=u32(e+16);
 if(count<1||count>MAX_ENTRIES||!ok(start,size)||start+size!==e)throw Error('ZIP directory is invalid or exceeds limits.');
 const seen=new Set(),records=[];let p=start,expanded=0;
 for(let i=0;i<count;i++){
  if(p+46>e||u32(p)!==0x02014b50)throw Error('Invalid ZIP directory entry.');
  const flags=u16(p+8),method=u16(p+10),crc=u32(p+16),comp=u32(p+20),length=u32(p+24),nameLen=u16(p+28),extra=u16(p+30),comment=u16(p+32),disk=u16(p+34),local=u32(p+42),attrs=u32(p+38);
  const next=p+46+nameLen+extra+comment;
  if(!nameLen||nameLen>1024||next>e||disk||flags&~0x080e||![0,8].includes(method)||method===0&&(comp!==length||flags&6)||length>MAX_ENTRY||comp>ZIP_MAX||(comp===0&&length>0)||length>1024*1024+comp*200||((attrs>>>16)&0xf000)===0xa000)throw Error('ZIP contains unsupported, encrypted or oversized entries.');
  expanded+=length;if(expanded>MAX_EXPANDED)throw Error('ZIP expanded size exceeds 96 MiB.');
  let name;try{name=decoder.decode(a.subarray(p+46,p+46+nameLen));}catch{throw Error('Invalid ZIP entry encoding.');}
  if(!/^[\x20-\x7e]+$/.test(name)||/[\\:\x00-\x1f]/.test(name)||name.startsWith('/')||name.split('/').some((s,j,parts)=>s==='.'||s==='..'||(!s&&j<parts.length-1)))throw Error('Unsafe ZIP entry path.');
  const key=name.toLowerCase();if(seen.has(key))throw Error('Duplicate ZIP entry.');seen.add(key);
  if(name.endsWith('/')&&length!==0)throw Error('Invalid ZIP directory.');
  if(local+30>start||u32(local)!==0x04034b50||u16(local+6)!==flags||u16(local+8)!==method||u16(local+26)!==nameLen)throw Error('Local ZIP header mismatch.');
  const localName=a.subarray(local+30,local+30+nameLen),centralName=a.subarray(p+46,p+46+nameLen);if(localName.length!==centralName.length||localName.some((b,j)=>b!==centralName[j]))throw Error('ZIP filename mismatch.');
  const dataStart=local+30+nameLen+u16(local+28),dataEnd=dataStart+comp;
  if(dataEnd>start||dataStart>start)throw Error('ZIP entry exceeds archive.');
  let end=dataEnd;
  if(flags&8){
   if([u32(local+14),u32(local+18),u32(local+22)].some((n,i)=>n!==0&&n!==[crc,comp,length][i]))throw Error('ZIP streaming header mismatch.');
   if(end+12>start)throw Error('Missing ZIP descriptor.');
   if(u32(end)===0x08074b50)end+=4;
   if(end+12>start||u32(end)!==crc||u32(end+4)!==comp||u32(end+8)!==length)throw Error('ZIP descriptor mismatch.');
   end+=12;
  }else if(u32(local+14)!==crc||u32(local+18)!==comp||u32(local+22)!==length)throw Error('ZIP CRC or size mismatch.');
  records.push({name,key,method,crc,length,dataStart,dataEnd,local,end});p=next;
 }
 if(p!==e)throw Error('Unexpected ZIP directory content.');
 const ranges=records.slice().sort((a,b)=>a.local-b.local);let end=0;for(const r of ranges){if(r.local!==end)throw Error('Overlapping or unknown ZIP regions.');end=r.end;}if(end!==start)throw Error('Unaccounted ZIP archive bytes.');
 return records;
}
async function entryBytes(a,record){
 const {method,length,dataStart,dataEnd,crc}=record,input=a.subarray(dataStart,dataEnd);
 let output;
 if(method===0)output=input;
 else {
  if(typeof DecompressionStream!=='function')throw Error('This browser does not support local ZIP decompression.');
  output=new Uint8Array(length);let offset=0;
  const reader=new Blob([input]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  try{for(;;){const part=await reader.read();if(part.done)break;if(offset+part.value.length>length)throw Error('ZIP decompression exceeds declared size.');output.set(part.value,offset);offset+=part.value.length;}if(offset!==length)throw Error('ZIP decompression size mismatch.');}
  finally{try{await reader.cancel();}catch{}reader.releaseLock();}
 }
 if(output.length!==length||crc32(output)!==crc)throw Error('ZIP entry CRC mismatch.');return output;
}
function xmlIndicators(text,cat){
 if(/<!\s*(?:DOCTYPE|ENTITY)\b/i.test(text)||text.includes('\0'))throw Error('Unsafe or unsupported Office XML declaration.');
 // This is not an XML execution/parsing engine. Search bounded raw text only.
 const s=text.replace(/<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>/g,'');
 const tag=name=>new RegExp('<(?:[\\w.-]+:)?(?:'+name+')(?=[\\s/>])','i').test(s);
 if(tag('creator|lastModifiedBy|author|company|manager|created|modified'))cat.add('Author / document metadata');
 if(tag('comment|commentRangeStart|commentReference|threadedComment|note'))cat.add('Comments / notes');
 if(tag('ins|del|moveFrom|moveTo|pPrChange|rPrChange|tblPrChange|trPrChange|tcPrChange|sectPrChange'))cat.add('Tracked changes');
 if(tag('trackRevisions'))cat.add('Revision tracking enabled');
 if(/\bstate\s*=\s*["'](?:hidden|veryHidden)["']/i.test(s)||/\bhidden\s*=\s*["'](?:1|true)["']/i.test(s))cat.add('Hidden sheets / rows / columns');
 if(tag('f'))cat.add('Formulas');
 if(/\bTargetMode\s*=\s*["']External["']/i.test(s))cat.add('External relationships');
 if(tag('hyperlink|hyperlinks'))cat.add('Hyperlinks');
 if(/\b(?:macroEnabled|vbaProject)\b/i.test(s))cat.add('Macro / VBA content');
}
export async function inspectOffice(a){
 const records=zipRecords(a),keys=new Set(records.map(r=>r.key));
 const word=keys.has('word/document.xml'),excel=keys.has('xl/workbook.xml');
 if(!keys.has('[content_types].xml')||word===excel)throw Error('Not a supported Word or Excel OOXML archive.');
 let xmlCount=0;const cat=new Set();
 for(const r of records){
  const k=r.key;
  if(/(?:^|\/)(?:vbaproject\.bin|vbadata\.xml)(?:$|\/)/.test(k)||k.includes('/macrosheets/'))cat.add('Macro / VBA content');
  if(/(?:^|\/)(?:comments|threadedcomments|persons)(?:[^/]*\.xml|\/)/.test(k))cat.add('Comments / notes');
  if(k.startsWith('customxml/')||k==='docprops/custom.xml')cat.add('Custom document data');
  if(k.startsWith('docprops/thumbnail'))cat.add('Embedded thumbnail');
  if(k.includes('/embeddings/')||k.includes('/activex/'))cat.add('Embedded objects / ActiveX');
  if(k.includes('/externallinks/')||k.includes('/connections.xml'))cat.add('External relationships');
  if(k.startsWith('_xmlsignatures/'))cat.add('Digital signature parts (not verified)');
  // Bounded XML extraction confirms CRC and never opens embedded documents or active content.
  if(k.endsWith('.xml')||k.endsWith('.rels')){
   if(r.length>MAX_XML)throw Error('Office XML part exceeds 5 MiB inspection limit.');
   const raw=await entryBytes(a,r);let s;try{s=decoder.decode(raw);}catch{throw Error('Office XML is not supported UTF-8.');}
   xmlIndicators(s,cat);xmlCount++;
  }
 }
 return {kind:word?'Word':'Excel',categories:[...cat].sort(),entryCount:records.length,xmlCount,bytes:a.length,limitations:'Possible structural indicators only; no macro execution, complete sanitization, signature verification, or antivirus verdict.'};
}

// QR byte mode, versions 1–5, level L, fixed mask 0. Each version uses one
// RS block; all input is printable ISO-646 ASCII, so no ECI is needed.
const QR_CAP=[null,[19,7],[34,10],[55,15],[80,20],[108,26]];
const gfMul=(a,b)=>{let r=0;while(b){if(b&1)r^=a;b>>=1;a=(a<<1)^((a&128)?0x11d:0);}return r;};
function qrEcc(data,count){
 let generator=[1],root=1;
 for(let i=0;i<count;i++){const next=new Array(generator.length+1).fill(0);for(let j=0;j<generator.length;j++){next[j]^=generator[j];next[j+1]^=gfMul(generator[j],root);}generator=next;root=gfMul(root,2);}
 const remainder=[...data,...new Array(count).fill(0)];for(let i=0;i<data.length;i++){const factor=remainder[i];if(factor)for(let j=0;j<generator.length;j++)remainder[i+j]^=gfMul(generator[j],factor);}
 return remainder.slice(-count);
}
export function qrMatrix(text){
 if(typeof text!=='string'||!/^[\x20-\x7e]{1,106}$/.test(text))throw Error('Use 1–106 printable ASCII characters; non-ASCII text and longer links are not supported.');
 let version=1;while(text.length>QR_CAP[version][0]-2)version++;
 const [capacity,ec]=QR_CAP[version],bits=[];
 const add=(v,n)=>{for(let i=n-1;i>=0;i--)bits.push((v>>>i)&1);};
 add(4,4);add(text.length,8);for(const c of text)add(c.charCodeAt(0),8);
 add(0,Math.min(4,capacity*8-bits.length));while(bits.length%8)bits.push(0);
 const data=[];for(let i=0;i<bits.length;i+=8)data.push(bits.slice(i,i+8).reduce((n,b)=>(n<<1)|b,0));
 for(let i=0;data.length<capacity;i++)data.push(i%2?0x11:0xec);
 const codewords=[...data,...qrEcc(data,ec)],all=[];for(const b of codewords)for(let i=7;i>=0;i--)all.push((b>>>i)&1);
 const n=17+version*4,matrix=Array.from({length:n},()=>Array(n).fill(false)),reserved=Array.from({length:n},()=>Array(n).fill(false));
 const set=(x,y,bit)=>{if(x>=0&&y>=0&&x<n&&y<n){matrix[y][x]=!!bit;reserved[y][x]=true;}};
 for(let i=0;i<n;i++){set(6,i,(i%2)===0);set(i,6,(i%2)===0);}
 function finder(cx,cy){for(let y=-4;y<=4;y++)for(let x=-4;x<=4;x++){const d=Math.max(Math.abs(x),Math.abs(y));set(cx+x,cy+y,d!==2&&d!==4);}}
 finder(3,3);finder(n-4,3);finder(3,n-4);
 if(version>1)for(let y=-2;y<=2;y++)for(let x=-2;x<=2;x++)set(n-7+x,n-7+y,Math.max(Math.abs(x),Math.abs(y))!==1);
 const fmtData=8;let rem=fmtData;for(let i=0;i<10;i++)rem=(rem<<1)^((rem>>>9)*0x537);const fmt=((fmtData<<10)|rem)^0x5412;
 const bit=i=>(fmt>>>i)&1;
 for(let i=0;i<=5;i++)set(8,i,bit(i));set(8,7,bit(6));set(8,8,bit(7));set(7,8,bit(8));for(let i=9;i<15;i++)set(14-i,8,bit(i));
 for(let i=0;i<8;i++)set(n-1-i,8,bit(i));for(let i=8;i<15;i++)set(8,n-15+i,bit(i));set(8,n-8,true);
 let cursor=0;for(let right=n-1;right>=1;right-=2){if(right===6)right=5;for(let v=0;v<n;v++){const up=((right+1)&2)===0,y=up?n-1-v:v;for(let j=0;j<2;j++){const x=right-j;if(!reserved[y][x])matrix[y][x]=!!((all[cursor++]??0)^(((x+y)&1)===0?1:0));}}}
 if(cursor<all.length)throw Error('QR encoding geometry error.');return matrix;
}
export function qrCanvasPixels(matrix,scale=8){const n=matrix.length;if(![21,25,29,33,37].includes(n)||!Number.isSafeInteger(scale)||scale<2||scale>16)throw Error('Invalid QR geometry.');const width=(n+8)*scale,data=new Uint8ClampedArray(width*width*4).fill(255);for(let y=0;y<width;y++)for(let x=0;x<width;x++){const a=Math.floor(x/scale)-4,b=Math.floor(y/scale)-4;if(a>=0&&b>=0&&a<n&&b<n&&matrix[b][a]){const i=(y*width+x)*4;data[i]=data[i+1]=data[i+2]=0;}}return {data,width};}
export function qrPayloadType(payload){if(typeof payload!=='string')throw Error('Invalid QR payload.');if(/^https:\/\//i.test(payload))return 'HTTPS URL';if(/^http:\/\//i.test(payload))return 'HTTP URL (unencrypted)';if(/^\s*[a-z][a-z\d+.-]*:/i.test(payload))return 'Other scheme / potentially unsafe';return 'Plain text';}

// Shared strict OOXML reader for the local worksheet-values exporter. Only
// explicit, bounded workbook parts may be selected; never follows archive paths.
export async function readExcelXmlParts(a,names){
 if(!Array.isArray(names)||names.length<1||names.length>3||new Set(names).size!==names.length||names.some(n=>typeof n!=='string'||!(/^(?:xl\/workbook\.xml|xl\/_rels\/workbook\.xml\.rels|xl\/sharedStrings\.xml|xl\/worksheets\/sheet[1-9]\d{0,5}\.xml)$/).test(n)))throw Error('Invalid worksheet part request.');
 const records=zipRecords(a),keys=new Set(records.map(r=>r.key));
 if(!keys.has('[content_types].xml')||!keys.has('xl/workbook.xml')||keys.has('word/document.xml'))throw Error('Not a supported Excel OOXML workbook.');
 const result=Object.create(null);let size=0;
 for(const name of names){
  const record=records.find(r=>r.name===name);
  if(!record){if(name==='xl/sharedStrings.xml'){result[name]=null;continue;}throw Error('Required Excel XML part is missing.');}
  if(record.length>MAX_XML||(size+=record.length)>10*1024*1024)throw Error('Excel XML parts exceed the bounded inspection limit.');
  const raw=await entryBytes(a,record);let xml;try{xml=decoder.decode(raw);}catch{throw Error('Excel XML must be UTF-8.');}
  if(/<!\s*(?:DOCTYPE|ENTITY)\b|<\?xml-stylesheet\b/i.test(xml)||xml.includes('\0'))throw Error('Unsafe or unsupported Excel XML declaration.');
  result[name]=xml;
 }
 return result;
}
