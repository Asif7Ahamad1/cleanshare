import {test} from 'node:test';import assert from 'node:assert/strict';
import {parsePreset} from '../public/assets/tool-presets.mjs';
const specs={target:{type:'number',min:10,max:20000,empty:false},format:{type:'select',options:['jpeg','png']},locked:{type:'boolean'}};
test('strict tool settings allow only expected controls and types',()=>{
 assert.deepEqual(parsePreset({version:1,tool:'image',values:{target:'50',format:'jpeg',locked:true}},'image',specs),{target:'50',format:'jpeg',locked:true});
 for(const raw of [{version:2,tool:'image',values:{}},{version:1,tool:'pdf',values:{}},{version:1,tool:'image',values:{target:'9'}},{version:1,tool:'image',values:{format:'https://evil.test'}},{version:1,tool:'image',values:{locked:'true'}},{version:1,tool:'image',values:{password:'private'}},{version:1,tool:'image',values:{target:'Infinity'}}])assert.throws(()=>parsePreset(raw,'image',specs));
});
