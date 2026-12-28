import {test} from 'node:test';import assert from 'node:assert/strict';
import {TOOLS,filterTools} from '../public/assets/dashboard-core.mjs';
test('unique routes and search returns relevant tools without duplicate entries',()=>{
 assert.equal(new Set(TOOLS.map(x=>x.href)).size,TOOLS.length);
 assert(filterTools('password','all').some(t=>t.href==='/security-tools.html'));
 assert(filterTools('compress','pdf').every(t=>t.category==='pdf'));
 assert.equal(filterTools('impossible-token-404','all').length,0);
 assert.deepEqual(filterTools('   ','all'),TOOLS);
});
