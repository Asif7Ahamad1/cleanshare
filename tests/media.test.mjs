import {test} from 'node:test';
import assert from 'node:assert/strict';
import {encodeCleanWav,verifyCleanWav,validateCover,fitVideo,inspectCleanWebm,validateMediaInput} from '../public/assets/media-core.mjs';
const PCM=()=>({sampleRate:8000,length:8000,numberOfChannels:2,getChannelData:i=>new Float32Array(8000).fill(i ? -0.25 : 0.5)});
test('fresh canonical PCM WAV keeps exact frame count and mutes requested range',()=>{
 const wav=encodeCleanWav(PCM(),{mode:'range',from:.25,to:.5});
 const v=new DataView(wav.buffer,wav.byteOffset,wav.byteLength);
 assert.deepEqual(verifyCleanWav(wav),{sampleRate:8000,channels:2,frames:8000,duration:1});
 assert.equal(wav.length,44+8000*4);
 assert.equal(v.getInt16(44,true),16384);
 assert.equal(v.getInt16(46,true),-8192);
 for(let frame=2000;frame<4000;frame++){
   assert.equal(v.getInt16(44+frame*4,true),0);
   assert.equal(v.getInt16(46+frame*4,true),0);
 }
 assert.equal(v.getInt16(44+3999*4+4,true),16384);
});
test('mute all PCM sound, invalid time selection and unverified WAV rejected',()=>{
 const wav=encodeCleanWav(PCM(),{mode:'all'});
 assert(wav.slice(44).every(b=>b===0));
 for(const [from,to] of [[1,0.5],[-1,.5],[.8,1.01],[NaN,.5]])assert.throws(()=>encodeCleanWav(PCM(),{mode:'range',from,to}),/mute|range/i);
 const bad=new Uint8Array(wav.length+2);bad.set(wav);assert.throws(()=>verifyCleanWav(bad),/WAV|length/i);
 assert.throws(()=>encodeCleanWav({...PCM(),numberOfChannels:3},{mode:'none'}),/channel/i);
 assert.throws(()=>encodeCleanWav({...PCM(),length:8000*181},{mode:'none'}),/duration/i);
});
test('video size cap and opaque cover always round outward',()=>{
 assert.deepEqual(fitVideo(1920,1080,20),{width:1280,height:720});
 assert.deepEqual(fitVideo(1080,1920,20),{width:720,height:1280});
 assert.throws(()=>fitVideo(1920,1080,31),/duration/i);
 assert.throws(()=>fitVideo(4096,2160,1),/dimension/i);
 assert.deepEqual(validateCover({enabled:true,x:25,y:25,width:50,height:50},101,101),{x:25,y:25,width:51,height:51});
 assert.throws(()=>validateCover({enabled:true,x:90,y:0,width:20,height:10},100,100),/cover/i);
 assert.equal(validateCover({enabled:false},100,100),null);
});
test('media accepts only bounded explicitly selected types',()=>{
 assert.equal(validateMediaInput({size:500,name:'input.wav'},'audio'),'audio/wav');
 assert.equal(validateMediaInput({size:500,name:'MOVIE.WEBM'},'video'),'video/webm');
 assert.throws(()=>validateMediaInput({size:25*1024*1024+1,name:'a.wav'},'audio'),/size/i);
 assert.throws(()=>validateMediaInput({size:50,name:'a.svg'},'audio'),/format/i);
});
const ebml=(hex,...parts)=>{const b=[...Buffer.from(hex,'hex')],p=Buffer.concat(parts.map(x=>Buffer.from(x)));assert(p.length<127);return [...b,128+p.length,...p]};
function syntheticWebm(audio=false,tags=false){
 const video=ebml('E0',ebml('B0',[160]),ebml('BA',[120]));
 const track=ebml('AE',ebml('D7',[1]),ebml('83',[1]),ebml('86',Buffer.from('V_VP8')),video);
 const audioTrack=ebml('AE',ebml('D7',[2]),ebml('83',[2]),ebml('86',Buffer.from('A_OPUS')));
 const segment=ebml('18538067',ebml('1549A966',ebml('2AD7B1',[15,66,64])),ebml('1654AE6B',track,...audio?[audioTrack]:[]),ebml('1F43B675',ebml('E7',[0]),ebml('A3',[129,0,0,128,0]),ebml('A3',[129,5,220,128,0])),...tags?[ebml('1254C367',[0])]:[]);
 return Uint8Array.from([...ebml('1A45DFA3',ebml('4282',Buffer.from('webm'))),...segment]);
}
test('WebM verifier confirms video-only track dimensions and timestamps and rejects optional metadata',()=>{
 const v=inspectCleanWebm(syntheticWebm(),160,120,1.5);assert.equal(v.hasAudio,false);assert.equal(v.width,160);assert.equal(v.height,120);assert.equal(v.duration,1.5);
 assert.throws(()=>inspectCleanWebm(syntheticWebm(true),160,120,1.5),/audio|track/i);
 assert.throws(()=>inspectCleanWebm(syntheticWebm(false,true),160,120,1.5),/metadata/i);
 assert.throws(()=>inspectCleanWebm(syntheticWebm(),161,120,1.5),/dimensions/i);
 assert.throws(()=>inspectCleanWebm(syntheticWebm(),160,120,10),/duration/i);
});
test('unknown-sized recording clusters end at the next real Segment element boundary',()=>{
 function unknown(src){
  const copy=Uint8Array.from(src),i=Buffer.from(copy).indexOf(Buffer.from('1f43b675','hex'));assert(i>=0);copy[i+4]=255;return copy;
 }
 assert.equal(inspectCleanWebm(unknown(syntheticWebm()),160,120,1.5).duration,1.5);
 assert.throws(()=>inspectCleanWebm(unknown(syntheticWebm(false,true)),160,120,1.5),/metadata/i);
});
