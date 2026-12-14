export interface Point { x: number; y: number; pressure: number }
export interface Stroke { id: string; tool: 'marker' | 'highlighter'; color: string; width: number; opacity?: number; points: Point[] }
export interface Camera { x: number; y: number; zoom: number }
export interface BoardDocument { version: 1; name: string; strokes: Stroke[]; camera: Camera }
export interface BoardItem { id: string; name: string; groupId: string | null; updated: number; thumbnail?: string }
export interface Group { id: string; name: string }
export interface PdfItem { id: string; name: string; page: number; pages: number; updated: number }
export interface Workspace {
  version: 1;
  boards: BoardItem[];
  groups: Group[];
  pdfs: PdfItem[];
  lastBoard: string | null;
  lastPdf: string | null;
}

export type Request =
  | { type: 'workspace' }
  | { type: 'board-new' }
  | { type: 'board-open' | 'board-copy' | 'board-delete' | 'pdf-open' | 'pdf-delete' | 'group-delete'; id: string }
  | { type: 'board-save'; id: string; board: BoardDocument; thumbnail?: string }
  | { type: 'board-move'; id: string; groupId: string | null }
  | { type: 'group-new'; name: string }
  | { type: 'board-rename' | 'pdf-rename' | 'group-rename'; id: string; name: string }
  | { type: 'pdf-position'; id: string; page: number; pages: number };

export interface Result { workspace: Workspace; id?: string; board?: BoardDocument; bytes?: Uint8Array }
export type FileDialog = { type: 'board-import' | 'pdf-add' } | { type: 'board-export'; id: string };
export interface WindowState { maximized: boolean }
export type WindowAction = 'minimize' | 'toggle-maximize' | 'close';

export interface Preferences {
  clock: '12' | '24'; theme: 'light' | 'dark' | 'system'; motion: 'full' | 'reduced';
  paper: 'plain' | 'dots' | 'grid'; marker: number; opacity: number; eraser: number;
}
export const defaults: Preferences = { clock: '24', theme: 'system', motion: 'full', paper: 'dots', marker: 3, opacity: 35, eraser: 30 };
export interface DraftsDesktop {
  preferences(next?: Preferences): Promise<{prefs: Preferences; folder: string; version: string}>;
  openFolder(): Promise<void>;
  preview(id: string, png?: string): Promise<string | Uint8Array | null>;
  controlWindow(action: WindowAction): void;
  getWindowState(): Promise<WindowState>;
  onWindowState(listener: (state: WindowState) => void): () => void;
  workspace(request: Request): Promise<Result>;
  fileDialog(request: FileDialog): Promise<Result | null>;
  addDroppedPdfs(files: File[]): Promise<Result | null>;
  onFlush(listener: () => Promise<boolean>): () => void;
}
