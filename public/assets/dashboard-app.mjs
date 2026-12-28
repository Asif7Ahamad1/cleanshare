import {TOOLS,filterTools} from './dashboard-core.mjs';
const grid=document.getElementById('tool-grid'),search=document.getElementById('tool-search'),filters=document.querySelectorAll('[data-category]');
const labels={image:'IMAGES',pdf:'PDFs',document:'DOCUMENTS',security:'SECURITY',media:'MEDIA',workflow:'WORKFLOWS'};
const glyphs={image:'◇',pdf:'▤',document:'≡',security:'◆',media:'▷',workflow:'↳'};
let category='all';
function render(){
 const rows=filterTools(search.value,category);grid.replaceChildren();
 for(const t of rows){
  const a=document.createElement('a');a.className='tool-card';a.href=t.href;
  const head=document.createElement('div'),icon=document.createElement('span'),label=document.createElement('span'),h=document.createElement('h3'),p=document.createElement('p'),arrow=document.createElement('span');
  head.className='tool-card-head';icon.className='tool-card-icon';icon.ariaHidden='true';icon.textContent=glyphs[t.category];label.className='tool-card-label';label.textContent=labels[t.category];
  h.textContent=t.title;p.textContent=t.desc;arrow.className='tool-card-arrow';arrow.textContent='Open workspace ↗'; head.append(icon,label);a.append(head,h,p,arrow);grid.append(a);
 }
 document.getElementById('tool-count').textContent=rows.length+' workspace'+(rows.length===1?'':'s')+' available';document.getElementById('no-tools').hidden=rows.length!==0;
}
for(const b of filters)b.onclick=()=>{category=b.dataset.category;for(const x of filters)x.setAttribute('aria-pressed',String(x===b));render();};
search.oninput=render;render();
