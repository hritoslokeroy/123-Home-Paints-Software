const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('visualizerDesktop', {
  openProject: () => ipcRenderer.invoke('visualizer:open-project'),
  saveFile: (kind, name, content) => ipcRenderer.invoke('visualizer:save-file', kind, name, content),
  enableSoftwareGraphics: () => ipcRenderer.invoke('visualizer:software-graphics'),
  softwareGraphics: process.argv.includes('--visualizer-software-graphics'),
});
