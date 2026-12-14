import { useEffect, useRef, useState } from 'react';
import type { DragEvent, MouseEvent, ReactNode } from 'react';
import { Ellipsis, FileText, FolderOpen, Layers, Plus, Presentation, Upload } from 'lucide-react';
import type { BoardItem, Request } from '../../../electron/contracts';
import { Cover } from '../pdf/Cover';
import { Button } from '../../components/Button';
import { dropPdfs, editLibrary, fileDialog, openBoard, openPdf, useWorkspace } from '../../store/workspace';
import styles from './Files.module.css';

const boardDrag = 'application/x-drafts-board-id';

interface Editor {
  title: string;
  name?: string;
  body?: string;
  action: (name: string) => Request;
}

function Menu({ name, children }: { name: string; children: ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (event: PointerEvent) => {
      if (event.target instanceof Node && !ref.current?.contains(event.target)) ref.current?.removeAttribute('open');
    };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, []);
  return <details name="drafts-item-actions" className={styles.menu} data-file-menu ref={ref}
    onKeyDown={event => {
      if (event.key === 'Escape' && event.currentTarget.open) {
        event.currentTarget.open = false;
        event.currentTarget.querySelector('summary')?.focus();
      }
    }}>
    <summary aria-label={'Actions for ' + name} title={'Actions for ' + name}><Ellipsis size={18} /></summary>
    <div className={styles.options} onClick={event => {
      if ((event.target as HTMLElement).closest('button')) ref.current?.removeAttribute('open');
    }}>{children}</div>
  </details>;
}

function contextMenu(event: MouseEvent<HTMLElement>) {
  event.preventDefault();
  const menu = event.currentTarget.querySelector<HTMLDetailsElement>('[data-file-menu]');
  if (menu) menu.open = !menu.open;
}

function acceptsBoard(event: DragEvent) {
  return event.dataTransfer.types.includes(boardDrag);
}

export function Files() {
  const library = useWorkspace(state => state.library);
  const ready = useWorkspace(state => state.ready);
  const busy = useWorkspace(state => state.busy);
  const selected = useWorkspace(state => state.exportId ?? state.library.lastBoard);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [dropGroup, setDropGroup] = useState<string | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const modal = dialog.current;
    if (!modal) return;
    if (editor && !modal.open) modal.showModal();
    if (!editor && modal.open) modal.close();
  }, [editor]);

  function confirmRename(type: 'board-rename' | 'group-rename' | 'pdf-rename', id: string, name: string) {
    setEditor({ title: 'Rename ' + type.split('-')[0], name, action: next => ({ type, id, name: next }) });
  }

  function confirmDelete(type: 'board-delete' | 'group-delete' | 'pdf-delete', id: string, name: string) {
    const kind = type.split('-')[0];
    setEditor({
      title: 'Delete ' + kind + '?',
      body: kind === 'group' ? 'Boards in ' + name + ' will move to Ungrouped.' : name + ' will be removed from Drafts.',
      action: () => ({ type, id }),
    });
  }

  function displayBoard(board: BoardItem) {
    return <article key={board.id} draggable onContextMenu={contextMenu} onDragStart={event => {
      event.dataTransfer.setData(boardDrag, board.id);
      event.dataTransfer.effectAllowed = 'move';
    }} onDragEnd={() => setDropGroup(null)} className={styles.item} data-selected={selected === board.id}>
      <button type="button" className={styles.open} disabled={busy} onClick={() => void openBoard(board.id)}>
        <span className={styles.thumb}>{board.thumbnail ? <img src={board.thumbnail} alt="" draggable={false} /> : <Presentation size={23} />}</span>
        <span className={styles.label} title={board.name}>{board.name}</span>
      </button>
      <Menu name={board.name}>
        <button type="button" onClick={() => void openBoard(board.id)}>Open</button>
        <button type="button" onClick={() => confirmRename('board-rename', board.id, board.name)}>Rename</button>
        <button type="button" onClick={() => void editLibrary({ type: 'board-copy', id: board.id })}>Duplicate</button>
        <button type="button" onClick={() => {
          useWorkspace.setState({ exportId: board.id });
          void fileDialog({ type: 'board-export', id: board.id });
        }}>Export</button>
        {library.groups.length > 0 && <label className={styles.move}>Move to
          <select aria-label={'Move ' + board.name} value={board.groupId ?? ''} onChange={event => {
            const groupId = event.currentTarget.value || null;
            event.currentTarget.closest('details')?.removeAttribute('open');
            void editLibrary({ type: 'board-move', id: board.id, groupId });
          }}>
            <option value="">Ungrouped</option>
            {library.groups.map(group => <option key={group.id} value={group.id}>{group.name}</option>)}
          </select>
        </label>}
        <button type="button" className={styles.danger} onClick={() => confirmDelete('board-delete', board.id, board.name)}>Delete</button>
      </Menu>
    </article>;
  }

  function dropProps(groupId: string | null) {
    const key = groupId ?? 'ungrouped';
    return {
      'data-over': dropGroup === key,
      onDragOver: (event: DragEvent<HTMLElement>) => {
        if (!acceptsBoard(event)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
        if (dropGroup !== key) setDropGroup(key);
      },
      onDragLeave: (event: DragEvent<HTMLElement>) => {
        if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setDropGroup(null);
      },
      onDrop: (event: DragEvent<HTMLElement>) => {
        if (!acceptsBoard(event)) return;
        event.preventDefault();
        setDropGroup(null);
        const id = event.dataTransfer.getData(boardDrag);
        if (id) void editLibrary({ type: 'board-move', id, groupId });
      },
    };
  }

  return <div className={styles.page}>
    <header className={styles.heading}><h1 id="files-heading">Files</h1></header>
    <div className={styles.panels}>
      <section className={styles.panel} aria-labelledby="boards-title">
        <header><h2 id="boards-title"><Layers size={17} />Boards</h2>
          <Button variant="secondary" disabled={busy || !ready} onClick={() => setEditor({
            title: 'New group', name: '', action: name => ({ type: 'group-new', name }),
          })}><Plus />New group</Button>
        </header>
        <div className={styles.boardGrid}>
          <section className={styles.group} {...dropProps(null)}>
            <h3><FolderOpen size={15} />Ungrouped</h3>
            <div className={styles.items}>
              <button type="button" className={styles.newBoard} disabled={busy || !ready} onClick={() => void openBoard(undefined, true)}><Plus size={20} />New board</button>
              {library.boards.filter(board => board.groupId === null).map(displayBoard)}
            </div>
          </section>
          <div className={styles.groups}>
            {library.groups.map(group => <section key={group.id} className={styles.group} {...dropProps(group.id)}>
              <div className={styles.groupHead}><h3><FolderOpen size={15} />{group.name}</h3>
                <Menu name={group.name}>
                  <button type="button" onClick={() => confirmRename('group-rename', group.id, group.name)}>Rename</button>
                  <button type="button" className={styles.danger} onClick={() => confirmDelete('group-delete', group.id, group.name)}>Delete group</button>
                </Menu>
              </div>
              <div className={styles.items}>{library.boards.filter(board => board.groupId === group.id).map(displayBoard)}</div>
              {!library.boards.some(board => board.groupId === group.id) && <p className={styles.empty}>Drop a board here</p>}
            </section>)}
            {!library.groups.length && <p className={styles.empty}>No groups yet</p>}
          </div>
        </div>
      </section>
      <section className={styles.panel} aria-labelledby="pdfs-title"
        onDragOver={event => { if (event.dataTransfer.types.includes('Files')) event.preventDefault(); }}
        onDrop={event => { event.preventDefault(); void dropPdfs(Array.from(event.dataTransfer.files)); }}>
        <header><h2 id="pdfs-title"><FileText size={17} />PDFs</h2>
          <Button variant="secondary" disabled={busy || !ready} onClick={() => void fileDialog({ type: 'pdf-add' }, false)}><Plus />Add PDF</Button>
        </header>
        {library.pdfs.length ? <div className={styles.pdfList}>
          {library.pdfs.map(pdf => <article className={styles.pdfItem} key={pdf.id} onContextMenu={contextMenu}>
            <button className={styles.pdfOpen} type="button" onClick={() => openPdf(pdf.id)}><Cover id={pdf.id}/>
              <span title={pdf.name}><strong>{pdf.name}</strong><small>{pdf.pages ? 'Page ' + pdf.page + ' of ' + pdf.pages : 'PDF'}</small></span>
            </button>
            <Menu name={pdf.name}>
              <button type="button" onClick={() => openPdf(pdf.id)}>Open</button>
              <button type="button" onClick={() => confirmRename('pdf-rename', pdf.id, pdf.name)}>Rename</button>
              <button type="button" className={styles.danger} onClick={() => confirmDelete('pdf-delete', pdf.id, pdf.name)}>Delete</button>
            </Menu>
          </article>)}
        </div> : <div className={styles.drop}><Upload size={23} /><span>Drop PDFs here</span></div>}
      </section>
    </div>
    <dialog ref={dialog} className={styles.modal} aria-labelledby="files-editor-title" onCancel={event => {
      event.preventDefault(); setEditor(null);
    }}>
      {editor && <form key={editor.title + editor.name} onSubmit={event => {
        event.preventDefault();
        const value = new FormData(event.currentTarget).get('name');
        const action = editor.action(typeof value === 'string' ? value : '');
        setEditor(null);
        void editLibrary(action);
      }}>
        <h2 id="files-editor-title">{editor.title}</h2>
        {editor.name !== undefined && <input name="name" aria-label="Name" defaultValue={editor.name} maxLength={80} required autoFocus />}
        {editor.body && <p>{editor.body}</p>}
        <div className={styles.modalActions}><Button onClick={() => setEditor(null)}>Cancel</Button>
          <Button type="submit" variant="primary">{editor.body ? 'Delete' : 'Save'}</Button></div>
      </form>}
    </dialog>
  </div>;
}
