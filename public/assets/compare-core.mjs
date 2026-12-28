export function comparisonPlan(original,revised){
 if(!Array.isArray(original)||!Array.isArray(revised)||original.length<1||revised.length<1||original.length>12||revised.length>12)throw Error('Both documents must contain 1–12 pages.');
 const valid=p=>p&&[p.pointWidth,p.pointHeight].every(x=>Number.isFinite(x)&&x>=1&&x<=10000)&&[p.width,p.height].every(x=>Number.isSafeInteger(x)&&x>=1&&x<=4096)&&p.width*p.height<=1_000_000;
 if(![...original,...revised].every(valid))throw Error('Invalid page comparison bounds.');
 return Array.from({length:Math.max(original.length,revised.length)},(_,i)=>{
  const a=original[i],b=revised[i],matching=a&&b&&Math.abs(a.pointWidth-b.pointWidth)<=.05&&Math.abs(a.pointHeight-b.pointHeight)<=.05&&a.width===b.width&&a.height===b.height;
  return {page:i+1,status:!a?'only revised':!b?'only original':matching?'comparable':'size mismatch'};
 });
}
