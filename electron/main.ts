import { app, BrowserWindow, dialog, ipcMain, nativeTheme, shell, net, protocol, session } from 'electron';
import { join, resolve, sep } from 'node:path';
import { mkdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import type { FileDialog, Request, WindowState } from './contracts';
import { Storage } from './storage';

const staticRoot = resolve(__dirname, '..', 'dist');
const devUrl = app.isPackaged ? undefined : process.env.DRAFTS_DEV_URL;
const rendererUrl = devUrl ?? 'drafts://app/index.html';
let mainWindow: BrowserWindow | null = null;
let flushFinished = false;
let closeTimer: ReturnType<typeof setTimeout> | undefined;

app.setName('Drafts');
app.setAppUserModelId('com.afterspect.drafts.workspace');
const userData = join(app.getPath('appData'), 'DraftsWorkspace');
mkdirSync(userData, { recursive: true });
app.setPath('userData', userData);
const storage = new Storage(app.getPath('userData'));
const owner = app.requestSingleInstanceLock();
if (!owner) app.quit();

protocol.registerSchemesAsPrivileged([{ scheme: 'drafts', privileges: {
  standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true,
} }]);

function windowState(window: BrowserWindow): WindowState {
  return { maximized: window.isMaximized() };
}

function trustedWindow(event: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent) {
  const frame = event.senderFrame;
  if (mainWindow && event.sender === mainWindow.webContents && frame?.parent === null && frame.url === rendererUrl) return mainWindow;
}

ipcMain.handle('drafts:get-window-state', event => {
  const window = trustedWindow(event);
  return window ? windowState(window) : { maximized: false };
});

ipcMain.on('drafts:window-action', (event, action: unknown) => {
  const window = trustedWindow(event);
  if (!window) return;
  switch (action) {
    case 'minimize': window.minimize(); break;
    case 'toggle-maximize': if (window.isMaximized()) window.unmaximize(); else window.maximize(); break;
    case 'close': window.close(); break;
  }
});

ipcMain.handle('drafts:preferences', async (event, next) => {
  if (!trustedWindow(event)) throw new Error('Untrusted settings request.');
  const prefs = await storage.preferences(next);
  nativeTheme.themeSource = prefs.theme;
  return {prefs, folder: userData, version: app.getVersion()};
});
ipcMain.handle('drafts:folder', async event => {
  if (!trustedWindow(event)) throw new Error('Untrusted folder request.');
  const error = await shell.openPath(userData);
  if (error) throw new Error(error);
});
ipcMain.handle('drafts:preview', (event, id, png) => {
  if (!trustedWindow(event)) throw new Error('Untrusted preview request.');
  return storage.preview(id, png);
});

ipcMain.handle('drafts:workspace', (event, request: Request) => {
  if (!trustedWindow(event)) throw new Error('Untrusted workspace request.');
  return storage.execute(request);
});

ipcMain.handle('drafts:file-dialog', async (event, request: FileDialog) => {
  const window = trustedWindow(event);
  if (!window) throw new Error('Untrusted file request.');
  if (request.type === 'board-export') {
    const { workspace } = await storage.execute({ type: 'workspace' });
    const item = workspace.boards.find(board => board.id === request.id);
    if (!item) throw new Error('Select a board first.');
    const safeName = item.name.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/[. ]+$/g, '') || 'Board';
    const selected = await dialog.showSaveDialog(window, {
      title: 'Export board', defaultPath: safeName + '.draft', filters: [{ name: 'Drafts board', extensions: ['draft'] }],
    });
    if (selected.canceled || !selected.filePath) return null;
    return storage.exportBoard(item.id, selected.filePath);
  }
  if (request.type !== 'board-import' && request.type !== 'pdf-add') throw new Error('Unknown file request.');
  const pdf = request.type === 'pdf-add';
  const selected = await dialog.showOpenDialog(window, {
    title: pdf ? 'Add PDF' : 'Import board',
    properties: ['openFile'],
    filters: [pdf ? { name: 'PDF', extensions: ['pdf'] } : { name: 'Drafts board', extensions: ['draft'] }],
  });
  if (selected.canceled || !selected.filePaths[0]) return null;
  return pdf ? storage.importPdf(selected.filePaths[0]) : storage.importBoard(selected.filePaths[0]);
});

ipcMain.handle('drafts:drop-pdf', async (event, paths: string[]) => {
  if (!trustedWindow(event) || !Array.isArray(paths)) throw new Error('Untrusted file request.');
  let result = null;
  for (const file of paths.slice(0, 20)) {
    if (typeof file === 'string' && file) result = await storage.importPdf(file);
  }
  return result;
});

function finishClose(window: BrowserWindow) {
  clearTimeout(closeTimer);
  closeTimer = undefined;
  flushFinished = true;
  if (!window.isDestroyed()) window.close();
}

ipcMain.on('drafts:flushed', (event, committed: boolean) => {
  const window = trustedWindow(event);
  if (!window || !closeTimer) return;
  if (committed) finishClose(window);
  else {
    clearTimeout(closeTimer);
    closeTimer = undefined;
    void dialog.showMessageBox(window, {
      type: 'warning', message: 'Drafts could not save the latest changes.',
      buttons: ['Keep Drafts open', 'Close anyway'], defaultId: 0, cancelId: 0,
    }).then(result => { if (result.response === 1) finishClose(window); });
  }
});

function createWindow() {
  flushFinished = false;
  const window = new BrowserWindow({
    title: 'Drafts', width: 1280, height: 820, minWidth: 720, minHeight: 560, frame: false, show: false,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#181a21' : '#fafaf8',
    icon: join(__dirname, '..', 'assets', 'drafts.ico'),
    webPreferences: {
      preload: join(__dirname, 'preload.js'), sandbox: true, contextIsolation: true, nodeIntegration: false,
    },
  });
  mainWindow = window;
  const publish = () => window.webContents.send('drafts:window-state', windowState(window));
  window.on('maximize', publish);
  window.on('unmaximize', publish);
  window.on('close', event => {
    if (flushFinished || window.webContents.isDestroyed() || window.webContents.isCrashed()) return;
    event.preventDefault();
    if (closeTimer) return;
    closeTimer = setTimeout(() => {
      closeTimer = undefined;
      if (!window.isDestroyed()) void dialog.showMessageBox(window, {
        type: 'warning', message: 'Drafts has not finished saving.',
        buttons: ['Keep Drafts open', 'Close anyway'], defaultId: 0, cancelId: 0,
      }).then(result => { if (result.response === 1) finishClose(window); });
    }, 10000);
    window.webContents.send('drafts:flush');
  });
  window.on('closed', () => { clearTimeout(closeTimer); closeTimer = undefined; mainWindow = null; });
  window.once('ready-to-show', () => window.show());
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', event => event.preventDefault());
  window.webContents.on('will-attach-webview', event => event.preventDefault());
  void window.loadURL(rendererUrl).catch((error: unknown) => {
    console.error('Drafts could not load its window.', error);
    app.exit(1);
  });
}

void app.whenReady().then(() => {
  if (!owner) return;
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  session.defaultSession.setPermissionCheckHandler(() => false);
  protocol.handle('drafts', request => {
    const url = new URL(request.url);
    if (url.hostname !== 'app' || request.method !== 'GET') return new Response(null, { status: 403 });
    try {
      const path = resolve(staticRoot, '.' + decodeURIComponent(url.pathname));
      if (!path.startsWith(staticRoot + sep)) return new Response(null, { status: 403 });
      return net.fetch(pathToFileURL(path).href);
    } catch { return new Response(null, { status: 400 }); }
  });
  createWindow();
});

app.on('second-instance', () => {
  if (mainWindow?.isMinimized()) mainWindow.restore();
  mainWindow?.focus();
});
app.on('activate', () => { if (owner && !mainWindow) createWindow(); });
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
