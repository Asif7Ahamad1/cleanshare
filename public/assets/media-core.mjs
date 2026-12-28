// Bounded local-only media reconstruction. Source container bytes are never copied into output.
export const MAX_MEDIA_BYTES=25*1024*1024;
export const MAX_AUDIO_SECONDS=120;
export const MAX_VIDEO_SECONDS=30;
export const MAX_VIDEO_OUTPUT_BYTES=40*1024*1024;
const types={
 audio:{wav:'audio/wav',mp3:'audio/mpeg',ogg:'audio/ogg',m4a:'audio/mp4',flac:'audio/flac',aac:'audio/aac'},
 video:{webm:'video/webm',mp4:'video/mp4',m4v:'video/mp4'}
};
const finite=n=>typeof n==='number'&&Number.isFinite(n);
export function validateMediaInput(file,mode){
 const group=types[mode];const name=file?.name;
 if(!group||typeof name!=='string')throw new Error('Choose a supported media format.');
 const mime=Object.hasOwn(group,name.split('.').pop().toLowerCase())?group[name.split('.').pop().toLowerCase()]:null;
 if(!mime)throw new Error('Unsupported file format. Choose an audio or video format listed.');
 if(!Number.isSafeInteger(file.size)||file.size<=0||file.size>MAX_MEDIA_BYTES)throw new Error('Input file size must be 1 byte to 25 MiB.');
 return mime;
}
function bytesOf(v){if(v instanceof Uint8Array)return v;if(v instanceof ArrayBuffer)return new Uint8Array(v);throw new Error('Expected media bytes.');}
function putAscii(v,off,str){for(let i=0;i<str.length;i++)v.setUint8(off+i,str.charCodeAt(i));}
function ascii(b,off,n){return String.fromCharCode(...b.subarray(off,off+n));}
function audioInfo(buffer){
 const {sampleRate,numberOfChannels:channels,length:frames}=buffer??{};
 if(!Number.isInteger(sampleRate)||sampleRate<8000||sampleRate>48000)throw new Error('Unsupported audio sample rate (8–48 kHz).');
 if(!Number.isInteger(channels)||channels<1||channels>2)throw new Error('Only mono or stereo audio channels are supported.');
 if(!Number.isSafeInteger(frames)||frames<1||frames/sampleRate>MAX_AUDIO_SECONDS)throw new Error('Audio duration must be positive and no longer than 120 seconds.');
 return {sampleRate,channels,frames,duration:frames/sampleRate};
}
export function validateMute(choice,duration){
 const mode=choice?.mode;
 if(!['none','all','range'].includes(mode))throw new Error('Choose a valid mute mode.');
 if(mode==='none'||mode==='all')return {mode};
 const {from,to}=choice;
 if(!finite(from)||!finite(to)||from<0||to<=from||to>duration)throw new Error('Mute range must be inside the audio duration, with start before end.');
 return {mode,from,to};
}
export function encodeCleanWav(buffer,choice={mode:'none'}){
 const info=audioInfo(buffer),{sampleRate,channels,frames,duration}=info;
 const selected=validateMute(choice,duration), dataLength=frames*channels*2;
 const out=new Uint8Array(44+dataLength),v=new DataView(out.buffer);
 putAscii(v,0,'RIFF');v.setUint32(4,36+dataLength,true);putAscii(v,8,'WAVE');
 putAscii(v,12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,channels,true);
 v.setUint32(24,sampleRate,true);v.setUint32(28,sampleRate*channels*2,true);v.setUint16(32,channels*2,true);v.setUint16(34,16,true);
 putAscii(v,36,'data');v.setUint32(40,dataLength,true);
 const arrays=Array.from({length:channels},(_,i)=>buffer.getChannelData(i));
 if(arrays.some(a=>!(a instanceof Float32Array)||a.length!==frames))throw new Error('Invalid decoded audio samples.');
 const first=selected.mode==='all'?0:selected.mode==='range'?Math.floor(selected.from*sampleRate):frames;
 const last=selected.mode==='all'?frames:selected.mode==='range'?Math.ceil(selected.to*sampleRate):frames;
 let pos=44;
 for(let frame=0;frame<frames;frame++){
  for(let c=0;c<channels;c++){
   const raw=arrays[c][frame];if(!finite(raw))throw new Error('Invalid decoded audio sample.');
   const x=frame>=first&&frame<last?0:Math.max(-1,Math.min(1,raw));
   v.setInt16(pos,Math.round(x*(x<0?32768:32767)),true);pos+=2;
  }
 }
 return out;
}
export function verifyCleanWav(data){
 const b=bytesOf(data),v=new DataView(b.buffer,b.byteOffset,b.byteLength);
 const fail=()=>{throw new Error('Output WAV does not have the canonical PCM structure and exact length.');};
 if(b.length<46||ascii(b,0,4)!=='RIFF'||ascii(b,8,8)!=='WAVEfmt '||ascii(b,36,4)!=='data')fail();
 const size=v.getUint32(40,true),channels=v.getUint16(22,true),sampleRate=v.getUint32(24,true);
 if(v.getUint32(4,true)!==b.length-8||v.getUint32(16,true)!==16||v.getUint16(20,true)!==1||v.getUint16(34,true)!==16||
  ![1,2].includes(channels)||v.getUint16(32,true)!==channels*2||v.getUint32(28,true)!==sampleRate*channels*2||size!==b.length-44||size%(channels*2)!==0)fail();
 return audioInfo({sampleRate,numberOfChannels:channels,length:size/(channels*2)});
}
export function fitVideo(width,height,duration){
 if(!finite(duration)||duration<.5||duration>MAX_VIDEO_SECONDS)throw new Error('Video duration must be 0.5–30 seconds.');
 if(!Number.isInteger(width)||!Number.isInteger(height)||width<2||height<2||width*height>1920*1080||Math.max(width,height)>1920)throw new Error('Video source dimensions exceed the 2.07 MP / 1920 px limit.');
 const scale=Math.min(1,1280/Math.max(width,height),720/Math.min(width,height),Math.sqrt(1280*720/(width*height)));
 // Even dimensions for codec interoperability, not larger than the decoded source.
 return {width:Math.max(2,Math.floor(width*scale/2)*2),height:Math.max(2,Math.floor(height*scale/2)*2)};
}
export function validateCover(choice,width,height){
 if(!choice?.enabled)return null;
 const {x,y,width:w,height:h}=choice;
 if(![x,y,w,h].every(finite)||x<0||y<0||w<=0||h<=0||x+w>100||y+h>100)throw new Error('Cover must be entirely inside the frame, using positive size and 0–100% coordinates.');
 const px=Math.floor(x*width/100),py=Math.floor(y*height/100);
 return {x:px,y:py,width:Math.ceil((x+w)*width/100)-px,height:Math.ceil((y+h)*height/100)-py};
}
// Restricted EBML structural reader for our fresh recorder output, not a general media parser.
// It confirms dimensions, a single video-only track and covered timestamps. It rejects optional
// metadata containers; encoder-created basic Info (writing/muxing app, timecode scale) remains.
function vint(b,p,end,id=false){
 if(p>=end||b[p]===0)throw new Error('Invalid output WebM element.');
 let marker=128,n=1;while(!(marker&b[p])){marker>>=1;n++;}
 if(p+n>end||n>(id?4:8))throw new Error('Invalid output WebM variable integer.');
 let value=id?b[p]:b[p]&~marker,unknown=!id&&value===marker-1;
 for(let j=1;j<n;j++){value=value*256+b[p+j];unknown=unknown&&b[p+j]===255;}
 if(!unknown&&!Number.isSafeInteger(value))throw new Error('Oversized WebM value.');
 return {value,n,unknown};
}
const levelOne=new Set([0x114D9B74,0x1549A966,0x1654AE6B,0x1F43B675,0x1C53BB6B,0x1941A469,0x1043A770,0x1254C367]);
const clusterChildren=new Set([0xE7,0x5854,0xA7,0xAB,0xA3,0xA0,0xAF,0xBF,0xEC]);
function clusterBoundary(b,start,end){
 let p=start,n=0;
 while(p<end){
  if(++n>100000)throw new Error('Too many WebM cluster elements.');
  const id=vint(b,p,end,true);if(levelOne.has(id.value))return p;
  if(!clusterChildren.has(id.value))throw new Error('Unrecognized WebM cluster element.');
  const size=vint(b,p+id.n,end);if(size.unknown)throw new Error('Invalid nested unknown WebM size.');
  p+=id.n+size.n+size.value;if(p>end)throw new Error('Invalid output WebM cluster length.');
 }return p;
}
function elements(b,start,end,allowSegment=false){
 let p=start,count=0;const out=[];
 while(p<end){
  if(++count>100000)throw new Error('Too many WebM elements.');
  const id=vint(b,p,end,true);p+=id.n;const size=vint(b,p,end);p+=size.n;
  const knownUnknownSegment=allowSegment===true&&id.value===0x18538067;
  const knownUnknownCluster=allowSegment==='clusters'&&id.value===0x1F43B675;
  if(size.unknown&&!knownUnknownSegment&&!knownUnknownCluster)throw new Error('Unsupported unknown WebM element size.');
  const stop=size.unknown?(knownUnknownCluster?clusterBoundary(b,p,end):end):p+size.value;
  if(!Number.isSafeInteger(stop)||stop>end||stop<p)throw new Error('Invalid output WebM element length.');
  out.push({id:id.value,start:p,end:stop});p=stop;
 }
 return out;
}
function uint(b,e){
 if(!e||e.end<=e.start||e.end-e.start>8)throw new Error('Missing or invalid WebM value.');
 let n=0;for(let i=e.start;i<e.end;i++)n=n*256+b[i];if(!Number.isSafeInteger(n))throw new Error('Oversized WebM value.');return n;
}
function one(es,id,optional=false){
 const a=es.filter(e=>e.id===id);
 if(a.length>1||(!optional&&a.length!==1))throw new Error('Missing or invalid WebM structure.');
 return a[0];
}
function blockTime(b,e,track){
 const t=vint(b,e.start,e.end);
 if(t.unknown||t.value!==track||e.start+t.n+4>e.end)throw new Error('Unexpected WebM block track.');
 let relative=(b[e.start+t.n]<<8)|b[e.start+t.n+1];if(relative>32767)relative-=65536;
 return relative;
}
export function inspectCleanWebm(data,width,height,expectedDuration){
 const b=bytesOf(data);if(b.length<32||b.length>MAX_VIDEO_OUTPUT_BYTES)throw new Error('Output WebM size is invalid.');
 const outer=elements(b,0,b.length,true);
 const head=one(outer,0x1A45DFA3);const doc=one(elements(b,head.start,head.end),0x4282);
 if(ascii(b,doc.start,doc.end-doc.start)!=='webm')throw new Error('Output media is not WebM.');
 const segment=one(outer,0x18538067),es=elements(b,segment.start,segment.end,'clusters');
 if(es.some(e=>[0x1254C367,0x1941A469,0x1043A770].includes(e.id)))throw new Error('Unexpected output metadata (tags, attachments or chapters).');
 const inf=one(es,0x1549A966),info=elements(b,inf.start,inf.end);
 if(info.some(e=>[0x7BA9,0x4461].includes(e.id)))throw new Error('Unexpected output metadata (title/date).');
 const scaleEl=one(info,0x2AD7B1,true),scale=scaleEl?uint(b,scaleEl):1000000;
 if(scale<1||scale>1000000000)throw new Error('Unsupported output WebM time scale.');
 const tracks=one(es,0x1654AE6B),entries=elements(b,tracks.start,tracks.end).filter(x=>x.id===0xAE);
 if(entries.length!==1)throw new Error('Expected exactly one video-only track; audio is not allowed.');
 const tr=elements(b,entries[0].start,entries[0].end);
 if(uint(b,one(tr,0x83))!==1)throw new Error('Expected video-only track; audio is not allowed.');
 const codec=one(tr,0x86);if(!['V_VP8','V_VP9'].includes(ascii(b,codec.start,codec.end-codec.start)))throw new Error('Unexpected output WebM codec.');
 // Track name / language tags may be generated by a muxer; track name is not needed.
 if(tr.some(e=>e.id===0x536E))throw new Error('Unexpected output track metadata.');
 const track=uint(b,one(tr,0xD7)),video=one(tr,0xE0),geometry=elements(b,video.start,video.end);
 const w=uint(b,one(geometry,0xB0)),h=uint(b,one(geometry,0xBA));
 if(w!==width||h!==height)throw new Error('Output WebM dimensions do not match the prepared canvas.');
 let first=Infinity,last=-Infinity,count=0;
 for(const c of es.filter(x=>x.id===0x1F43B675)){
  const ce=elements(b,c.start,c.end),ts=uint(b,one(ce,0xE7));
  for(const e of ce){
   let block=e.id===0xA3?e:null;
   if(e.id===0xA0){block=one(elements(b,e.start,e.end),0xA1);}
   if(!block)continue;
   const pos=ts+blockTime(b,block,track);if(pos<0)throw new Error('Invalid output WebM timestamp.');
   first=Math.min(first,pos);last=Math.max(last,pos);count++;
  }
 }
 const duration=(last-first)*scale/1e9;
 if(count<2||!finite(duration)||!finite(expectedDuration)||Math.abs(duration-expectedDuration)>Math.max(.50,expectedDuration*.06))
  throw new Error('Output WebM duration could not be verified. Keep this tab visible and try again.');
 return {width:w,height:h,duration,hasAudio:false,frames:count,codec:ascii(b,codec.start,codec.end-codec.start)};
}
