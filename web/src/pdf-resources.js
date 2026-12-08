import { t } from './i18n.js';

// PDF.js may turn a rejected CMap fetch into an empty font for the lifetime
// of the document. Retry before returning control to the PDF worker.
const inFlight = new Map();

async function readPDFResource(url) {
  let failure;
  for (let attempt=0; attempt<3; attempt++) {
    if (attempt) await new Promise(resolve=>setTimeout(resolve,attempt===1?90:300));
    try {
      const response=await fetch(url,{cache:attempt?'reload':'default',credentials:'same-origin'});
      if (!response.ok || response.headers.get('content-type')?.includes('text/html')) throw new Error('HTTP '+response.status);
      const bytes=new Uint8Array(await response.arrayBuffer());
      const length=Number(response.headers.get('content-length')) || 0;
      if (!bytes.length || (length && !response.headers.get('content-encoding') && length!==bytes.length)) throw new Error('Incomplete response');
      return bytes;
    } catch (error) { failure=error; }
  }
  throw failure;
}

export function pdfResourceOptions(onFailure) {
  return {
    cMapUrl:'/cmaps/',cMapPacked:true,standardFontDataUrl:'/standard_fonts/',wasmUrl:'/wasm/',useWorkerFetch:false,
    BinaryDataFactory: class {
      constructor(paths) { this.paths=paths; this.reported=false; }
      async fetch({kind,filename}) {
        if (!['cMapUrl','standardFontDataUrl','wasmUrl'].includes(kind) || !/^[A-Za-z0-9][A-Za-z0-9._+-]*$/.test(filename)) throw new Error('Invalid PDF resource');
        const url=new URL(this.paths[kind]+filename,location.href);
        if (url.origin!==location.origin) throw new Error('Invalid PDF resource origin');
        const key=url.href;
        let pending=inFlight.get(key);
        if (!pending) {
          pending=readPDFResource(key).finally(()=>{if(inFlight.get(key)===pending)inFlight.delete(key);});
          inFlight.set(key,pending);
        }
        try { return (await pending).slice(); }
        catch (error) {
          if (!this.reported) {
            this.reported=true;
            onFailure?.(new Error(t('PDF の文字や画像に必要な {file} を読み込めませんでした。',{file:filename})));
          }
          throw error;
        }
      }
    },
  };
}
