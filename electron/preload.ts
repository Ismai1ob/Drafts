import { contextBridge, ipcRenderer, webUtils } from 'electron';
import type { DraftsDesktop, WindowState } from './contracts';

const desktop: DraftsDesktop = {
  preferences: next => ipcRenderer.invoke('drafts:preferences', next),
  openFolder: () => ipcRenderer.invoke('drafts:folder'),
  preview: (id, png) => ipcRenderer.invoke('drafts:preview', id, png),
  controlWindow: action => ipcRenderer.send('drafts:window-action', action),
  getWindowState: () => ipcRenderer.invoke('drafts:get-window-state'),
  onWindowState(listener) {
    const relay = (_event: Electron.IpcRendererEvent, state: WindowState) => listener(state);
    ipcRenderer.on('drafts:window-state', relay);
    return () => ipcRenderer.removeListener('drafts:window-state', relay);
  },
  workspace: request => ipcRenderer.invoke('drafts:workspace', request),
  fileDialog: request => ipcRenderer.invoke('drafts:file-dialog', request),
  addDroppedPdfs: files => ipcRenderer.invoke('drafts:drop-pdf', files.map(file => webUtils.getPathForFile(file))),
  onFlush(listener) {
    const flush = () => void listener().then(saved => ipcRenderer.send('drafts:flushed', saved), () => ipcRenderer.send('drafts:flushed', false));
    ipcRenderer.on('drafts:flush', flush);
    return () => ipcRenderer.removeListener('drafts:flush', flush);
  },
};

contextBridge.exposeInMainWorld('draftsDesktop', desktop);
