import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generatePassword,generatePassphrase,PASSWORD_ALPHABET,PASSPHRASE_WORDS} from '../public/assets/password-generator.mjs';
test('generator has explicit bounds and strong default sizes',()=>{
 assert.equal(PASSWORD_ALPHABET.length,64);assert.equal(new Set(PASSPHRASE_WORDS).size,PASSPHRASE_WORDS.length);assert(PASSPHRASE_WORDS.length>=256);
 const a=generatePassword(),b=generatePassword();assert.equal(a.length,24);assert.notEqual(a,b);assert([...a].every(c=>PASSWORD_ALPHABET.includes(c)));
 const phrase=generatePassphrase();assert.equal(phrase.split('-').length,10);assert(phrase.length<=80);assert(phrase.split('-').every(x=>PASSPHRASE_WORDS.includes(x)));
 assert.throws(()=>generatePassword(8));assert.throws(()=>generatePassword(81));assert.throws(()=>generatePassphrase(6));
});
