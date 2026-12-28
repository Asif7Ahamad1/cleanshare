import {test} from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {unlockedDownloadName,lockSelectionMode} from '../public/assets/security-tools-core.mjs';
const fixture=name=>new Uint8Array(readFileSync(new URL('./fixtures/'+name,import.meta.url)));
test('use generic true image extension only after bounded strict body checks',()=>{
 assert.equal(unlockedDownloadName(fixture('with_metadata.jpg')),'cleanshare-unlocked.jpg');
 assert.equal(unlockedDownloadName(fixture('with_metadata.png')),'cleanshare-unlocked.png');
 assert.equal(unlockedDownloadName(Uint8Array.of(0xff,0xd8,0xff,0x00)),'cleanshare-decrypted.bin');
 assert.equal(unlockedDownloadName(fixture('animated.png')),'cleanshare-decrypted.bin');
 assert.equal(unlockedDownloadName(new Uint8Array([77,90,0,0])),'cleanshare-decrypted.bin');
 assert.equal(unlockedDownloadName(fixture('privacy.pdf')),'cleanshare-decrypted.bin');
});
test('receiver auto-detection uses actual encrypted signature, not extension',()=>{
 assert.equal(lockSelectionMode('encrypt',{signature:{kind:'cse'}}),'decrypt');
 assert.equal(lockSelectionMode('decrypt',{signature:{kind:'jpeg'}}),'decrypt');
 assert.equal(lockSelectionMode('encrypt',{signature:{kind:'unknown'}}),'encrypt');
});
