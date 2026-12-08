const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('visualizerDesktop', {
  openProject: () => ipcRenderer.invoke('visualizer:open-project'),
  saveFile: (kind, name, content) => ipcRenderer.invoke('visualizer:save-file', kind, name, content),
  writeRecoveryFile: (id, filename, content) => ipcRenderer.invoke('visualizer:recovery-write', id, filename, content),
  listRecoveryFiles: id => ipcRenderer.invoke('visualizer:recovery-list', id),
  readRecoveryFile: (id, filename) => ipcRenderer.invoke('visualizer:recovery-read', id, filename),
  deleteRecoveryFiles: id => ipcRenderer.invoke('visualizer:recovery-delete', id),
  enableSoftwareGraphics: () => ipcRenderer.invoke('visualizer:software-graphics'),
  softwareGraphics: process.argv.includes('--visualizer-software-graphics'),
});
