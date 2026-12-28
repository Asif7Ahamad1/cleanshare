import {test} from 'node:test';import assert from 'node:assert/strict';
import {makeMaskTemplate,applyMaskTemplate} from '../public/assets/mask-template.mjs';
import {classifyWords} from '../public/assets/risks.mjs';
test('mask templates contain geometry only and scale outward for same layout',()=>{
 const t=makeMaskTemplate(400,300,[{x:10,y:20,w:50,h:40}]);
 assert.deepEqual(t,{version:1,width:400,height:300,masks:[{x:10,y:20,w:50,h:40}]});
 assert.deepEqual(applyMaskTemplate(t,800,600),[{x:20,y:40,w:100,h:80}]);
 assert.throws(()=>applyMaskTemplate(t,400,400),/layout/);
 assert.throws(()=>applyMaskTemplate({...t,masks:[{x:-1,y:0,w:10,h:10}]},400,300));
 assert.throws(()=>applyMaskTemplate({...t,masks:Array(201).fill(t.masks[0])},400,300));
 assert.throws(()=>applyMaskTemplate({...t,masks:[{x:390,y:0,w:20,h:20}]},400,300));
});
test('developer screenshot IP and labeled token hints redact geometries, not raw values',()=>{
 const word=(text,x,y)=>({text,bbox:{x0:x,y0:y,x1:x+150,y1:y+12}});
 const result=classifyWords([word('192.0.2.10',10,20),word('ghp_testtesttesttesttesttesttesttesttesttest',10,70)],300,100);
 assert(result.some(x=>x.category==='Possible IP address'));
 assert(result.some(x=>x.category==='Possible credential'));
 assert(!JSON.stringify(result).includes('192.0.2.10'));assert(!JSON.stringify(result).includes('ghp_'));
});
