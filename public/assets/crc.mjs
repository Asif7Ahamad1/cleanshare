const table=Uint32Array.from({length:256},(_,v)=>{for(let i=0;i<8;i++)v=(v&1)?0xedb88320^(v>>>1):v>>>1;return v>>>0});
export function crc32(a,start=0,end=a.length){let c=0xffffffff;for(let i=start;i<end;i++)c=table[(c^a[i])&255]^(c>>>8);return (c^0xffffffff)>>>0}
export const read32=(a,i)=>((a[i]*0x1000000)+(a[i+1]<<16)+(a[i+2]<<8)+a[i+3])>>>0;
export const ascii=(a,i,n)=>String.fromCharCode(...a.subarray(i,i+n));
export const PNG_SIG=[137,80,78,71,13,10,26,10];
export const isPng=a=>a.length>=8&&PNG_SIG.every((x,i)=>a[i]===x);
