import {readExcelXmlParts} from './documents-core.mjs';
const WORKBOOK='xl/workbook.xml',RELS='xl/_rels/workbook.xml.rels',SHARED='xl/sharedStrings.xml';
function xml(text,root){
 if(typeof text!=='string'||/<!\s*(?:DOCTYPE|ENTITY)\b|<\?xml-stylesheet\b/i.test(text))throw Error('Unsafe or missing worksheet XML.');
 const doc=new DOMParser().parseFromString(text,'application/xml');
 if(doc.documentElement.localName!==root||doc.getElementsByTagName('parsererror').length)throw Error('Malformed or unsupported worksheet XML.');
 return doc.documentElement;
}
function children(el,n){return [...el.children].filter(v=>v.localName===n);}
function one(el,n,required=false){const arr=children(el,n);if(arr.length>1||required&&!arr.length)throw Error('Malformed worksheet element.');return arr[0]??null;}
const relNs='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
export async function listVisibleSheets(bytes){
 const parts=await readExcelXmlParts(bytes,[WORKBOOK,RELS]),workbook=xml(parts[WORKBOOK],'workbook'),rels=xml(parts[RELS],'Relationships');
 const map=new Map();for(const rel of children(rels,'Relationship')){
  const id=rel.getAttribute('Id'),type=rel.getAttribute('Type'),target=rel.getAttribute('Target');
  if(!id||map.has(id))throw Error('Invalid or duplicate workbook relationship.');map.set(id,null);
  if(rel.getAttribute('TargetMode')==='External'||!type?.endsWith('/worksheet'))continue;
  const m=/^(?:\/xl\/)?worksheets\/(sheet[1-9]\d{0,5}\.xml)$/.exec(target??'');if(!m)continue;
  map.set(id,'xl/worksheets/'+m[1]);
 }
 const found=[];
 for(const sheet of children(one(workbook,'sheets',true),'sheet')){
  if(sheet.getAttribute('state')&&sheet.getAttribute('state')!=='visible')continue;
  const name=sheet.getAttribute('name'),id=sheet.getAttributeNS(relNs,'id')??sheet.getAttribute('r:id'),path=map.get(id);
  if(!name||name.length>128||!path)throw Error('Unsupported visible worksheet relationship.');
  if(found.some(s=>s.name===name||s.path===path)||found.length>=32)throw Error('Too many or duplicate visible worksheets.');
  found.push({name,path});
 }
 if(!found.length)throw Error('No supported visible worksheets.');return found;
}
function stringValue(el){
 let text='';for(const child of el.children){if(child.localName==='t')text+=child.textContent;else if(child.localName==='r'){for(const t of children(child,'t'))text+=t.textContent;}}
 if(text.length>65536||text.includes('\0'))throw Error('Worksheet string exceeds limit.');return text;
}
function coords(ref){const m=/^([A-Z]{1,2})([1-9]\d{0,2})$/.exec(ref??'');if(!m)throw Error('Unsupported cell address or beyond preview limits.');let col=0;for(const c of m[1])col=col*26+c.charCodeAt(0)-64;const row=+m[2];if(row>200||col>64)throw Error('Worksheet exceeds 200 row / 64 column preview limit.');return [row-1,col-1];}
export async function worksheetRows(bytes,path,listed){
 if(!Array.isArray(listed)||!listed.some(s=>s.path===path))throw Error('Select a listed visible worksheet.');
 const parts=await readExcelXmlParts(bytes,[path,SHARED]),worksheet=xml(parts[path],'worksheet');
 let shared=[];
 if(parts[SHARED]!==null){const sst=xml(parts[SHARED],'sst');shared=children(sst,'si').map(stringValue);if(shared.length>50_000)throw Error('Too many shared strings.');}
 const map=new Map();let height=0,width=0,omitted=0;
 const sheetData=one(worksheet,'sheetData',true);
 for(const row of children(sheetData,'row')){
  const declared=row.getAttribute('r');if(!declared||!/^\d+$/.test(declared)||+declared<1||+declared>200)throw Error('Unsupported row address or beyond preview limit.');
  for(const c of children(row,'c')){
   const [y,x]=coords(c.getAttribute('r'));if(y+1!==+declared||map.has(y*64+x))throw Error('Duplicate or inconsistent cell address.');
   let value='';const type=c.getAttribute('t')??'n',v=one(c,'v')?.textContent??'';
   if(one(c,'f')){value='[FORMULA OMITTED]';omitted++;}
   else if(type==='s'){const index=Number(v);if(!/^\d+$/.test(v)||!Number.isSafeInteger(index)||index>=shared.length)throw Error('Invalid shared string index.');value=shared[index];}
   else if(type==='inlineStr')value=one(c,'is')?stringValue(one(c,'is',true)):'';
   else if(type==='b'){if(v!==''&&v!=='0'&&v!=='1')throw Error('Invalid Boolean worksheet value.');value=v===''?'':v==='1'?'TRUE':'FALSE';}
   else if(type==='e')value=v?'[ERROR]':'';
   else if(['n','str','d'].includes(type))value=v;
   else throw Error('Unsupported worksheet cell type.');
   if(value.length>65536||value.includes('\0'))throw Error('Invalid worksheet value.');
   map.set(y*64+x,value);height=Math.max(height,y+1);width=Math.max(width,x+1);
  }
 }
 if(!height||!width)throw Error('No supported worksheet values found.');
 const rows=Array.from({length:height},(_,y)=>Array.from({length:width},(_,x)=>map.get(y*64+x)??''));
 return {rows,omitted};
}
