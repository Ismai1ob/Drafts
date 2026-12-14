import { useEffect, useRef, useState } from 'react';
import { FileText } from 'lucide-react';

let queue = Promise.resolve();
async function load(id:string){
  const bytes=await window.draftsDesktop.preview(id);
  if (!bytes || typeof bytes==='string') return bytes;
  const {getDocument,GlobalWorkerOptions}=await import('pdfjs-dist');
  const {default:worker}=await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  GlobalWorkerOptions.workerSrc=new URL(worker,document.baseURI).href;
  const assets=new URL('./pdfjs/',document.baseURI);
  const task=getDocument({data:bytes,isEvalSupported:false,cMapPacked:true,
    cMapUrl:new URL('cmaps/',assets).href,standardFontDataUrl:new URL('standard_fonts/',assets).href,
    wasmUrl:new URL('wasm/',assets).href,iccUrl:new URL('iccs/',assets).href});
  try {
    const pdf=await task.promise;
    const page=await pdf.getPage(1);
    const original=page.getViewport({scale:1});
    const viewport=page.getViewport({scale:Math.min(340/original.width,460/original.height)});
    const canvas=document.createElement('canvas');
    canvas.width=Math.ceil(viewport.width);
    canvas.height=Math.ceil(viewport.height);
    await page.render({canvas,viewport}).promise;
    const png=canvas.toDataURL('image/png');
    await window.draftsDesktop.preview(id,png).catch(()=>{});
    return png;
  } finally {await task.destroy();}
}

export function Cover({id}:{id:string}){
  const ref=useRef<HTMLSpanElement>(null);
  const [src,setSrc]=useState<string|null>(null);
  useEffect(()=>{
    let active=true;
    const observer=new IntersectionObserver(([entry])=>{
      if (!entry.isIntersecting) return;
      observer.disconnect();
      queue=queue.then(async()=>{
        if (!active) return;
        const image=await load(id);
        if(active) setSrc(image);
      }).catch(()=>{ /* Keep a document icon for locked or damaged documents. */ });
    },{rootMargin:'120px'});
    observer.observe(ref.current!);
    return ()=>{active=false;observer.disconnect()};
  },[id]);
  return <span className="pdf-cover" ref={ref}>{src ? <img draggable={false} src={src} alt=""/> : <FileText/>}</span>;
}
