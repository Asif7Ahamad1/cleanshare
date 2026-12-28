export const TOOLS=Object.freeze([
 {href:'/image-cleaner.html',category:'image',title:'Image privacy cleaner',desc:'Inspect metadata, find possible private details, permanently redact and verify a new image.',tags:'privacy redact crop screenshot OCR GPS metadata masks'},
 {href:'/tools.html',category:'image',title:'Image tools',desc:'Compress to target sizes, resize, compare photos, convert images and create print sheets.',tags:'10 50 100 KB compress converter jpeg png webp compare passport signature form collage'},
 {href:'/pdf.html',category:'pdf',title:'PDF privacy cleaner',desc:'Review and redact each page, then reconstruct and verify a clean PDF.',tags:'privacy redact document OCR clean metadata'},
 {href:'/pdf-tools.html',category:'pdf',title:'PDF toolbox',desc:'Organize, merge, split, compress, mark and prepare pages for printing.',tags:'PDF compress merge split rotate stamp watermark signature page layout'},
 {href:'/compare.html',category:'pdf',title:'Compare PDFs',desc:'Compare corresponding rendered pages and highlight visual differences.',tags:'difference changed compare duplicate'},
 {href:'/pdf-extras.html',category:'pdf',title:'PDF reading & extras',desc:'Extract or review document text and use additional document utilities.',tags:'OCR readable accessibility text searchable bookmark'},
 {href:'/documents.html',category:'document',title:'Document tools',desc:'Extract text locally, create or inspect QR codes, inspect Office metadata and clean CSVs.',tags:'OCR Hindi English QR office excel word spreadsheet csv'},
 {href:'/text-tools.html',category:'document',title:'Text privacy & analysis',desc:'Review private text, check suspicious links, compare text and prepare structured records.',tags:'text redact code credentials link diff table csv field'},
 {href:'/security-tools.html',category:'security',title:'Lock or unlock files',desc:'Protect original bytes with a password, or recover your received CSE file.',tags:'password encrypt decrypt lock unlock AES .cse share'},
 {href:'/protect-photo.html',category:'security',title:'Password-protected PDF',desc:'Create a PDF requiring your password to open in a compatible reader.',tags:'lock password PDF photo AES sharing'},
 {href:'/secure-archive.html',category:'security',title:'Encrypted file package',desc:'Prepare a protected file archive and generate secure passwords.',tags:'ZIP password archive encryption files'},
 {href:'/integrity.html',category:'security',title:'Integrity & privacy audit',desc:'Check hashes, verify file packages, inspect privacy indicators and review release integrity.',tags:'hash SHA256 manifest folder audit backup size release'},
 {href:'/media.html',category:'media',title:'Media privacy',desc:'Local audio and video utilities for removing or covering selected sensitive content.',tags:'audio video mute metadata privacy cover WAV WebM'},
 {href:'/workflow.html',category:'workflow',title:'Workflows & application packages',desc:'Prepare repeatable workflows, rename files and pack selected final documents.',tags:'workflow preset application package rename ZIP'},
 {href:'/dual-share.html',category:'workflow',title:'Two-version sharing',desc:'Pair a redacted public preview with an encrypted original, with separate download choices.',tags:'share password redacted preview private original'},
 {href:'/reports.html',category:'workflow',title:'Readable security reports',desc:'Open supported CleanShare receipts for a reviewable and printable report.',tags:'privacy security receipt report print PDF certificate'}
]);
export function filterTools(query,category='all',items=TOOLS){
 const terms=String(query??'').trim().toLowerCase().split(/\s+/).filter(Boolean);
 return items.filter(t=>(category==='all'||t.category===category)&&terms.every(term=>(t.title+' '+t.desc+' '+t.tags).toLowerCase().includes(term)));
}
