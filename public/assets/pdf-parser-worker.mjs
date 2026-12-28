// Never forward document-derived warning strings; block export if the engine warns.
const report=()=>self.postMessage({cleansharePdfWarning:true});console.warn=report;console.error=report;
await import('./pdfjs/pdf.worker.mjs');
