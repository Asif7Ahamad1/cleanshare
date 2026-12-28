export function parsePreset(raw,tool,specs){
 if(!raw||raw.version!==1||raw.tool!==tool||!raw.values||typeof raw.values!=='object'||Array.isArray(raw.values)||Object.keys(raw.values).length<1||Object.keys(raw.values).length>40)throw Error('Unsupported tool settings.');
 const out=Object.create(null);
 for(const [id,value] of Object.entries(raw.values)){
  if(!Object.hasOwn(specs,id))throw Error('Unrecognized setting.');
  const spec=specs[id];
  if(spec.type==='boolean'){if(typeof value!=='boolean')throw Error('Invalid toggle setting.');}
  else if(spec.type==='select'){if(typeof value!=='string'||!spec.options.includes(value))throw Error('Invalid choice.');}
  else if(spec.type==='number'){
   if(typeof value!=='string'||value.length>25||value!==value.trim())throw Error('Invalid numeric setting.');
   if(value===''&&spec.empty){out[id]=value;continue;}
   if(!/^-?(?:\d+|\d*\.\d+)$/.test(value)||!Number.isFinite(Number(value))||Number(value)<spec.min||Number(value)>spec.max)throw Error('Setting outside permitted limits.');
   if(spec.step&&Math.abs((Number(value)-spec.min)/spec.step-Math.round((Number(value)-spec.min)/spec.step))>1e-7)throw Error('Invalid numeric increment.');
  }else throw Error('Unsupported setting type.');
  out[id]=value;
 }
 return {...out};
}
const choices={
 image:['image-format','use-target','target','fixed','quality','image-width','image-height','aspect-lock','crop-fill','crop-x','crop-y','tilt','contrast','form-check','form-format','form-min-kb','form-max-kb','form-min-w','form-max-w','form-min-h','form-max-h','sheet-repeat','sheet-format','tile-width','tile-height','tile-gap','tile-copies','sheet-fill','compare-threshold'],
 pdf:['format','paper','orientation','custom-w','custom-h','nup','target','booklet']
};
function configure(){
 const panel=document.querySelector('[data-tool-preset]');if(!panel)return;const tool=panel.dataset.toolPreset,ids=choices[tool];if(!ids)return;
 const controls=ids.map(id=>document.getElementById(id)).filter(Boolean),specs=Object.create(null);
 for(const el of controls){
  if(el.type==='checkbox')specs[el.id]={type:'boolean'};
  else if(el.tagName==='SELECT')specs[el.id]={type:'select',options:[...el.options].map(o=>o.value)};
  else if(['number','range'].includes(el.type)){const min=el.min===''?0:Number(el.min),max=el.max===''?8192:Number(el.max),step=el.step==='any'?0:Number(el.step||1);specs[el.id]={type:'number',min,max,step,empty:el.type==='number'&&!el.required};}
 }
 const file=panel.querySelector('input[type=file]'),save=panel.querySelector('button'),status=panel.querySelector('[role=status]');
 const msg=(s)=>{status.textContent=s;};
 save.onclick=()=>{
  try{
   const values={};for(const el of controls){if(Object.hasOwn(specs,el.id))values[el.id]=el.type==='checkbox'?el.checked:el.value;}
   const raw={version:1,tool,values};parsePreset(raw,tool,specs);
   const url=URL.createObjectURL(new Blob([JSON.stringify(raw,null,2)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download='cleanshare-'+tool+'-settings.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);msg('Processing settings saved. No file contents or entered text included.');
  }catch(e){msg(e.message);}
 };
 file.onchange=async()=>{const f=file.files[0];file.value='';if(!f)return;
  try{
   if(f.size>16384)throw Error('Settings file too large.');const values=parsePreset(JSON.parse(await f.text()),tool,specs);
   const guard=document.getElementById('target');if(guard?.disabled)throw Error('Wait until current processing has finished.');
   for(const el of controls){if(!Object.hasOwn(values,el.id))continue;if(el.type==='checkbox')el.checked=values[el.id];else el.value=values[el.id];el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));}
   msg('Settings imported. Review the selected values before processing.');
  }catch(e){msg(e.message);}
 };
}
if(typeof document!=='undefined')configure();
