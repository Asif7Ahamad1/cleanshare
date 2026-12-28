import {test} from 'node:test';import assert from 'node:assert/strict';
import {validatePDFPassword,assertAES6} from '../public/assets/protected-pdf-core.mjs';
test('PDF open passwords nonempty, exact ASCII length and repeat',()=>{
 for(const p of ['', 'abc','short pass','नमस्ते world long','a'.repeat(81),'  abcdefghij'])assert.throws(()=>validatePDFPassword(p,p));
 assert.throws(()=>validatePDFPassword('a strong test passphrase','different'));
 assert.equal(validatePDFPassword('test password #17!','test password #17!'),'test password #17!');
});
test('refuse downgrade and missing open-encryption attributes',()=>{
 const good={V:5,R:6,Length:256,Filter:'/Standard',StmF:'/StdCF',StrF:'/StdCF',CFM:'/AESV3',AuthEvent:'/DocOpen',CFLength:32,EncryptMetadata:true,UE:32,OE:32,U:48,O:48,Perms:16};
 assert.equal(assertAES6(good),true);
 for(const [key,value] of [['R',5],['V',4],['Length',128],['CFM','/AESV2'],['StmF','/Identity'],['EncryptMetadata',false],['O',0]])assert.throws(()=>assertAES6({...good,[key]:value}));
});
