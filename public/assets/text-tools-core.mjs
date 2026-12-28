import {parseCsv,cleanCsv} from './documents-core.mjs';
const MAX_TEXT=200_000,MAX_FINDINGS=600,MAX_DIFF_CELLS=1_000_000;
function bounded(s,max=MAX_TEXT){if(typeof s!=='string'||s.length>max||s.includes('\0'))throw Error('Text exceeds the local limit or contains NUL.');return s;}
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function luhn(s){const a=s.replace(/[ -]/g,'');if(!/^\d{13,19}$/.test(a)||/^([0-9])\1+$/.test(a))return false;let sum=0;for(let i=a.length-1,k=0;i>=0;i--,k++){let n=+a[i];if(k%2){n*=2;if(n>9)n-=9;}sum+=n;}return sum%10===0;}
function lineIndex(text){const starts=[0];for(let i=0;i<text.length;i++)if(text.charCodeAt(i)===10)starts.push(i+1);return pos=>{let l=0,h=starts.length;while(l+1<h){const m=(l+h)>>1;if(starts[m]<=pos)l=m;else h=m;}return {line:l+1,column:pos-starts[l]+1};};}
function literalList(patterns){if(!Array.isArray(patterns)||patterns.length>20||patterns.some(p=>typeof p!=='string'||!p.length||p.length>200||p.includes('\0')))throw Error('Use up to 20 nonempty custom literals, 200 characters each.');return patterns;}
export function scanText(text,patterns=[],code=false){
 bounded(text);literalList(patterns);const found=[],loc=lineIndex(text),seen=new Set();
 const add=(category,start,end)=>{if(end<=start)return;const key=category+':'+start+':'+end;if(seen.has(key))return;if(found.length>=MAX_FINDINGS)throw Error('Too many potential findings; scan a smaller section.');seen.add(key);found.push({category,start,end,...loc(start)});};
 function collect(category,regex,check=null){for(const m of text.matchAll(regex)){if(check&&!check(m[0]))continue;add(category,m.index,m.index+m[0].length);}}
 collect('Private key block',/-----BEGIN (?:[A-Z0-9]+ )?PRIVATE KEY-----[\s\S]*?(?:-----END (?:[A-Z0-9]+ )?PRIVATE KEY-----|$)/g);
 collect('Possible GitHub token',/\b(?:gh[pousr]_[A-Za-z0-9]{20,255}|github_pat_[A-Za-z0-9_]{20,255})\b/g);
 collect('Possible cloud access key',/\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g);
 collect('Possible API key',/\b(?:sk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{16,255}|AIza[A-Za-z0-9_-]{35})\b/g);
 collect('Possible JWT',/\beyJ[A-Za-z0-9_-]{5,1024}\.[A-Za-z0-9_-]{5,1024}\.[A-Za-z0-9_-]{5,1024}\b/g);
 collect('Possible bearer token',/\bBearer[ \t]+[A-Za-z0-9._~+\/-]{8,2048}={0,3}/gi);
 // Redact the value, not the assignment name; quoted literals are bounded and never evaluated.
 const assignments=/\b(?:pass(?:word|wd)?|pwd|api[_-]?key|token|secret|access[_-]?key|private[_-]?key|client[_-]?secret|authorization)[ \t]*[:=][ \t]*(?:"([^"\r\n]{3,2048})"|'([^'\r\n]{3,2048})'|([^\s,;{}"'<>]{3,2048}))/gi;
 for(const m of text.matchAll(assignments)){const value=m[1]??m[2]??m[3];const start=m.index+m[0].lastIndexOf(value);add('Possible credential',start,start+value.length);}
 collect('Email address',/\b[A-Za-z0-9.!#$%&'*+\/=?^_`{|}~-]{1,64}@[A-Za-z0-9](?:[A-Za-z0-9.-]{0,251}[A-Za-z0-9])?\.[A-Za-z]{2,63}\b/g);
 if(!code){
  collect('Possible payment card',/(?<!\d)(?:\d[ -]?){12,18}\d(?!\d)/g,luhn);
  collect('Possible identity number',/(?<!\d)[2-9]\d{3}[ -]?\d{4}[ -]?\d{4}(?!\d)/g);
  collect('Possible phone number',/(?<![\dA-Za-z])(?:\+\d{1,3}[ .-]?)?(?:\(\d{2,5}\)[ .-]?)?\d(?:[ .-]?\d){6,13}(?!\d)/g,s=>s.replace(/\D/g,'').length>=8);
 }
 for(let i=0;i<patterns.length;i++){const literal=patterns[i];let pos=0;while((pos=text.indexOf(literal,pos))>=0){add('Custom literal '+(i+1),pos,pos+literal.length);pos++;}}
 return found.sort((a,b)=>a.start-b.start||b.end-a.end||a.category.localeCompare(b.category));
}
function selected(matches,indices,textLen=Infinity){
 if(!Array.isArray(matches)||matches.length>MAX_FINDINGS||!Array.isArray(indices)||indices.length>matches.length||new Set(indices).size!==indices.length||indices.some(i=>!Number.isSafeInteger(i)||i<0||i>=matches.length))throw Error('Invalid finding selection.');
 return indices.map(i=>matches[i]).map(m=>{if(!m||!Number.isSafeInteger(m.start)||!Number.isSafeInteger(m.end)||m.start<0||m.end<=m.start||m.end>textLen)throw Error('Invalid finding range.');return m;});
}
export function redactText(text,matches,indices){bounded(text);const ranges=selected(matches,indices,text.length).sort((a,b)=>a.start-b.start||a.end-b.end),merged=[];for(const r of ranges){const prev=merged.at(-1);if(prev&&r.start<=prev.end)prev.end=Math.max(prev.end,r.end);else merged.push({start:r.start,end:r.end});}let out='',at=0;for(const r of merged){out+=text.slice(at,r.start)+'[REDACTED]';at=r.end;}return out+text.slice(at);}
export function categoryReport(matches,indices){const chosen=new Set(indices);selected(matches,indices);return {findingCount:matches.length,selectedCount:indices.length,findings:matches.map((m,i)=>({category:m.category,line:m.line,column:m.column,selected:chosen.has(i)})),limitations:'Pattern indicators can miss sensitive data or be incorrect. Selected findings are not proof of complete privacy.'};}
export function lineDiff(before,after){
 const a=bounded(before).replace(/\r\n/g,'\n').split('\n'),b=bounded(after).replace(/\r\n/g,'\n').split('\n');
 const width=b.length+1,cells=(a.length+1)*width;if(a.length>2000||b.length>2000||cells>MAX_DIFF_CELLS)throw Error('Line comparison exceeds the limit; compare smaller sections.');
 const d=new Uint32Array(cells);for(let i=a.length-1;i>=0;i--)for(let j=b.length-1;j>=0;j--){const k=i*width+j;d[k]=a[i]===b[j]?1+d[k+width+1]:Math.max(d[k+width],d[k+1]);}
 let i=0,j=0;const result=[];while(i<a.length||j<b.length){
  if(i<a.length&&j<b.length&&a[i]===b[j]){result.push({kind:'same',before:i+1,after:j+1,text:a[i]});i++;j++;}
  else if(j===b.length||(i<a.length&&d[(i+1)*width+j]>=d[i*width+j+1])){result.push({kind:'removed',before:i+1,after:null,text:a[i++]});}
  else result.push({kind:'added',before:null,after:j+1,text:b[j++]});
 }
 return result;
}
export function parseTable(text,delimiter='tab'){
 bounded(text);if(delimiter==='comma')return parseCsv(text);
 if(!['tab','spaces'].includes(delimiter))throw Error('Choose a supported delimiter.');
 const lines=text.replace(/\r\n/g,'\n').replace(/\r/g,'\n').split('\n');if(lines.at(-1)==='')lines.pop();if(!lines.length)throw Error('No table data.');
 const rows=lines.map(line=>delimiter==='tab'?line.split('\t'):line.trim().split(/ {2,}/));cleanCsv(rows,Array.from({length:rows[0].length},(_,i)=>i));return rows;
}
export function tableCsv(rows){return cleanCsv(rows,Array.from({length:rows?.[0]?.length??0},(_,i)=>i));}
export function extractFields(text,labels){
 bounded(text);if(!Array.isArray(labels)||!labels.length||labels.length>30||labels.some(x=>typeof x!=='string'||!x.trim()||x.length>100||/[\r\n:]/.test(x)))throw Error('Enter up to 30 field labels, one per line, without a colon.');
 const normalized=labels.map(x=>x.trim().toLowerCase());if(new Set(normalized).size!==labels.length)throw Error('Remove duplicate labels.');
 const map=new Map(normalized.map((x,i)=>[x,labels[i].trim()])),out=[];
 const lines=text.split(/\r?\n/);for(let i=0;i<lines.length;i++){const p=lines[i].indexOf(':');if(p<=0)continue;const label=map.get(lines[i].slice(0,p).trim().toLowerCase());if(label){const value=lines[i].slice(p+1).trim();if(value.length>10000||out.length>=1000)throw Error('Field results exceed limits.');out.push({label,line:i+1,value});}}
 return out;
}
export function inspectLink(raw){
 bounded(raw,4096);if(/[\x00-\x20\x7f]|\p{Cf}/u.test(raw))throw Error('Whitespace, control or invisible formatting characters in URL; do not open it.');
 const scheme=/^([a-z][a-z0-9+.-]*):/i.exec(raw);if(!scheme)throw Error('Enter a complete URL with an explicit scheme.');
 const flags=[];const s=scheme[1].toLowerCase();
 if(s!=='http'&&s!=='https')return {scheme:s,hostname:'',flags:['Non-HTTP(S) scheme'],limitations:'No navigation or network check; this is not a safety verdict.'};
 if(!/^https?:\/\//i.test(raw))throw Error('Ambiguous HTTP(S) URL structure.');
 let url;try{url=new URL(raw);}catch{throw Error('Invalid URL syntax.');}
 if(s==='http')flags.push('Unencrypted HTTP');
 if(url.username||url.password)flags.push('Embedded username or password');
 const authority=raw.slice(raw.indexOf('//')+2).split(/[/?#]/)[0];
 if(/[^\x21-\x7e]/.test(authority)||/(?:^|\.)xn--/i.test(url.hostname))flags.push('Internationalized / punycode hostname');
 if(/\\/.test(raw))flags.push('Backslash / ambiguous URL');
 if(/%[0-9a-f]{2}/i.test(authority))flags.push('Encoded characters in authority');
 if(url.hostname.startsWith('[')||/^\d{1,3}(?:\.\d{1,3}){3}$/.test(url.hostname)||url.hostname==='localhost'||!url.hostname.includes('.')||/\.(?:local|localhost|internal)$/i.test(url.hostname))flags.push('IP / local hostname');
 if(url.port)flags.push('Non-default port');
 if(url.search)flags.push('Query parameters present (may contain private identifiers)');
 if(url.hash)flags.push('Fragment present');
 if(url.hostname.split('.').length>=5)flags.push('Many hostname labels; check the registered domain independently');
 return {scheme:s,hostname:url.hostname,flags,limitations:'No DNS, reputation, certificate, redirect, content or network check. Internationalized names can be legitimate; no safety verdict.'};
}
export function readEml(text){
 bounded(text,2*1024*1024);const split=/\r?\n\r?\n/.exec(text);if(!split||split.index>128*1024)throw Error('Missing or oversized email headers.');
 const lines=text.slice(0,split.index).replace(/\r\n/g,'\n').split('\n');if(lines.length>1000)throw Error('Too many email header lines.');
 const headers=new Map();let current=null;
 for(const line of lines){if(/^[ \t]/.test(line)){if(!current)throw Error('Invalid folded header.');headers.get(current).at(-1).value+=' '+line.trim();continue;}const m=/^([!-9;-~]{1,80}):[ \t]*(.*)$/.exec(line);if(!m)throw Error('Malformed email header.');current=m[1].toLowerCase();if(!headers.has(current))headers.set(current,[]);headers.get(current).push({value:m[2]});}
 const cats=new Set(),has=(...x)=>x.some(k=>headers.has(k)),body=text.slice(split.index+split[0].length);
 if(has('from','to','cc','bcc','reply-to','sender','return-path'))cats.add('Address headers');
 if(has('received','message-id','date','in-reply-to','references'))cats.add('Delivery / routing headers');
 if(has('subject'))cats.add('Subject header');
 if(has('authentication-results','dkim-signature','received-spf','arc-seal'))cats.add('Authentication-result header (not verified)');
 const headerValues=[...(headers.get('content-type')??[]),...(headers.get('content-disposition')??[])].map(o=>o.value).join('\n');
 if(/attachment|filename\s*=|\bname\s*=/i.test(headerValues)||/^Content-Disposition\s*:\s*attachment\b|^Content-Disposition\s*:[^\r\n]*filename\s*=/mi.test(body))cats.add('Attachment indicators');
 if(/\btext\/html\b/i.test(headerValues)||/^Content-Type\s*:\s*text\/html\b/mi.test(body))cats.add('HTML content indicator');
 if(/https?:\/\//i.test(body))cats.add('Remote URL indicator');
 if(/\bmultipart\//i.test(headerValues))cats.add('Multipart indicator');
 if(has('content-transfer-encoding')||/^Content-Transfer-Encoding:/mi.test(body))cats.add('Transfer-encoding indicator (not decoded)');
 return {headerCount:lines.filter(x=>!/^\s/.test(x)).length,categories:[...cats].sort(),limitations:'Header and raw-text indicators only. MIME parts, encodings, attachments, authentication and remote resources are not decoded, opened, fetched or verified.'};
}
export function reviewedHtml(title,text,lang='en'){
 title=bounded(title,200);text=bounded(text);if(!['en','hi','und'].includes(lang))throw Error('Unsupported language label.');
 const paragraphs=text.replace(/\r\n/g,'\n').split(/\n{2,}/).map(p=>'<p>'+esc(p)+'</p>').join('\n');
 return '<!DOCTYPE html>\n<html lang="'+lang+'"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'"><title>'+esc(title||'Reviewed text')+'</title><style>body{font-family:system-ui,sans-serif;line-height:1.7;margin:2rem auto;max-width:70ch;padding:0 1rem;color:#172b28;background:#fff}p{white-space:pre-wrap;overflow-wrap:anywhere}h1{font-size:1.7rem}</style></head><body><main><h1>'+esc(title||'Reviewed text')+'</h1>\n'+paragraphs+'\n</main></body></html>';
}
