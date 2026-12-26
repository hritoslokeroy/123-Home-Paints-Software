const { contextBridge, ipcRenderer } = require('electron');

let flushProjectSaves;
ipcRenderer.on('visualizer:flush-project-saves', async () => {
  let finished = false;
  try { await flushProjectSaves?.(); finished = true; }
  catch { /* Leave the project open so the renderer can show the save error. */ }
  ipcRenderer.send('visualizer:project-saves-finished', finished);
});

contextBridge.exposeInMainWorld('visualizerDesktop', {
  cyclesDevices: () => ipcRenderer.invoke('visualizer:cycles-devices'),
  renderCycles: async (id, mode, bytes, progress) => {
    const update = (_event, job, device, percent) => {
      if (job === id) progress(device, percent);
    };
    ipcRenderer.on('visualizer:cycles-progress', update);
    try { return await ipcRenderer.invoke('visualizer:cycles-render', id, mode, bytes); }
    finally { ipcRenderer.off('visualizer:cycles-progress', update); }
  },
  cancelCycles: id => ipcRenderer.send('visualizer:cycles-cancel', id),
  openProject: () => ipcRenderer.invoke('visualizer:open-project'),
  saveFile: (kind, name, content) => ipcRenderer.invoke('visualizer:save-file', kind, name, content),
  writeRecoveryFile: (id, filename, content) => ipcRenderer.invoke('visualizer:recovery-write', id, filename, content),
  listRecoveryFiles: id => ipcRenderer.invoke('visualizer:recovery-list', id),
  readRecoveryFile: (id, filename) => ipcRenderer.invoke('visualizer:recovery-read', id, filename),
  deleteRecoveryFiles: id => ipcRenderer.invoke('visualizer:recovery-delete', id),
  onBeforeClose: callback => {
    flushProjectSaves = callback;
    return () => { if (flushProjectSaves === callback) flushProjectSaves = undefined; };
  },
  enableSoftwareGraphics: () => ipcRenderer.invoke('visualizer:software-graphics'),
  softwareGraphics: process.argv.includes('--visualizer-software-graphics'),
});
