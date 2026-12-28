import {test} from 'node:test';
import assert from 'node:assert/strict';
import {deflateRawSync} from 'node:zlib';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {parseCsv,cleanCsv,inspectOffice,qrMatrix,qrCanvasPixels,qrPayloadType} from '../public/assets/documents-core.mjs';
import {crc32} from '../public/assets/crc.mjs';
const enc=new TextEncoder();
test('CSV preserves quoted fields and CRLF, removes selected columns and neutralizes formula-like cells',()=>{
  const rows=parseCsv('\ufeffname,secret,notes\r\n"Ada, Jr",hidden,"first\nsecond"\r\n=cmd,secret, "plain"'.replace(', "plain"',',plain'));
  assert.deepEqual(rows,[['name','secret','notes'],['Ada, Jr','hidden','first\nsecond'],['=cmd','secret','plain']]);
  const out=cleanCsv(rows,[0,2]);assert.equal(out.formulas,1);assert.deepEqual(parseCsv(out.text),[['name','notes'],['Ada, Jr','first\nsecond'],["'=cmd",'plain']]);assert(!out.text.includes('hidden'));
});
test('CSV detects hidden-leading and fullwidth formula prefixes; preserves empty text and rejects malformed CSV',()=>{
  const out=cleanCsv([['\t=2+2','  +42','\uFEFF@SUM','＝2','safe',''],['ok','ok','ok','ok','ok','']], [0,1,2,3,4,5]);
  assert.equal(out.formulas,4);assert.throws(()=>parseCsv('x,y\na'));assert.throws(()=>parseCsv('x,"broken'));assert.throws(()=>parseCsv('x,xx"yy'));
});
function zip(entries){
  const locals=[],centrals=[];let pos=0;
  for(const [name,value,options={}] of entries){
    const n=enc.encode(name),data=enc.encode(value),method=options.method??0,body=method===8?new Uint8Array(deflateRawSync(data)):data,crc=crc32(data);
    const l=new Uint8Array(30+n.length+body.length),v=new DataView(l.buffer);v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint16(6,options.flag??0,true);v.setUint16(8,method,true);v.setUint32(14,crc,true);v.setUint32(18,body.length,true);v.setUint32(22,data.length,true);v.setUint16(26,n.length,true);l.set(n,30);l.set(body,30+n.length);
    const c=new Uint8Array(46+n.length),w=new DataView(c.buffer);w.setUint32(0,0x02014b50,true);w.setUint16(4,20,true);w.setUint16(6,20,true);w.setUint16(8,options.flag??0,true);w.setUint16(10,method,true);w.setUint32(16,crc,true);w.setUint32(20,body.length,true);w.setUint32(24,data.length,true);w.setUint16(28,n.length,true);w.setUint32(42,pos,true);c.set(n,46);locals.push(l);centrals.push(c);pos+=l.length;
  }
  const centralSize=centrals.reduce((n,c)=>n+c.length,0),e=new Uint8Array(22),v=new DataView(e.buffer);v.setUint32(0,0x06054b50,true);v.setUint16(8,entries.length,true);v.setUint16(10,entries.length,true);v.setUint32(12,centralSize,true);v.setUint32(16,pos,true);
  const out=new Uint8Array(pos+centralSize+22);let at=0;for(const b of [...locals,...centrals,e]){out.set(b,at);at+=b.length;}return out;
}
test('Office inspection identifies categories only, including compressed XML, track changes and hidden sheets',async()=>{
  const common=[['[Content_Types].xml','<Types/>'],['docProps/core.xml','<cp:coreProperties><dc:creator>Secret Author</dc:creator></cp:coreProperties>',{method:8}]];
  let result=await inspectOffice(zip([...common,['word/document.xml','<w:document><w:ins><w:t>secret</w:t></w:ins></w:document>'],['word/comments.xml','<w:comments/>'],['word/_rels/document.xml.rels','<Relationships><Relationship TargetMode="External" Target="https://secret.invalid"/></Relationships>']]));
  assert.equal(result.kind,'Word');for(const x of ['Author / document metadata','Comments / notes','Tracked changes','External relationships'])assert(result.categories.includes(x),x);assert(!JSON.stringify(result).includes('Secret Author'));assert(!JSON.stringify(result).includes('secret.invalid'));
  result=await inspectOffice(zip([...common,['xl/workbook.xml','<workbook><sheet state="veryHidden"/></workbook>'],['xl/worksheets/sheet1.xml','<worksheet><c><f>SUM(A1)</f></c></worksheet>'],['xl/vbaProject.bin','not executed']]));
  assert.equal(result.kind,'Excel');for(const x of ['Hidden sheets / rows / columns','Formulas','Macro / VBA content'])assert(result.categories.includes(x),x);
});
test('Office archives reject unsafe entry names, duplicate entries, encryption, DTD and tampered bytes',async()=>{
  const base=[['[Content_Types].xml','<Types/>'],['word/document.xml','<document/>']];
  for(const extra of [['../bad','x'],['WORD/DOCUMENT.XML','x'],['private.xml','secret',{flag:1}],['word/comments.xml','<!DOCTYPE x [<!ENTITY y SYSTEM "file:///secret">]><doc/>']]) await assert.rejects(inspectOffice(zip([...base,extra])));
  const modified=zip(base);modified[40]^=1;await assert.rejects(inspectOffice(modified));
});
const sandbox={};sandbox.self=sandbox;vm.runInNewContext(readFileSync(new URL('../public/assets/ocr/jsQR.js',import.meta.url),'utf8'),sandbox);
test('Generated QR symbols decode to exact original printable ASCII text across versions',()=>{
  for(const input of ['https://example.org','a','0123456789'.repeat(4),'x'.repeat(70),'z'.repeat(106)]){
    const q=qrMatrix(input);const {data,width}=qrCanvasPixels(q,7);assert.equal(sandbox.jsQR(data,width,width)?.data,input);
  }
  for(const input of ['','x'.repeat(107),'नमस्ते','abc\n']) assert.throws(()=>qrMatrix(input));
});
test('QR classification is inert, flags unsafe schemes and never opens payload',()=>{
  assert.equal(qrPayloadType('https://example.org'),'HTTPS URL');assert.equal(qrPayloadType('javascript:alert(1)'),'Other scheme / potentially unsafe');assert.equal(qrPayloadType('UPI://pay?pa=x@y'),'Other scheme / potentially unsafe');assert.equal(qrPayloadType('some text'),'Plain text');
});
