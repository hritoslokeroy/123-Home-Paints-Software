const path = require('node:path');
const { existsSync } = require('node:fs');
const { mkdir, open, readFile, writeFile } = require('node:fs/promises');
const { app, BrowserWindow, dialog, ipcMain, Menu, protocol, session } = require('electron');
const { registerCycles } = require('./cycles.cjs');
const recovery = require('./project-recovery.cjs');

const appUrl = 'visualizer://local/';
const appId = 'com.123homepaints.visualizer';
const preferredGraphics = path.join(app.getPath('userData'), 'software-graphics');
const softwareGraphics = existsSync(preferredGraphics);
const maxProjectBytes = 8 * 1024 * 1024;
const maxExportBytes = 24 * 1024 * 1024;
const maxPhotoExportBytes = 128 * 1024 * 1024;
const pngPrefix = 'data:image/png;base64,';
const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const fileTypes = {
  project: { name: '123 Home Visualizer project', extensions: ['123hv'] },
  csv: { name: 'Cut list (CSV)', extensions: ['csv'] },
  png: { name: 'Render (PNG)', extensions: ['png'] },
  'painted-photo': { name: 'Painted photo (PNG)', extensions: ['png'] },
};
const mimeTypes = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.wasm': 'application/wasm',
  '.tflite': 'application/octet-stream',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
};
const contentPolicy = [
  "default-src 'none'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "worker-src 'self'",
  "connect-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');

protocol.registerSchemesAsPrivileged([{
  scheme: 'visualizer',
  privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true },
}]);
app.commandLine.appendSwitch('disable-background-networking');
if (softwareGraphics) {
  app.commandLine.appendSwitch('use-angle', 'swiftshader');
  app.commandLine.appendSwitch('enable-unsafe-swiftshader');
}

async function openBundledAsset(request) {
  const url = new URL(request.url);
  const asset = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
  const contentType = mimeTypes[path.extname(asset)];
  const isAsset = asset === 'index.html' || asset === 'favicon.png' || /^assets\/[a-zA-Z0-9_.-]+$/.test(asset);
  if (!request.url.startsWith(appUrl) || request.method !== 'GET' || !contentType || !isAsset) {
    return new Response(null, { status: 404 });
  }
  try {
    const bytes = await readFile(path.join(app.getAppPath(), 'dist', asset));
    return new Response(bytes, {
      headers: { 'Content-Type': contentType, 'Content-Security-Policy': contentPolicy },
    });
  } catch (error) {
    if (error.code === 'ENOENT') return new Response(null, { status: 404 });
    console.error('Could not read bundled asset', asset, error.code);
    return new Response(null, { status: 500 });
  }
}

function trustedWindow(event) {
  const window = BrowserWindow.fromWebContents(event.sender);
  const frame = event.senderFrame;
  if (!window || !frame || frame !== event.sender.mainFrame || frame.url !== appUrl) {
    throw new Error('File dialogs are available from the app window.');
  }
  return window;
}

function registerFileDialogs() {
  ipcMain.handle('visualizer:open-project', async event => {
    const window = trustedWindow(event);
    const result = await dialog.showOpenDialog(window, {
      title: 'Open project file',
      defaultPath: app.getPath('documents'),
      filters: [fileTypes.project],
      properties: ['openFile'],
    });
    if (result.canceled) return null;
    const [filename] = result.filePaths;
    const file = await open(filename, 'r');
    try {
      const info = await file.stat();
      if (!info.isFile() || info.size > maxProjectBytes) throw new Error('Choose a project file under 8 MB.');
      const bytes = await file.readFile();
      if (bytes.length > maxProjectBytes) throw new Error('Choose a project file under 8 MB.');
      return bytes.toString('utf8');
    } finally {
      await file.close();
    }
  });

  ipcMain.handle('visualizer:save-file', async (event, kind, name, content) => {
    const window = trustedWindow(event);
    const isPhoto = kind === 'painted-photo';
    if (!Object.hasOwn(fileTypes, kind) || typeof name !== 'string' || (isPhoto ? !(content instanceof Uint8Array) : typeof content !== 'string')) {
      throw new Error('Invalid export.');
    }
    const limit = isPhoto ? maxPhotoExportBytes : kind === 'project' ? maxProjectBytes : maxExportBytes;
    if (content.length > (isPhoto ? limit : limit * 2)) throw new Error('The export is too large.');
    const filter = fileTypes[kind];
    const [extension] = filter.extensions;
    const suggestedName = name.replace(/[^a-zA-Z0-9_-]+/g, '-').slice(0, 90).replace(/^-+|-+$/g, '');
    const isReserved = /^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])$/i.test(suggestedName);
    const basename = !suggestedName || isReserved ? 'visualizer-' + kind : suggestedName;
    let bytes;
    if (isPhoto) {
      bytes = Buffer.from(content.buffer, content.byteOffset, content.byteLength);
      if (!bytes.subarray(0, pngSignature.length).equals(pngSignature)) throw new Error('Invalid PNG photo.');
    } else if (kind === 'png') {
      if (!content.startsWith(pngPrefix)) throw new Error('Invalid PNG render.');
      bytes = Buffer.from(content.slice(pngPrefix.length), 'base64');
      if (!bytes.subarray(0, pngSignature.length).equals(pngSignature)) throw new Error('Invalid PNG render.');
    } else {
      bytes = Buffer.from(content, 'utf8');
    }
    if (bytes.length > limit) throw new Error('The export is too large.');
    const result = await dialog.showSaveDialog(window, {
      title: kind === 'project' ? 'Export project file' : 'Save ' + filter.name,
      defaultPath: path.join(app.getPath('documents'), basename + '.' + extension),
      filters: [filter],
    });
    if (result.canceled || !result.filePath) return false;
    await recovery.replaceLocalFile(result.filePath, bytes);
    return true;
  });
}

function registerRecoveryFiles() {
  const directory = path.join(app.getPath('userData'), 'Recovery');
  for (const [channel, operation] of [
    ['write', recovery.writeRecoveryFile], ['list', recovery.listRecoveryFiles],
    ['read', recovery.readRecoveryFile], ['delete', recovery.deleteRecoveryFiles],
  ]) {
    ipcMain.handle('visualizer:recovery-' + channel, (event, ...args) => {
      trustedWindow(event);
      return operation(directory, ...args);
    });
  }
}

const closingWindows = new Map();

function waitForProjectSaves(window) {
  let canClose = false;
  let timer;
  window.on('close', event => {
    const contents = window.webContents;
    if (canClose || contents.isCrashed() || contents.getURL() !== appUrl) return;
    event.preventDefault();
    if (closingWindows.has(window)) return;
    const finish = (saved = true) => {
      clearTimeout(timer);
      closingWindows.delete(window);
      if (!saved) return;
      canClose = true;
      window.close();
    };
    closingWindows.set(window, finish);
    timer = setTimeout(finish, 10000);
    contents.send('visualizer:flush-project-saves');
  });
  window.on('closed', () => {
    clearTimeout(timer);
    closingWindows.delete(window);
  });
}

function createWindow() {
  const window = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 900,
    minHeight: 620,
    show: false,
    backgroundColor: '#f8f7f4',
    icon: path.join(app.getAppPath(), 'dist', 'favicon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      additionalArguments: softwareGraphics ? ['--visualizer-software-graphics'] : [],
    },
  });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', event => event.preventDefault());
  waitForProjectSaves(window);
  window.once('ready-to-show', () => window.show());
  window.loadURL(appUrl).catch(error => {
    if (window.isDestroyed()) return;
    console.error('Could not open the desktop renderer', error.message);
    dialog.showErrorBox('123 Home Visualizer', 'The application files could not be loaded. Reinstall 123 Home Visualizer and try again.');
    app.quit();
  });
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    const window = BrowserWindow.getAllWindows()[0];
    if (!window) return;
    if (window.isMinimized()) window.restore();
    window.focus();
  });
  app.whenReady().then(() => {
    if (process.platform === 'win32') app.setAppUserModelId(appId);
    Menu.setApplicationMenu(null);
    const runtime = session.defaultSession;
    runtime.protocol.handle('visualizer', openBundledAsset);
    runtime.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] }, (_request, complete) => complete({ cancel: true }));
    runtime.setPermissionRequestHandler((_contents, _permission, complete) => complete(false));
    runtime.setPermissionCheckHandler(() => false);
    registerFileDialogs();
    registerRecoveryFiles();
    const cyclesDir = app.isPackaged ? path.join(process.resourcesPath, 'cycles')
      : path.join(__dirname, '..', 'native', 'runtime');
    registerCycles(ipcMain, trustedWindow, path.join(cyclesDir, process.platform === 'win32' ? 'cycles.exe' : 'cycles'));
    ipcMain.on('visualizer:project-saves-finished', (event, saved) => {
      if (event.senderFrame === event.sender.mainFrame && event.senderFrame?.url === appUrl) {
        closingWindows.get(BrowserWindow.fromWebContents(event.sender))?.(saved === true);
      }
    });
    ipcMain.handle('visualizer:software-graphics', async event => {
      trustedWindow(event);
      if (softwareGraphics) return;
      await mkdir(path.dirname(preferredGraphics), { recursive: true });
      await writeFile(preferredGraphics, 'enabled\n');
      app.relaunch();
      app.quit();
    });
    createWindow();
    app.on('activate', () => {
      if (!BrowserWindow.getAllWindows().length) createWindow();
    });
  });
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
