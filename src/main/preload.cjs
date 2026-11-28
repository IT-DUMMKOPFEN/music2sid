// music2sid – preload bridge
const { contextBridge, ipcRenderer, webUtils } = require('electron');
contextBridge.exposeInMainWorld('m2s', {
  openAudio: () => ipcRenderer.invoke('open-audio'),
  analyze: (o) => ipcRenderer.invoke('ai-analyze', o),
  cancel: () => ipcRenderer.invoke('ai-cancel'),
  onProgress: (cb) => ipcRenderer.on('ai-progress', (_e, m) => cb(m)),
  saveStems: (o) => ipcRenderer.invoke('save-stems', o),
  modelsStatus: () => ipcRenderer.invoke('models-status'),
  modelsDownload: (id) => ipcRenderer.invoke('models-download', id),
  modelsCancel: () => ipcRenderer.invoke('models-cancel'),
  modelsDelete: (id) => ipcRenderer.invoke('models-delete', id),
  onModelProgress: (cb) => ipcRenderer.on('model-progress', (_e, m) => cb(m)),
  readFile: (p) => ipcRenderer.invoke('read-file', p),
  pathForFile: (f) => { try { return webUtils.getPathForFile(f); } catch { return null; } },
  saveOutput: (o) => ipcRenderer.invoke('save-output', o),
  reveal: (p) => ipcRenderer.invoke('reveal', p),
  openUrl: (u) => ipcRenderer.invoke('open-url', u),
  appInfo: () => ipcRenderer.invoke('app-info'),
  onMenu: (cb) => ipcRenderer.on('menu', (_e, a) => cb(a)),
  onOpenPath: (cb) => ipcRenderer.on('open-path', (_e, p) => cb(p)),
});
