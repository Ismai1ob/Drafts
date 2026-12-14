import { useReducedMotion, useSettings } from '../store/settings';
import { setZoom, showPage, usePdfState } from '../store/pdf';
import { exportSelected, fileDialog, useWorkspace } from '../store/workspace';
import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  CalendarDays, ChevronLeft, ChevronRight, Download, Ellipsis, Eraser, FilePlus2, Hand,
  Highlighter, Minus, PanelLeft, Pen, Plus, PanelsTopLeft, FileText, Redo2, RotateCw, Search, Trash2, Undo2, Upload,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { Screen } from '../store/navigation';
import { origin } from '../features/board/geometry';
import { palettes, useBoard } from '../store/board';
import type { Tool as DrawingTool } from '../store/board';
import { quickFade, spring } from '../styles/motion';
import { Button } from './Button';
import styles from './InteractiveBar.module.css';

interface Tool {
  label: string;
  icon: LucideIcon;
}

const drawTools: Tool[] = [
  { label: 'Marker', icon: Pen }, { label: 'Highlighter', icon: Highlighter },
  { label: 'Eraser', icon: Eraser }, { label: 'Hand', icon: Hand },
];
const filesTools: Tool[] = [
  { label: 'Import board', icon: Upload }, { label: 'Export board', icon: Download }, { label: 'Add PDF', icon: FilePlus2 },
];
const dateFormat = new Intl.DateTimeFormat('en-US', { dateStyle: 'full' });
const shortDateFormat = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium' });
const timeFormat = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });

function DateDisplay({ short = false }: { short?: boolean }) {
  const clock = useSettings(s => s.prefs.clock);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let timeout: ReturnType<typeof setTimeout>;
    const sync = () => {
      clearTimeout(timeout);
      const next = new Date();
      setNow(next);
      timeout = setTimeout(sync, 60_000 - (next.getTime() % 60_000) + 20);
    };
    sync();
    window.addEventListener('focus', sync);
    return () => { clearTimeout(timeout); window.removeEventListener('focus', sync); };
  }, []);

  return (
    <time className={styles.date} dateTime={now.toISOString()}>
      <CalendarDays aria-hidden="true" />
      <span>{(short ? shortDateFormat : dateFormat).format(now)}</span>
      <span className={styles.dateDash} aria-hidden="true">—</span>
      <span className={styles.time}>{clock === '24' ? timeFormat.format(now) : now.toLocaleTimeString('en-US', {hour: 'numeric', minute:'2-digit', hour12:true})}</span>
    </time>
  );
}

function More({ children }: { children: ReactNode }) {
  const details = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const closeOutside = (event: PointerEvent) => {
      if (details.current?.open && event.target instanceof Node && !details.current.contains(event.target)) {
        details.current.open = false;
      }
    };
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, []);

  return (
    <details ref={details} className={styles.more} onKeyDown={(event) => {
      if (event.key === 'Escape' && event.currentTarget.open) {
        event.currentTarget.open = false;
        event.currentTarget.querySelector('summary')?.focus();
      }
    }}>
      <summary title="More controls" aria-label="More controls"><Ellipsis size={18} /></summary>
      <div className={styles.moreOptions} aria-label="Additional controls">
        {children}
      </div>
    </details>
  );
}

function BrushSettings() {
  const tool = useBoard(state => state.tool);
  const colors = useBoard(state => state.colors);
  const sizes = useBoard(state => state.sizes);
  const setColor = useBoard(state => state.setColor);
  const setSize = useBoard(state => state.setSize);
  if (tool === 'hand') return null;
  const sizeLabel = tool === 'marker' ? 'Marker thickness' : tool === 'highlighter' ? 'Highlighter thickness' : 'Eraser size';
  const min = tool === 'marker' ? 1 : 6;
  const max = tool === 'eraser' ? 100 : tool === 'marker' ? 16 : 48;
  return <div className={styles.brushSettings}>
    {tool !== 'eraser' && <div className={styles.swatches} role="group" aria-label={tool + ' colors'}>
      {palettes[tool].map(({ name, color }) => <button
        type="button" key={color} aria-label={name} title={name} aria-pressed={colors[tool] === color}
        style={{ '--swatch': color } as CSSProperties} onClick={() => setColor(tool, color)}
      />)}
    </div>}
    <label className={styles.size}>
      <span>{sizeLabel}</span>
      <input type="range" min={min} max={max} value={sizes[tool]} title={sizeLabel + ' · ' + sizes[tool] + ' px'}
        onChange={event => setSize(tool, Number(event.currentTarget.value))} />
    </label>
  </div>;
}

function BoardActions({ menu = false }: { menu?: boolean }) {
  const canUndo = useBoard(state => state.past.length > 0);
  const canRedo = useBoard(state => state.future.length > 0);
  const hasInk = useBoard(state => state.strokes.length > 0);
  const actions = [
    { label: 'Undo', icon: Undo2, enabled: canUndo, run: useBoard.getState().undo },
    { label: 'Redo', icon: Redo2, enabled: canRedo, run: useBoard.getState().redo },
    { label: 'Clear board', icon: Trash2, enabled: hasInk, run: () => useBoard.getState().requestClear(true) },
  ];
  return actions.map(({ label, icon: Icon, enabled, run }) => <Button
    variant={menu ? 'text' : 'icon'} key={label} disabled={!enabled} aria-label={label} title={label} onClick={event => {
      event.currentTarget.closest('details')?.removeAttribute('open');
      run();
    }}
  ><Icon />{menu && label}</Button>);
}

function BoardBar() {
  const name = useBoard(state => state.name);
  const setName = useBoard(state => state.setName);
  const tool = useBoard(state => state.tool);
  const setTool = useBoard(state => state.setTool);
  const zoom = useBoard(state => state.camera.zoom);

  return <>
    <input className={styles.boardName} aria-label="Board name" value={name} maxLength={80}
      onChange={event => setName(event.currentTarget.value)}
      onBlur={() => setName(useBoard.getState().name.trim() || 'Untitled board')}
      onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }} />
    <span className={styles.divider} />
    <div className={styles.toolCluster} role="group" aria-label="Drawing tools">
      {drawTools.map(({ label, icon: Icon }) => {
        const id = label.toLowerCase() as DrawingTool;
        return <Button
          variant="icon" key={id} aria-label={label} aria-pressed={tool === id}
          title={label === 'Hand' ? 'Hand (hold Space to pan)' : label + ' (' + label[0] + ')'}
          onClick={() => setTool(id)}
        >
          {tool === id && <motion.span className={styles.activeTool} layoutId="active-drawing-tool" transition={spring} />}
          <Icon />
        </Button>;
      })}
    </div>
    <div className={styles.boardExtras}>
      {tool !== 'hand' && <><span className={styles.divider} /><BrushSettings /></>}
      <span className={styles.divider} />
      <BoardActions />
    </div>
    <button type="button" className={styles.zoom}
      aria-label={'Reset view, current zoom ' + Math.round(zoom * 100) + '%'}
      title="Reset view" onClick={() => useBoard.getState().setCamera(origin)}>{Math.round(zoom * 100)}%</button>
    <div className={styles.compact}><More>
      <BrushSettings />
      <BoardActions menu />
    </More></div>
  </>;
}


function PdfBar() {
  const { page, pages, zoom, thumbnails, search, fit } = usePdfState();
  const [entry, setEntry] = useState(String(page));
  useEffect(() => setEntry(String(page)), [page]);
  const commit = () => {
    if (entry.trim()) showPage(Number(entry));
    setEntry(String(usePdfState.getState().page));
  };
  const tools = [
    { label: 'Fit width', icon: PanelLeft, pressed: fit === 'width', run: () => usePdfState.setState({ fit: 'width' }) },
    { label: 'Fit page', icon: FileText, pressed: fit === 'page', run: () => usePdfState.setState({ fit: 'page' }) },
    { label: 'Rotate', icon: RotateCw, run: () => usePdfState.setState(state => ({ angle: (state.angle + 90) % 360 })) },
    { label: 'Search', icon: Search, pressed: search, run: () => usePdfState.setState({ search: !search }) },
  ];
  const extra = (menu = false) => tools.map(({ label, icon: Icon, pressed, run }) => <Button
    variant={menu ? 'text' : 'icon'} key={label} disabled={!pages} aria-pressed={pressed} aria-label={label} title={label}
    onClick={event => { event.currentTarget.closest('details')?.removeAttribute('open'); run(); }}><Icon />{menu && label}</Button>);
  return <>
    <Button variant="icon" aria-label="Open file" title="Open file" onClick={() => void fileDialog({ type: 'pdf-add' })}><FilePlus2 /></Button>
    <Button variant="icon" disabled={!pages} aria-pressed={thumbnails} aria-label="Thumbnails" title="Thumbnails"
      onClick={() => usePdfState.setState({ thumbnails: !thumbnails })}><PanelsTopLeft /></Button>
    <span className={styles.divider} />
    <Button variant="icon" disabled={!pages || page <= 1} aria-label="Previous page" title="Previous page" onClick={() => showPage(page - 1)}><ChevronLeft /></Button>
    <label className={styles.pageNumber}><input aria-label="Page number" disabled={!pages} inputMode="numeric"
      value={pages ? entry : ''} placeholder="–" onChange={event => setEntry(event.currentTarget.value.replace(/[^0-9]/g, '').slice(0, 6))}
      onBlur={commit} onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }} />
      <span>/ {pages || '–'}</span></label>
    <Button variant="icon" disabled={!pages || page >= pages} aria-label="Next page" title="Next page" onClick={() => showPage(page + 1)}><ChevronRight /></Button>
    <span className={styles.divider} />
    <Button variant="icon" disabled={!pages || zoom <= .5} aria-label="Zoom out" title="Zoom out" onClick={() => setZoom(zoom / 1.2)}><Minus /></Button>
    <span className={styles.readout}>{Math.round(zoom * 100)}%</span>
    <Button variant="icon" disabled={!pages || zoom >= 4} aria-label="Zoom in" title="Zoom in" onClick={() => setZoom(zoom * 1.2)}><Plus /></Button>
    <div className={styles.pdfExtras}><span className={styles.divider} />{extra()}</div>
    <div className={styles.compact}><More>{extra(true)}</More></div>
  </>;
}


const barLabels: Record<Screen, string> = {
  home: 'Date and time', board: 'Board controls', pdf: 'PDF controls',
  files: 'Date and file controls', settings: 'Date and time',
};

export function InteractiveBar({ screen }: { screen: Screen }) {
  const reduced = useReducedMotion();
  const busy = useWorkspace(state => state.busy);
  const ready = useWorkspace(state => state.ready);
  const canExport = useWorkspace(state => Boolean(state.exportId ?? state.library.lastBoard));

  return (
    <motion.div
      layout={!reduced}
      transition={{ layout: spring }}
      className={styles.pill}
      style={{ borderRadius: 28 }}
      aria-label="Interactive Bar"
      role="group"
    >
      <AnimatePresence initial={false} mode="popLayout">
        <motion.div
          key={screen}
          role="group"
          aria-label={barLabels[screen]}
          className={styles.content}
          layout={!reduced ? 'position' : false}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, pointerEvents: 'auto' }}
          exit={{ opacity: 0, pointerEvents: 'none' }}
          transition={{ opacity: quickFade, layout: spring }}
        >
          {screen === 'board' ? <BoardBar /> : screen === 'pdf' ? <PdfBar /> : <DateDisplay short={screen === 'files'} />}
          {screen === 'files' && <>
            <span className={styles.divider} />
            {filesTools.map(({ label, icon: Icon }) => (
              <Button variant="text" key={label} aria-label={label} title={label} className={styles.fileAction}
                disabled={busy || !ready || (label === 'Export board' && !canExport)}
                onClick={() => {
                  if (label === 'Export board') exportSelected();
                  else if (label === 'Import board') void fileDialog({ type: 'board-import' });
                  else void fileDialog({ type: 'pdf-add' }, false);
                }}><Icon /><span>{label}</span></Button>
            ))}
          </>}
        </motion.div>
      </AnimatePresence>
    </motion.div>
  );
}
