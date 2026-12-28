import {test} from 'node:test';
import assert from 'node:assert/strict';
import {scanText,redactText,categoryReport,lineDiff,inspectLink,readEml,extractFields,parseTable,tableCsv,reviewedHtml} from '../public/assets/text-tools-core.mjs';
test('redaction finds automatic and custom literal categories with positions, removes overlaps and reports no source values',()=>{
 const text='Contact alice@private.test and token=FAKE_SECRET_123456\nMy name: Secret Person\nCard 4111 1111 1111 1111\n';
 const matches=scanText(text,['Secret Person','FAKE_SECRET_123456']);
 assert(matches.some(x=>x.category==='Email address'&&x.line===1));
 assert(matches.some(x=>x.category==='Possible credential'));
 assert(matches.some(x=>x.category==='Custom literal 1'&&x.line===2));
 assert(matches.some(x=>x.category==='Possible payment card'));
 const result=redactText(text,matches,matches.map((_,i)=>i));for(const s of ['alice@private.test','FAKE_SECRET','Secret Person','4111'])assert(!result.includes(s),s);
 const report=JSON.stringify(categoryReport(matches,matches.map((_,i)=>i)));assert(!report.includes('Secret Person')&&!report.includes('private.test')&&!report.includes('4111'));
 assert.throws(()=>redactText(text,matches,[99]));
});
test('code scanner never returns raw values, flags key blocks and credential shapes',()=>{
 const text='// synthetic\npassword = "PRIVATE_CANARY"\nconst token = "ghp_123456789012345678901234567890123456";\n-----BEGIN PRIVATE KEY-----\nABCDEF\n-----END PRIVATE KEY-----';
 const matches=scanText(text,[],true);assert(matches.some(x=>x.category==='Possible credential'&&x.line===2));assert(matches.some(x=>x.category==='Possible GitHub token'));assert(matches.some(x=>x.category==='Private key block'));assert(!JSON.stringify(matches).includes('PRIVATE_CANARY'));
});
test('line diff tracks true insertion/removal, not just positional differences, with bounds',()=>{
 const diff=lineDiff('alpha\nbeta\ngamma','alpha\nNEW\nbeta\n');
 assert.deepEqual(diff.map(x=>x.kind),['same','added','same','removed','added']);
 assert.throws(()=>lineDiff('a\n'.repeat(1200),'a\n'.repeat(1200)));
});
test('table parser handles TSV/CSV, quoted content and rejects nonrectangular input; exports with hardened formulas',()=>{
 const rows=parseTable('Name\tScore\nAlice\t=1+2','tab');assert.deepEqual(rows,[['Name','Score'],['Alice','=1+2']]);
 const csv=tableCsv(rows);assert(csv.text.includes('"\'=1+2"'));assert.equal(csv.formulas,1);
 assert.deepEqual(parseTable('A,B\n"x,y",2','comma'),[['A','B'],['x,y','2']]);
 assert.throws(()=>parseTable('A\tB\nX','tab'));
});
test('structured labels never infer unlabeled data',()=>{
 const f=extractFields('Invoice no: INV-123\nTotal: 42.00\nEmail: x@example.test\nNote unrelated: secret',['Invoice no','Total']);
 assert.deepEqual(f,[{label:'Invoice no',line:1,value:'INV-123'},{label:'Total',line:2,value:'42.00'}]);
 assert.throws(()=>extractFields('a: b',['a','A']));
});
test('URL parser flags unsafe schemes, credentials, IDN, controls, non-HTTPS and not verified',()=>{
 let r=inspectLink('https://bank.example@evil.example/login');assert(r.flags.includes('Embedded username or password'));assert.equal(r.hostname,'evil.example');
 r=inspectLink('https://раypal.example/');assert(r.flags.includes('Internationalized / punycode hostname'));assert(r.hostname.includes('xn--'));
 r=inspectLink('javascript:alert(1)');assert(r.flags.includes('Non-HTTP(S) scheme'));assert(!r.hostname);
 assert(inspectLink('http://127.0.0.1/').flags.includes('IP / local hostname'));
 assert.throws(()=>inspectLink('https://exa\nmple.test'));
});
test('email header inspector reports indicators only and does not parse or reveal attachment/body values',()=>{
 const eml='From: Private Person <person@secret.test>\r\nTo: hidden@secret.test\r\nSubject: PRIVATE_SUBJECT\r\nContent-Type: multipart/mixed; boundary="safe"\r\n\r\n--safe\r\nContent-Type: text/html\r\n\r\n<img src="https://secret.test/remote">\r\n--safe\r\nContent-Disposition: attachment; filename="private.pdf"\r\nContent-Type: application/pdf\r\n\r\nBASE64_PRIVATE\r\n--safe--\r\n';
 const r=readEml(eml);assert(r.categories.includes('Address headers'));assert(r.categories.includes('Attachment indicators'));assert(r.categories.includes('HTML content indicator'));assert(r.categories.includes('Remote URL indicator'));
 assert(!JSON.stringify(r).includes('secret.test')&&!JSON.stringify(r).includes('private.pdf')&&!JSON.stringify(r).includes('PRIVATE_SUBJECT'));
 assert.throws(()=>readEml('From: x\nBad header\n\nbody'));
});
test('reviewed HTML escapes all user text and contains no scripts or remote embeds',()=>{
 const html=reviewedHtml('Title <script>','<img src=x onerror=alert(1)>\n\nFirst & second');
 assert(html.includes('&lt;script&gt;'));assert(html.includes('&lt;img src=x onerror=alert(1)&gt;'));assert(!html.includes('<script>'));assert(!html.includes('<img '));assert(html.includes('default-src'));
});
test('text locker is authenticated, portable, and rejects wrong password without returning plaintext',async()=>{
 const {encryptText,decryptText}=await import('../public/assets/text-tools-locker.mjs');
 const text='Private synthetic text नमस्ते',password='synthetic long passphrase';
 const encoded=await encryptText(text,password);assert(encoded.startsWith('CSE1:'));assert(!encoded.includes('Private'));
 assert.equal(await decryptText(encoded,password),text);
 await assert.rejects(decryptText(encoded,'wrong password'),/Authentication failed/);
 await assert.rejects(decryptText(encoded+'!','synthetic long passphrase'));
});
