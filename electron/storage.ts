import { defaults, type Preferences } from './contracts';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { basename, extname, join } from 'node:path';
import type { BoardDocument, Request, Result, Workspace } from './contracts';

const maxBoardBytes = 96 * 1024 * 1024;
const maxPdfBytes = 256 * 1024 * 1024;
const empty = (): Workspace => ({ version: 1, boards: [], groups: [], pdfs: [], lastBoard: null, lastPdf: null });
const newBoard = (): BoardDocument => ({ version: 1, name: 'Untitled board', strokes: [], camera: { x: 0, y: 0, zoom: 1 } });
const isId = (id: string) => typeof id === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id);

function nameOf(name: string) {
  if (typeof name !== 'string' || !name.trim() || name.trim().length > 80) throw new Error('Enter a name between 1 and 80 characters.');
  return name.trim();
}

function finite(value: unknown, min: number, max: number) {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}

export function validateBoard(value: unknown): BoardDocument {
  const b = value as BoardDocument;
  if (!b || b.version !== 1 || !b.camera || !Array.isArray(b.strokes) ||
      !finite(b.camera.x, -1e9, 1e9) || !finite(b.camera.y, -1e9, 1e9) || !finite(b.camera.zoom, .25, 4)) {
    throw new Error('This is not a supported Drafts board.');
  }
  const name = nameOf(b.name);
  let pointCount = 0;
  const ids = new Set<string>();
  for (const s of b.strokes) {
    if (!s || !isId(s.id) || ids.has(s.id) || !['marker', 'highlighter'].includes(s.tool) ||
        typeof s.color !== 'string' || !/^#[\da-f]{6}$/i.test(s.color) || !finite(s.width, 1, 100) ||
        (s.opacity !== undefined && !finite(s.opacity, .1, .8)) ||
        !Array.isArray(s.points) || !s.points.length) throw new Error('This board contains invalid ink data.');
    ids.add(s.id);
    pointCount += s.points.length;
    if (pointCount > 1_000_000 || s.points.some(p => !p || !finite(p.x, -1e9, 1e9) ||
        !finite(p.y, -1e9, 1e9) || !finite(p.pressure, 0, 1))) throw new Error('This board contains invalid or oversized ink data.');
  }
  return { version: 1, name, strokes: b.strokes, camera: b.camera };
}

async function atomic(path: string, contents: string | Uint8Array) {
  const temporary = path + '.' + randomUUID() + '.tmp';
  await writeFile(temporary, contents, { flag: 'wx', flush: true });
  try { await rename(temporary, path); }
  finally { await rm(temporary, { force: true }).catch(() => {}); }
}

export class Storage {
  private external = new Set<string>();
  private async saveThumbnail(id:string, thumbnail?:string) {
    const file = join(this.root,'thumbs',id+'.png');
    if(!thumbnail) {
      this.external.delete(id);
      await rm(file,{force:true}).catch(()=>{});
    } else {
      try {
        await atomic(file,Buffer.from(thumbnail.slice(22),'base64'));
        this.external.add(id);
      } catch { this.external.delete(id); }
    }
  }
  private tail = Promise.resolve();
  private cache?: Workspace;
  constructor(private readonly root: string) {}

  private run<T>(action: () => Promise<T>): Promise<T> {
    const result = this.tail.then(action);
    this.tail = result.then(() => {}, () => {});
    return result;
  }

  preferences(next?: Preferences) {
    return this.run(async () => {
      const path = join(this.root, 'settings.json');
      let p = next;
      if (p === undefined) {
        try { p = JSON.parse(await readFile(path, 'utf8')) as Preferences; }
        catch (error) {
          if (error instanceof SyntaxError || (error as NodeJS.ErrnoException).code === 'ENOENT') return defaults;
          throw error;
        }
      }
      if (!p || !['12', '24'].includes(p.clock) || !['light', 'dark', 'system'].includes(p.theme) ||
          !['full', 'reduced'].includes(p.motion) || !['plain', 'dots', 'grid'].includes(p.paper) ||
          !finite(p.marker, 1, 16) || !finite(p.opacity, 10, 80) || !finite(p.eraser, 6, 100)) {
        if (!next) return defaults;
        throw new Error('Invalid preferences.');
      }
      const {clock, theme, motion, paper, marker, opacity, eraser} = p;
      const prefs = {clock, theme, motion, paper, marker, opacity, eraser};
      if (next) await atomic(path, JSON.stringify(prefs));
      return prefs;
    });
  }

  preview(id: string, png?: string) {
    return this.run(async () => {
      if (!isId(id) || !(await this.read()).pdfs.some(item => item.id === id)) return null;
      const path = join(this.root, 'thumbs', id + '.png');
      if (png !== undefined) {
        if (typeof png !== 'string' || png.length > 950000 || !/^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]+=*$/.test(png)) throw new Error('Invalid preview.');
        await atomic(path, Buffer.from(png.slice(22), 'base64'));
        return null;
      }
      try { return 'data:image/png;base64,' + (await readFile(path)).toString('base64'); }
      catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
      const file = this.path('pdfs', id);
      if ((await stat(file)).size > 48 * 1024 * 1024) return null;
      return new Uint8Array(await readFile(file));
    });
  }

  private get manifest() { return join(this.root, 'library.json'); }

  private path(kind: 'boards' | 'pdfs', id: string) {
    if (!isId(id)) throw new Error('Invalid file ID.');
    return join(this.root, kind, id + (kind === 'boards' ? '.json' : '.pdf'));
  }

  private async read() {
    if (this.cache) return structuredClone(this.cache);
    await Promise.all(['boards', 'pdfs', 'thumbs'].map(name => mkdir(join(this.root, name), { recursive: true })));
    try {
      const state = JSON.parse(await readFile(this.manifest, 'utf8')) as Workspace;
      if (state.version !== 1 || !Array.isArray(state.boards) || !Array.isArray(state.pdfs) ||
          !Array.isArray(state.groups)) throw new Error('The Drafts library is unreadable.');
      for (const item of state.boards) {
        if (!isId(item.id) || item.thumbnail) continue;
        try {
          const data=await readFile(join(this.root,'thumbs',item.id+'.png'));
          item.thumbnail='data:image/png;base64,'+data.toString('base64');
          this.external.add(item.id);
        } catch { /* A missing preview can be regenerated on open. */ }
      }
      this.cache = state;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      this.cache = empty();
    }
    return structuredClone(this.cache);
  }

  private async write(workspace: Workspace) {
    // Keep large previews outside the frequently rewritten index. Older inline
    // previews are migrated when their boards are next saved.
    const boards = workspace.boards.map(item => this.external.has(item.id) ? {...item,thumbnail:undefined} : item);
    await atomic(this.manifest, JSON.stringify({...workspace,boards}));
    this.cache = structuredClone(workspace);
  }

  private async readBoard(id: string) {
    return validateBoard(JSON.parse(await readFile(this.path('boards', id), 'utf8')));
  }

  private async addBoard(state: Workspace, board: BoardDocument, groupId: string | null = null, thumbnail?: string) {
    const id = randomUUID();
    await atomic(this.path('boards', id), JSON.stringify(board));
    if (thumbnail) await this.saveThumbnail(id,thumbnail);
    state.boards.push({ id, name: board.name, groupId, updated: Date.now(), thumbnail });
    state.lastBoard = id;
    return { id, board };
  }

  execute(request: Request): Promise<Result> {
    return this.run(async () => {
      const w = await this.read();
      const result: Result = { workspace: w };
      const boardItem = () => {
        const item = 'id' in request && w.boards.find(b => b.id === request.id);
        if (!item) throw new Error('This board is no longer in Drafts.');
        return item;
      };
      const pdfItem = () => {
        const item = 'id' in request && w.pdfs.find(p => p.id === request.id);
        if (!item) throw new Error('This PDF is no longer in Drafts.');
        return item;
      };
      const groupItem = () => {
        const item = 'id' in request && w.groups.find(g => g.id === request.id);
        if (!item) throw new Error('This group is no longer in Drafts.');
        return item;
      };

      switch (request.type) {
        case 'workspace': return result;
        case 'board-new': Object.assign(result, await this.addBoard(w, newBoard())); break;
        case 'board-open': {
          const item = boardItem();
          const board = await this.readBoard(item.id);
          item.name = board.name;
          item.updated = Date.now();
          w.lastBoard = item.id;
          Object.assign(result, { id: item.id, board });
          break;
        }
        case 'board-save': {
          const item = boardItem();
          const board = validateBoard(request.board);
          const thumbnail = request.thumbnail;
          if (thumbnail !== undefined && (typeof thumbnail !== 'string' || thumbnail.length > 300_000 ||
              !/^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(thumbnail))) throw new Error('Invalid board thumbnail.');
          await atomic(this.path('boards', item.id), JSON.stringify(board));
          if (item.thumbnail !== thumbnail) await this.saveThumbnail(item.id,thumbnail);
          Object.assign(item, { name: board.name, updated: Date.now(), thumbnail });
          break;
        }
        case 'board-rename': {
          const item = boardItem();
          const board = await this.readBoard(item.id);
          board.name = nameOf(request.name);
          await atomic(this.path('boards', item.id), JSON.stringify(board));
          item.name = board.name;
          break;
        }
        case 'board-copy': {
          const item = boardItem();
          const board = await this.readBoard(item.id);
          board.name = board.name.slice(0, 75) + ' copy';
          Object.assign(result, await this.addBoard(w, board, item.groupId, item.thumbnail));
          break;
        }
        case 'board-delete': {
          const { id } = boardItem();
          w.boards = w.boards.filter(board => board.id !== id);
          if (w.lastBoard === id) w.lastBoard = null;
          await this.write(w);
          await rm(this.path('boards', id), { force: true });
          await this.saveThumbnail(id);
          return result;
        }
        case 'board-move': {
          if (request.groupId !== null && !w.groups.some(group => group.id === request.groupId)) throw new Error('Choose an existing group.');
          boardItem().groupId = request.groupId;
          break;
        }
        case 'group-new': w.groups.push({ id: randomUUID(), name: nameOf(request.name) }); break;
        case 'group-rename': groupItem().name = nameOf(request.name); break;
        case 'group-delete': {
          const { id } = groupItem();
          w.groups = w.groups.filter(group => group.id !== id);
          w.boards.forEach(board => { if (board.groupId === id) board.groupId = null; });
          break;
        }
        case 'pdf-open': {
          const item = pdfItem();
          result.bytes = new Uint8Array(await readFile(this.path('pdfs', item.id)));
          w.lastPdf = item.id;
          item.updated = Date.now();
          break;
        }
        case 'pdf-position': {
          const item = pdfItem();
          if (!Number.isInteger(request.pages) || !Number.isInteger(request.page) ||
              !finite(request.pages, 1, 100_000) || !finite(request.page, 1, request.pages)) throw new Error('Invalid PDF page.');
          if (item.page === request.page && item.pages === request.pages) return result;
          item.pages = request.pages;
          item.page = request.page;
          break;
        }
        case 'pdf-rename': pdfItem().name = nameOf(request.name); break;
        case 'pdf-delete': {
          const { id } = pdfItem();
          w.pdfs = w.pdfs.filter(pdf => pdf.id !== id);
          if (w.lastPdf === id) w.lastPdf = null;
          await this.write(w);
          await rm(this.path('pdfs', id), { force: true });
          await rm(join(this.root, 'thumbs', id + '.png'), {force: true}).catch(() => {});
          return result;
        }
        default: throw new Error('Unknown Drafts request.');
      }
      await this.write(w);
      return result;
    });
  }

  importBoard(file: string): Promise<Result> {
    return this.run(async () => {
      if ((await stat(file)).size > maxBoardBytes) throw new Error('This board exceeds the 96 MB import limit.');
      let value: unknown;
      try { value = JSON.parse(await readFile(file, 'utf8')); }
      catch { throw new Error('This file is not valid Drafts JSON.'); }
      const w = await this.read();
      const item = await this.addBoard(w, validateBoard(value));
      await this.write(w);
      return { workspace: w, ...item };
    });
  }

  exportBoard(id: string, target: string) {
    return this.run(async () => {
      const w = await this.read();
      const item = w.boards.find(board => board.id === id);
      if (!item) throw new Error('Select a board first.');
      await atomic(target, JSON.stringify(await this.readBoard(id)));
      return { workspace: w };
    });
  }

  importPdf(file: string): Promise<Result> {
    return this.run(async () => {
      if (extname(file).toLowerCase() !== '.pdf') throw new Error('Choose a PDF file.');
      if ((await stat(file)).size > maxPdfBytes) throw new Error('This PDF exceeds the 256 MB import limit.');
      const bytes = await readFile(file);
      if (!bytes.subarray(0, 1024).includes('%PDF-')) throw new Error('This file does not contain a PDF.');
      const w = await this.read();
      const id = randomUUID();
      await atomic(this.path('pdfs', id), bytes);
      w.pdfs.push({ id, name: (basename(file, extname(file)).trim() || 'Untitled PDF').slice(0, 80), page: 1, pages: 0, updated: Date.now() });
      w.lastPdf = id;
      await this.write(w);
      return { workspace: w, id };
    });
  }
}
