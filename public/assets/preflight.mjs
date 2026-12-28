import {originHints} from './authenticity.mjs';
import {crc32,read32,ascii,isPng} from './crc.mjs';
export const MAX_BYTES=20*1024*1024, MAX_PIXELS=16_000_000, MOBILE_PIXELS=8_000_000, MAX_EDGE=8192;
const fail=(s)=>{throw new Error(s)};
function bounds(w,h,cap){if(!Number.isSafeInteger(w)||!Number.isSafeInteger(h)||w<1||h<1||w>MAX_EDGE||h>MAX_EDGE||w*h>cap)fail('Image dimensions exceed safe pixel limits. Choose a smaller image.')}
function tiff(a,c){
 const view=new DataView(a.buffer,a.byteOffset,a.byteLength); if(a.length<8)fail('Malformed EXIF header.');
 const le=ascii(a,0,2)==='II'; if(!le&&ascii(a,0,2)!=='MM')fail('Malformed EXIF byte order.');
 const u16=i=>{if(i<0||i+2>a.length)fail('Malformed EXIF offset.');return view.getUint16(i,le)};
 const u32=i=>{if(i<0||i+4>a.length)fail('Malformed EXIF offset.');return view.getUint32(i,le)};
 if(u16(2)!==42)fail('Unsupported EXIF format.');let o=u32(4), orientation=1;
 if(o<8||o+2>a.length)fail('Malformed EXIF directory.');const n=u16(o);if(n>4096||o+2+n*12+4>a.length)fail('Malformed EXIF directory.');
 for(let i=0;i<n;i++){const p=o+2+12*i,tag=u16(p),type=u16(p+2),count=u32(p+4);if(tag===0x0112){if(type!==3||count!==1)fail('Malformed image orientation.');orientation=u16(p+8);if(orientation<1||orientation>8)fail('Invalid image orientation.');}
 if([0x010f,0x0110,0xa431,0xa432].includes(tag))c.add('Camera / device');if([0x013b,0x8298,0x9c9d].includes(tag))c.add('Author');if(tag===0x0132)c.add('Date / time');if(tag===0x8825)c.add('Location (GPS)');if(tag===0x8769)c.add('Extended camera / capture metadata');}
 if(u32(o+2+n*12)!==0)c.add('Embedded thumbnail / extra metadata');return orientation;
}
function png(a,cap,omit){let i=8, w=0,h=0, color, depth, idat=0, after=false,plte=false,palLen=0,trns=false,orientation=1,exif=false, chunks=0; const c=new Set();
 while(i<a.length){if(++chunks>10000||i+12>a.length)fail('Invalid PNG chunk structure.');let n=read32(a,i),t=ascii(a,i+4,4);if(!/^[A-Za-z]{4}$/.test(t)||n>a.length-i-12)fail('Invalid PNG chunk length.');const d=i+8,end=d+n;if(crc32(a,i+4,end)!==read32(a,end))fail('PNG CRC mismatch.');
 if(chunks===1&&t!=='IHDR')fail('PNG must begin with IHDR.');if(t==='IHDR'){if(chunks!==1||n!==13)fail('Invalid PNG header.');w=read32(a,d);h=read32(a,d+4);bounds(w,h,cap);depth=a[d+8];color=a[d+9];const allowed={0:[1,2,4,8,16],2:[8,16],3:[1,2,4,8],4:[8,16],6:[8,16]};if(!allowed[color]?.includes(depth)||a[d+10]!==0||a[d+11]!==0||a[d+12]>1)fail('Unsupported PNG encoding.');}
 else if(['acTL','fcTL','fdAT'].includes(t))fail('Animated PNG is not supported.');
 else if(t==='PLTE'){if(plte||idat||n<3||n>768||n%3||color===0||color===4||(color===3&&n/3>2**depth))fail('Invalid PNG palette.');plte=true;palLen=n/3;}
 else if(t==='IDAT'){if(after||color===3&&!plte)fail('Invalid PNG image data order.');idat+=n;}
 else if(t==='IEND'){if(n!==0||!idat||end+4!==a.length)fail('Invalid PNG end or trailing bytes.');return {kind:'png',width:w,height:h,categories:[...c],orientation};}
 else{if(idat)after=true;if(t==='tRNS'){if(trns||idat||color===4||color===6||(color===0&&n!==2)||(color===2&&n!==6)||(color===3&&(!plte||n<1||n>palLen)))fail('Invalid PNG transparency.');trns=true;}else if(omit){omit.push([i,end+4]);}if(t[0]===t[0].toUpperCase())fail('Unsupported critical PNG chunk.');if(['tEXt','iTXt','zTXt'].includes(t))c.add('Text metadata');else if(t==='eXIf'){if(exif||n>1024*1024)fail('Unsupported EXIF chunk.');exif=true;c.add('EXIF');orientation=tiff(a.subarray(d,end),c);}else if(t==='tIME')c.add('Date / time');else if(t==='iCCP')c.add('Color profile');else if(t==='pHYs')c.add('Resolution metadata');else if(!['sRGB','gAMA','cHRM','sBIT','tRNS','bKGD'].includes(t))c.add('Other ancillary data');}
 i=end+4;}
 fail('PNG is incomplete.');}
const SOF=new Set([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf]);
function jpeg(a,cap,omit){let i=2,w=0,h=0,orientation=1,exif=false,scans=0,segments=0,entropy=false;const c=new Set();
 while(i<a.length){if(entropy){while(i<a.length&&a[i]!==255)i++;if(i>=a.length)fail('Truncated JPEG scan.');}
 const markerStart=i;if(a[i++]!==255)fail('Invalid JPEG marker.');while(i<a.length&&a[i]===255)i++;if(i>=a.length)fail('Truncated JPEG marker.');let m=a[i++];
 if(entropy&&(m===0||(m>=0xd0&&m<=0xd7)))continue;entropy=false;if(++segments>8192)fail('Too many JPEG segments.');
 if(m===0xd9){if(!w||!scans||i!==a.length)fail('Invalid JPEG end or trailing bytes.');return {kind:'jpeg',width:w,height:h,categories:[...c],orientation};}
 if(m===0||m===0xd8||m===1||(m>=0xd0&&m<=0xd7))fail('Unsupported JPEG marker.');if(i+2>a.length)fail('Truncated JPEG length.');const n=(a[i]<<8)|a[i+1],d=i+2,end=i+n;if(n<2||end>a.length)fail('Invalid JPEG segment length.');
 if(SOF.has(m)){if(w||![0xc0,0xc2].includes(m)||n<11||a[d]!==8)fail('Unsupported JPEG frame.');h=(a[d+1]<<8)|a[d+2];w=(a[d+3]<<8)|a[d+4];bounds(w,h,cap);const comp=a[d+5];if(![1,3].includes(comp)||n!==8+3*comp)fail('Unsupported JPEG component count.');}
 else if(m===0xda){if(!w||n<6||n!==6+2*a[d]||a[d]<1||a[d]>3)fail('Invalid JPEG scan.');if(++scans>128)fail('Too many JPEG scans.');entropy=true;}
 else if(m===0xe1){if(n>=8&&ascii(a,d,6)==='Exif\0\0'){if(exif)fail('Multiple EXIF blocks unsupported.');exif=true;c.add('EXIF');orientation=tiff(a.subarray(d+6,end),c);}else c.add('XMP / other APP1 metadata');}
 else if(m===0xe2){if(n>=6&&ascii(a,d,4)==='MPF\0')fail('Multi-picture JPEG is not supported.');c.add('Color profile / APP2 data');}
 else if(m===0xed)c.add('IPTC / Photoshop metadata');else if(m===0xfe)c.add('Comment metadata');else if(m>=0xe0&&m<=0xef)c.add(m===0xe0?'JFIF / resolution data':'Other application metadata');else if(![0xc4,0xdb,0xdd].includes(m))fail('Unsupported JPEG marker.');if(omit&&(m===0xfe||(m>=0xe0&&m<=0xef))&&!(m===0xee&&n===14&&ascii(a,d,5)==='Adobe'))omit.push([markerStart,end]);i=end;
 }
 fail('JPEG is incomplete.');}
export function inspect(a,maxPixels=MAX_PIXELS,omit=null){if(!(a instanceof Uint8Array)||a.length<8||a.length>MAX_BYTES)fail('File size is invalid or exceeds 20 MiB.');if(!Number.isSafeInteger(maxPixels)||maxPixels<1||maxPixels>MAX_PIXELS)fail('Invalid pixel budget.');if(isPng(a))return png(a,maxPixels,omit);if(a[0]===255&&a[1]===216)return jpeg(a,maxPixels,omit);fail('Only single-image JPEG and PNG files are supported.');}

// Strip non-rendering data before delegating to native decoders; the output is never reused as the export.
export function prepareDecode(a,cap=MAX_PIXELS){const omit=[];const info=inspect(a,cap,omit);const out=new Uint8Array(a.length-omit.reduce((n,[l,r])=>n+r-l,0));let from=0,at=0;for(const [l,r] of omit){const part=a.subarray(from,l);out.set(part,at);at+=part.length;from=r;}out.set(a.subarray(from),at);info.authenticity=originHints(a,info,omit);return {info,bytes:out};}
