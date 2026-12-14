import { loadSettings, flushSettings, useSettings } from './settings';
import { create } from 'zustand';
import type { BoardDocument, FileDialog, Request, Result, Workspace } from '../../electron/contracts';
import { boundsOf, drawStroke } from '../features/board/geometry';
import { useBoard } from './board';
import { useNavigation } from './navigation';

interface WorkspaceState {
  library: Workspace;
  ready: boolean;
  busy: boolean;
  boardId: string | null;
  pdfId: string | null;
  exportId: string | null;
  notice: string;
}

const empty: Workspace = { version: 1, boards: [], groups: [], pdfs: [], lastBoard: null, lastPdf: null };
export const useWorkspace = create<WorkspaceState>(() => ({
  library: empty, ready: false, busy: false, boardId: null, pdfId: null, exportId: null, notice: '',
}));

export function report(error: unknown) {
  const text = error instanceof Error ? error.message : String(error);
  useWorkspace.setState({ notice: text.replace(/^Error invoking remote method '[^']+': Error: /, '') });
}

function update(result: Result) { useWorkspace.setState({ library: result.workspace }); }

export async function request(change: Request) {
  const result = await window.draftsDesktop.workspace(change);
  update(result);
  return result;
}

function thumbnail(board: BoardDocument) {
  const width = 400, height = 220;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fafaf8';
  ctx.fillRect(0, 0, width, height);
  if (board.strokes.length) {
    const rect = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
    for (const stroke of board.strokes) {
      const box = boundsOf(stroke);
      rect.left = Math.min(rect.left, box.left); rect.top = Math.min(rect.top, box.top);
      rect.right = Math.max(rect.right, box.right); rect.bottom = Math.max(rect.bottom, box.bottom);
    }
    const zoom = Math.min((width - 24) / (rect.right - rect.left), (height - 24) / (rect.bottom - rect.top), 2);
    ctx.setTransform(zoom, 0, 0, zoom, width / 2 - zoom * (rect.left + rect.right) / 2, height / 2 - zoom * (rect.top + rect.bottom) / 2);
    for (const tool of ['highlighter', 'marker']) {
      for (const stroke of board.strokes) if (stroke.tool === tool) drawStroke(ctx, stroke, false);
    }
  }
  const image = canvas.toDataURL('image/png');
  return image.length > 300000 ? undefined : image;
}

const boardWrites = new Map<string, BoardDocument>();
const pdfWrites = new Map<string, { page: number; pages: number }>();
const thumbnails = new WeakMap<BoardDocument['strokes'], string>();
let timer: ReturnType<typeof setTimeout> | undefined;
let saving: Promise<boolean> | undefined;
let switching = false;

function schedule() {
  clearTimeout(timer);
  timer = setTimeout(() => { void flushWorkspace(); }, 800);
}

export function queuePdfPage(id: string, page: number, pages: number) {
  pdfWrites.set(id, { page, pages });
  schedule();
}

export function flushWorkspace(): Promise<boolean> {
  clearTimeout(timer);
  if (saving) return saving;
  saving = (async () => {
    try {
      while (boardWrites.size || pdfWrites.size) {
        for (const [id, board] of [...boardWrites]) {
          let image = thumbnails.get(board.strokes);
          if (!image) {
            image = thumbnail(board);
            if (image) thumbnails.set(board.strokes, image);
          }
          await request({ type: 'board-save', id, board, thumbnail: image });
          if (boardWrites.get(id) === board) boardWrites.delete(id);
        }
        for (const [id, pos] of [...pdfWrites]) {
          await request({ type: 'pdf-position', id, ...pos });
          if (pdfWrites.get(id) === pos) pdfWrites.delete(id);
        }
      }
      return true;
    } catch (error) {
      report(error);
      return false;
    }
  })().finally(() => { saving = undefined; });
  return saving;
}

let initial: Promise<void> | undefined;
export function startWorkspace() {
  initial ??= Promise.all([request({ type: 'workspace' }), loadSettings().catch(report)]).then(() => { useWorkspace.setState({ ready: true }); }).catch(report);
  const offNavigation = useNavigation.subscribe((state, prev) => {
    if (state.screen !== prev.screen && ['board','pdf'].includes(prev.screen)) void flushWorkspace();
  });
  const removeFlush = window.draftsDesktop.onFlush(async () => (await Promise.all([flushWorkspace(), flushSettings()])).every(Boolean));
  const unsubscribe = useBoard.subscribe((state, previous) => {
    const id = useWorkspace.getState().boardId;
    if (!id || switching || (state.strokes === previous.strokes && state.camera === previous.camera && state.name === previous.name)) return;
    boardWrites.set(id, { version: 1, name: state.name.trim() || 'Untitled board', strokes: state.strokes, camera: state.camera });
    schedule();
  });
  return () => { removeFlush(); unsubscribe(); offNavigation(); };
}

async function perform<T>(work: () => Promise<T>) {
  if (useWorkspace.getState().busy) return;
  useWorkspace.setState({ busy: true, notice: '' });
  try {
    if (!await flushWorkspace()) return;
    return await work();
  } catch (error) { report(error); }
  finally { useWorkspace.setState({ busy: false }); }
}

function activateBoard(result: Result) {
  if (!result.id || !result.board) return;
  switching = true;
  useWorkspace.setState({ boardId: result.id, exportId: result.id });
  useBoard.getState().load(result.board);
  switching = false;
  if (result.board.strokes.length && !result.workspace.boards.find(item => item.id === result.id)?.thumbnail) {
    boardWrites.set(result.id, result.board);
    schedule();
  }
  useNavigation.getState().go('board');
}

export function openBoard(id?: string, create = false) {
  return perform(async () => {
    const { library, boardId } = useWorkspace.getState();
    const target = create ? null : id ?? library.lastBoard;
    if (!target) {
      const {prefs} = useSettings.getState();
      useBoard.getState().setSize('marker',prefs.marker);
      useBoard.getState().setSize('eraser',prefs.eraser);
      useBoard.getState().setTool('marker');
    }
    if (target && target === boardId) {
      useNavigation.getState().go('board');
      return;
    }
    activateBoard(await request(target ? { type: 'board-open', id: target } : { type: 'board-new' }));
  });
}

export function openPdf(id?: string) {
  const { library } = useWorkspace.getState();
  useWorkspace.setState({ pdfId: id ?? library.lastPdf });
  useNavigation.getState().go('pdf');
}

export function fileDialog(action: FileDialog, open = true) {
  return perform(async () => {
    const result = await window.draftsDesktop.fileDialog(action);
    if (!result) return;
    update(result);
    if (action.type === 'board-import' && open) activateBoard(result);
    if (action.type === 'pdf-add' && open && result.id) openPdf(result.id);
    if (action.type === 'board-export') useWorkspace.setState({ notice: 'Board exported.' });
  });
}

export function dropPdfs(files: File[], open = false) {
  return perform(async () => {
    const pdfs = files.filter(file => file.name.toLowerCase().endsWith('.pdf'));
    if (!pdfs.length) throw new Error('Drop a PDF file here.');
    const result = await window.draftsDesktop.addDroppedPdfs(pdfs);
    if (!result) return;
    update(result);
    if (open && result.id) openPdf(result.id);
  });
}

export function editLibrary(change: Request) {
  return perform(async () => {
    const result = await request(change);
    const { boardId, pdfId, exportId } = useWorkspace.getState();
    if (change.type === 'board-delete') {
      if (boardId === change.id) useWorkspace.setState({ boardId: null });
      if (exportId === change.id) useWorkspace.setState({ exportId: null });
    }
    if (change.type === 'board-rename' && boardId === change.id) {
      switching = true;
      useBoard.getState().setName(change.name.trim());
      switching = false;
    }
    if (change.type === 'pdf-delete' && pdfId === change.id) useWorkspace.setState({ pdfId: null });
    return result;
  });
}

export function exportSelected() {
  const { exportId, library } = useWorkspace.getState();
  const id = exportId ?? library.lastBoard;
  if (id) void fileDialog({ type: 'board-export', id });
  else report('Select a board to export.');
}
