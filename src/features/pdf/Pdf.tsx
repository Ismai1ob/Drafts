import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { FileText, ChevronLeft, ChevronRight, Search, X } from 'lucide-react';
import { getDocument, GlobalWorkerOptions, PasswordResponses, TextLayer } from 'pdfjs-dist';
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import worker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { Button } from '../../components/Button';
import { initializePdf, setZoom, showPage, usePdfState } from '../../store/pdf';
import { flushWorkspace, dropPdfs, fileDialog, queuePdfPage, request, useWorkspace } from '../../store/workspace';
import styles from './Pdf.module.css';

GlobalWorkerOptions.workerSrc = new URL(worker, document.baseURI).href;
const assets = new URL('./pdfjs/', document.baseURI);
interface Size { width: number; height: number }
interface PasswordRequest { retry: boolean; provide: (password: string) => void }

function VirtualPage({ pdf, page, scale, angle, estimate, container, miniature = false, highlight = '', current = false }:
  { pdf: PDFDocumentProxy; page: number; scale: number; angle: number; estimate: Size;
    container: HTMLElement | null; miniature?: boolean; highlight?: string; current?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const drawing = useRef<HTMLCanvasElement>(null);
  const text = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [intrinsic, setIntrinsic] = useState<Size | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!container || !ref.current) return;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), {
      root: container, rootMargin: miniature ? '200px 0px' : '650px 0px',
    });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [container, miniature]);

  const base = intrinsic ?? estimate;
  const size = angle % 180 === 0 ? base : { width: base.height, height: base.width };
  const actualScale = miniature ? Math.min(105 / size.width, 126 / size.height) : scale;

  useEffect(() => {
    if (!visible || !drawing.current) return;
    const canvas = drawing.current;
    const layer = text.current;
    let active = true;
    let paint: RenderTask | undefined;
    let textLayer: TextLayer | undefined;
    const draw = async () => {
      const source = await pdf.getPage(page);
      if (!active) return;
      const normal = source.getViewport({ scale: 1 });
      setIntrinsic(prev => prev?.width === normal.width && prev.height === normal.height ? prev : { width: normal.width, height: normal.height });
      const rotation = (source.rotate + angle + 360) % 360;
      const w = angle % 180 === 0 ? normal.width : normal.height;
      const h = angle % 180 === 0 ? normal.height : normal.width;
      const viewport = source.getViewport({ scale: miniature ? Math.min(105 / w, 126 / h) : scale, rotation });
      const density = Math.min(window.devicePixelRatio || 1, Math.sqrt(12_000_000 / (viewport.width * viewport.height)));
      canvas.width = Math.max(1, Math.ceil(viewport.width * density));
      canvas.height = Math.max(1, Math.ceil(viewport.height * density));
      paint = source.render({ canvas, viewport, transform: [density, 0, 0, density, 0, 0] });
      const tasks = [paint.promise];
      if (layer) {
        layer.replaceChildren();
        layer.style.setProperty('--total-scale-factor', String(viewport.scale * viewport.userUnit));
        textLayer = new TextLayer({ textContentSource: source.streamTextContent(), container: layer, viewport });
        tasks.push(textLayer.render());
      }
      await Promise.all(tasks);
      if (active) setFailed(false);
    };
    void draw().catch(() => { if (active) setFailed(true); });
    return () => { active = false; paint?.cancel(); textLayer?.cancel(); };
  }, [pdf, page, visible, angle, scale, miniature]);

  useEffect(() => {
    const layer = text.current;
    if (!layer || !visible) return;
    const update = () => {
      const spans = layer.querySelectorAll('span[role="presentation"]');
      spans.forEach(span => {
        const match = highlight && span.textContent?.toLocaleLowerCase().includes(highlight);
        span.classList.toggle(styles.match, Boolean(match));
      });
    };
    const observer = new MutationObserver(update);
    observer.observe(layer, { childList: true, subtree: true });
    update();
    return () => observer.disconnect();
  }, [highlight, visible]);

  const sizeStyle = { width: size.width * actualScale, height: size.height * actualScale } as CSSProperties;
  return <div ref={ref} className={miniature ? styles.miniPage : styles.page} style={sizeStyle}
    data-pdf-page={miniature ? undefined : page} aria-label={miniature ? undefined : 'Page ' + page}>
    {visible && <><canvas ref={drawing} aria-hidden="true" />
      {!miniature && <div ref={text} className={styles.textLayer} />}
      {failed && !miniature && <span className={styles.pageError}>Could not render page {page}.</span>}
    </>}
    {miniature && current && <span className={styles.currentIndicator} />}
  </div>;
}

function SearchStrip({ pdf, setHighlight }: { pdf: PDFDocumentProxy; setHighlight: (query: string) => void }) {
  const [query, setQuery] = useState('');
  const [pages, setPages] = useState<number[]>([]);
  const [pending, setPending] = useState(false);
  const [index, setIndex] = useState(0);
  const [searched, setSearched] = useState(false);
  const sequence = useRef(0);
  const pageText = useRef(new Map<number, string>());

  useEffect(() => () => { sequence.current++; setHighlight(''); }, [setHighlight]);

  async function find() {
    const term = query.trim().toLocaleLowerCase();
    const token = ++sequence.current;
    setPages([]); setIndex(0); setSearched(Boolean(term)); setHighlight(term);
    if (!term) { setPending(false); return; }
    setPending(true);
    const matches: number[] = [];
    for (let number = 1; number <= pdf.numPages; number++) {
      if (token !== sequence.current) return;
      try {
        let content = pageText.current.get(number);
        if (content === undefined) {
          const page = await pdf.getPage(number);
          const text = await page.getTextContent();
          content = text.items.map(item => 'str' in item ? item.str : '').join(' ').toLocaleLowerCase();
          pageText.current.set(number, content);
        }
        if (!content.includes(term) || token !== sequence.current) continue;
        matches.push(number);
        if (matches.length === 1) {
          setPages([number]);
          showPage(number);
        }
      } catch {
        if (token !== sequence.current) return;
      }
    }
    if (token === sequence.current) { setPages(matches); setPending(false); }
  }

  function change(direction: number) {
    if (!pages.length) return;
    const next = (index + direction + pages.length) % pages.length;
    setIndex(next);
    showPage(pages[next]);
  }

  return <form className={styles.search} onSubmit={event => { event.preventDefault(); void find(); }}>
    <Search size={15} aria-hidden="true" /><input autoFocus aria-label="Search text" value={query} onChange={event => setQuery(event.currentTarget.value)} placeholder="Find in document" />
    <Button type="submit" disabled={!query.trim()}>Find</Button>
    <span role="status">{pending ? 'Searching…' : pages.length ? (index + 1) + ' / ' + pages.length + ' pages' : searched ? 'No matches' : ''}</span>
    <Button variant="icon" disabled={pages.length < 2} title="Previous match" aria-label="Previous match" onClick={() => change(-1)}><ChevronLeft /></Button>
    <Button variant="icon" disabled={pages.length < 2} title="Next match" aria-label="Next match" onClick={() => change(1)}><ChevronRight /></Button>
    <Button variant="icon" aria-label="Close search" onClick={() => usePdfState.setState({ search: false })}><X /></Button>
  </form>;
}

function Reader({ pdf, id, estimate }: { pdf: PDFDocumentProxy; id: string; estimate: Size }) {
  const [scroll, setScroll] = useState<HTMLDivElement | null>(null);
  const [sidebar, setSidebar] = useState<HTMLElement | null>(null);
  const [area, setArea] = useState({ width: 800, height: 600 });
  const [highlight, setHighlight] = useState('');
  const { zoom, fit, angle, page, jump, thumbnails, search } = usePdfState();
  const anchor = useRef<{page:number; x:number; y:number; px:number; py:number} | null>(null);
  useEffect(() => {
    function keys(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase()==='f') {
        e.preventDefault();
        usePdfState.setState({search:true});
        document.querySelector<HTMLInputElement>('input[aria-label="Search text"]')?.select();
      } else if (e.key==='Escape') usePdfState.setState({search:false});
      else if (!(e.target instanceof HTMLInputElement) && ['PageUp','PageDown'].includes(e.key)) {
        e.preventDefault();
        showPage(usePdfState.getState().page + (e.key==='PageDown'?1:-1));
      }
    }
    window.addEventListener('keydown',keys);
    return ()=>window.removeEventListener('keydown',keys);
  },[]);
  useEffect(()=>{if(!search)setHighlight('')},[search]);
  useEffect(()=>{
    const active=sidebar?.querySelector<HTMLElement>('[aria-current="page"]');
    if(active) active.scrollIntoView({block:'nearest'});
  },[sidebar,page]);
  const suppressScroll = useRef(false);
  const requestFrame = useRef(0);
  const calculatedWidth = angle % 180 ? estimate.height : estimate.width;
  const calculatedHeight = angle % 180 ? estimate.width : estimate.height;
  const fitWidth = (area.width - 80) / calculatedWidth;
  const fitPage = Math.min(fitWidth, (area.height - 64) / calculatedHeight);
  const scale = fit ? Math.min(Math.max(fit === 'width' ? fitWidth : fitPage, .5), 4) : zoom;

  useEffect(() => {
    if (!scroll) return;
    const resize = () => setArea({ width: scroll.clientWidth, height: scroll.clientHeight });
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(scroll);
    const wheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const target = (event.target as Element).closest<HTMLElement>('[data-pdf-page]') ??
        scroll.querySelector<HTMLElement>('[data-pdf-page="' + usePdfState.getState().page + '"]');
      if (target) {
        const rect = target.getBoundingClientRect();
        const frame = scroll.getBoundingClientRect();
        const z = usePdfState.getState().zoom;
        anchor.current = (z >= 4 && event.deltaY <= 0) || (z <= .5 && event.deltaY >= 0) ? null : {
          page:Number(target.dataset.pdfPage), x:(event.clientX-rect.left)/rect.width,
          y:(event.clientY-rect.top)/rect.height, px:event.clientX-frame.left, py:event.clientY-frame.top
        };
      }
      setZoom(usePdfState.getState().zoom * Math.exp(-event.deltaY * (event.deltaMode ? .04 : .0025)));
    };
    scroll.addEventListener('wheel', wheel, { passive: false });
    return () => { observer.disconnect(); scroll.removeEventListener('wheel', wheel); };
  }, [scroll]);

  useLayoutEffect(() => { if (fit && Math.abs(zoom - scale) > .0001) usePdfState.setState({ zoom: scale }); }, [fit, scale, zoom]);

  useLayoutEffect(() => {
    if (!scroll) return;
    const target = scroll.querySelector<HTMLElement>('[data-pdf-page="' + usePdfState.getState().page + '"]');
    if (!target) return;
    suppressScroll.current = true;
    const focus = anchor.current;
    anchor.current = null;
    const tile = focus && scroll.querySelector<HTMLElement>('[data-pdf-page="' + focus.page + '"]');
    if (tile && focus) {
      scroll.scrollTop = tile.offsetTop + tile.offsetHeight * focus.y - focus.py;
      scroll.scrollLeft = tile.offsetLeft + tile.offsetWidth * focus.x - focus.px;
    } else {
      scroll.scrollTop = Math.max(0, target.offsetTop - 13);
      scroll.scrollLeft = Math.max(0, (scroll.scrollWidth-scroll.clientWidth)/2);
    }
    let second = 0;
    const first = requestAnimationFrame(() => { second = requestAnimationFrame(() => { suppressScroll.current = false; }); });
    return () => { cancelAnimationFrame(first); cancelAnimationFrame(second); };
  }, [scroll, scale, angle, jump]);

  useEffect(() => {
    queuePdfPage(id, page, pdf.numPages);
  }, [id, page, pdf.numPages]);

  useEffect(() => () => cancelAnimationFrame(requestFrame.current), []);

  function onScroll(element: HTMLDivElement) {
    if (suppressScroll.current || requestFrame.current) return;
    requestFrame.current = requestAnimationFrame(() => {
      requestFrame.current = 0;
      if (suppressScroll.current) return;
      const viewCenter = element.scrollTop + Math.min(element.clientHeight * .4, 260);
      const pages = element.querySelectorAll<HTMLElement>('[data-pdf-page]');
      let low = 0, high = pages.length - 1;
      while (low < high) {
        const mid = (low + high) >>> 1;
        if (pages[mid].offsetTop + pages[mid].offsetHeight < viewCenter) low = mid + 1;
        else high = mid;
      }
      const active = low + 1;
      if (active !== usePdfState.getState().page) usePdfState.setState({ page: active });
    });
  }

  const pages = Array.from({ length: pdf.numPages }, (_, i) => i + 1);
  return <div className={styles.reader}>
    {search && <SearchStrip pdf={pdf} setHighlight={setHighlight} />}
    <div className={styles.body}>
      {thumbnails && <aside ref={setSidebar} className={styles.thumbs} aria-label="Page thumbnails">
        {pages.map(index => <button type="button" key={index} aria-label={'Go to page ' + index}
          aria-current={index === page ? 'page' : undefined} onClick={() => showPage(index)}>
          <VirtualPage pdf={pdf} page={index} scale={1} angle={angle} estimate={estimate} container={sidebar}
            miniature current={index === page} /><span>{index}</span>
        </button>)}
      </aside>}
      <div ref={setScroll} className={styles.scroller} onScroll={event => onScroll(event.currentTarget)} aria-label="PDF pages">
        <div className={styles.pages}>
          {pages.map(index => <VirtualPage key={index} pdf={pdf} page={index} scale={scale} angle={angle}
            estimate={estimate} container={scroll} highlight={highlight} />)}
        </div>
      </div>
    </div>
  </div>;
}

function Document({ id, name }: { id: string; name: string }) {
  const [doc, setDoc] = useState<{ pdf: PDFDocumentProxy; size: Size } | null>(null);
  const [error, setError] = useState('');
  const [password, setPassword] = useState<PasswordRequest | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const task = useRef<PDFDocumentLoadingTask | null>(null);

  useEffect(() => {
    let active = true;
    initializePdf();
    const start = async () => {
      await flushWorkspace();
      if(!active) return;
      const result = await request({ type: 'pdf-open', id });
      if (!active) return;
      if (!result.bytes) throw new Error('This PDF could not be loaded.');
      const loading = getDocument({
        data: result.bytes,
        cMapUrl: new URL('cmaps/', assets).href, cMapPacked: true,
        wasmUrl: new URL('wasm/', assets).href, standardFontDataUrl: new URL('standard_fonts/', assets).href,
        iccUrl: new URL('iccs/', assets).href, isEvalSupported: false,
      });
      task.current = loading;
      loading.onPassword = (provide: (password: string) => void, reason: number) => {
        if (active) setPassword({ provide, retry: reason === PasswordResponses.INCORRECT_PASSWORD });
      };
      const pdf = await loading.promise;
      const first = (await pdf.getPage(1)).getViewport({ scale: 1 });
      if (!active) return;
      initializePdf(result.workspace.pdfs.find(item => item.id === id)?.page ?? 1, pdf.numPages);
      setDoc({ pdf, size: { width: first.width, height: first.height } });
    };
    void start().catch(() => {
      if (active) setError(current => current || 'This PDF is damaged or could not be opened.');
    });
    return () => { active = false; void task.current?.destroy().catch(() => {}); task.current = null; };
  }, [id]);

  useEffect(() => {
    if (password && !dialog.current?.open) dialog.current?.showModal();
    else if (!password && dialog.current?.open) dialog.current.close();
  }, [password]);

  function cancelPassword() {
    setPassword(null);
    setError('Opening this password-protected PDF was canceled.');
    void task.current?.destroy().catch(() => {});
  }

  return <>
    <h1 id="pdf-heading" className={styles.hidden}>{name}</h1>
    {doc ? <Reader pdf={doc.pdf} id={id} estimate={doc.size} /> :
      <div className={styles.empty}><div><FileText size={26} /><h2>{name}</h2>
        <p>{error || 'Opening PDF…'}</p>
        {error && <Button onClick={() => void fileDialog({ type: 'pdf-add' })}>Open another PDF</Button>}
      </div></div>}
    <dialog ref={dialog} className={styles.password} aria-labelledby="pdf-password-title" onCancel={event => {
      event.preventDefault(); cancelPassword();
    }}>
      {password && <form onSubmit={event => {
        event.preventDefault();
        const value = new FormData(event.currentTarget).get('password');
        if (typeof value === 'string') { setPassword(null); password.provide(value); }
      }}>
        <h2 id="pdf-password-title">Enter the PDF password</h2>
        <p>{password.retry ? 'That password did not work. Try again.' : name}</p>
        <input type="password" name="password" aria-label="PDF password" required autoFocus />
        <div><Button onClick={cancelPassword}>Cancel</Button><Button type="submit" variant="primary">Unlock PDF</Button></div>
      </form>}
    </dialog>
  </>;
}

export function Pdf() {
  const pdf = useWorkspace(state => state.library.pdfs.find(item => item.id === state.pdfId));
  useEffect(() => { if (!pdf) initializePdf(); }, [pdf]);
  if (pdf) return <Document key={pdf.id} id={pdf.id} name={pdf.name} />;
  return <section className={styles.empty} onDragOver={event => {
    if (event.dataTransfer.types.includes('Files')) event.preventDefault();
  }} onDrop={event => { event.preventDefault(); void dropPdfs(Array.from(event.dataTransfer.files), true); }}>
    <div><FileText size={30} /><h1 id="pdf-heading">Open a PDF</h1><p>Choose a file or drop it here.</p>
      <Button variant="primary" onClick={() => void fileDialog({ type: 'pdf-add' })}>Open PDF</Button>
    </div>
  </section>;
}
