import {test} from 'node:test';import assert from 'node:assert/strict';
import {comparisonPlan} from '../public/assets/compare-core.mjs';
const p=(pointWidth,pointHeight,width=300,height=400)=>({pointWidth,pointHeight,width,height});
test('pair by page index, flag physical dimensions and page-count changes',()=>{
 const r=comparisonPlan([p(150,200),p(150,200)],[p(150,200),p(151,200),p(150,200)]);
 assert.deepEqual(r.map(x=>x.status),['comparable','size mismatch','only revised']);assert.deepEqual(r.map(x=>x.page),[1,2,3]);
 assert.equal(comparisonPlan([p(150,200)],[p(150,200,301,400)])[0].status,'size mismatch');
 assert.equal(comparisonPlan([p(150,200),p(150,200)],[p(150,200)])[1].status,'only original');
});
test('reject invalid page plans',()=>{assert.throws(()=>comparisonPlan([],[]));assert.throws(()=>comparisonPlan([p(NaN,200)],[p(150,200)]));assert.throws(()=>comparisonPlan(Array.from({length:13},()=>p(150,200)),[p(150,200)]));});
