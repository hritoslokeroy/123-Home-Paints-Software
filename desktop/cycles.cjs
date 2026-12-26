const { execFile, spawn } = require('node:child_process');
const { mkdtemp, readFile, rm, writeFile } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { promisify } = require('node:util');

const run = promisify(execFile);
const signature = Buffer.from('HVCCL001');
const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

async function probeCycles(binary) {
  const { stdout } = await run(binary, ['--devices'], {
    cwd: path.dirname(binary), windowsHide: true, timeout: 30000, maxBuffer: 65536,
  });
  const cpu = stdout.match(/^DEVICE CPU (.+)$/m)?.[1].trim();
  if (!cpu) throw new Error('Cycles could not detect a CPU.');
  const gpu = stdout.match(/^DEVICE (CUDA|HIP|METAL|ONEAPI) (.+)$/m);
  return { cpu, gpu: gpu ? gpu[2].trim() : null, backend: gpu?.[1] ?? null };
}

function trace(binary, cwd, mode, signal, onProgress) {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const child = spawn(binary, [mode === 'hybrid' ? '--hybrid' : '--cpu'], {
      cwd, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    });
    const cancel = () => child.kill();
    signal.addEventListener('abort', cancel, { once: true });
    let partial = '', diagnostics = '', launchError;
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', chunk => {
      const lines = (partial + chunk).split(/\r?\n/);
      partial = lines.pop().slice(-256);
      for (const line of lines) {
        const match = /^PROGRESS (\d{1,3})$/.exec(line);
        if (match && !signal.aborted) onProgress(mode, Math.min(99, Number(match[1])));
      }
    });
    child.stderr.on('data', chunk => { diagnostics = (diagnostics + chunk).slice(-4096); });
    child.on('error', error => { launchError = error; });
    // Wait for close even on cancellation so Windows releases all image handles.
    child.once('close', code => {
      signal.removeEventListener('abort', cancel);
      if (signal.aborted) return reject(signal.reason);
      if (launchError) return reject(new Error('Could not start Cycles. Reinstall the desktop app.', { cause: launchError }));
      if (code !== 0) {
        const message = diagnostics.match(/^Cycles: (.{1,256})$/m)?.[1];
        return reject(new Error(message || `Cycles stopped (code ${code}). Try a lower resolution.`));
      }
      resolve();
    });
  });
}

async function renderCycles(binary, bytes, requested, signal, onProgress = () => {}) {
  if (!['cpu', 'hybrid'].includes(requested)) throw new Error('Invalid Cycles device.');
  if (!(bytes instanceof Uint8Array) || bytes.byteLength < 124 || bytes.byteLength > 256 * 1024 * 1024) {
    throw new Error('Invalid Cycles scene size.');
  }
  const data = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const width = data.readUInt32LE(8), height = data.readUInt32LE(12);
  if (!signature.equals(data.subarray(0, 8)) || !width || width > 2400 || !height || height > 1500) {
    throw new Error('Invalid Cycles scene header.');
  }
  signal.throwIfAborted();
  const dir = await mkdtemp(path.join(tmpdir(), 'visualizer-cycles-'));
  try {
    await writeFile(path.join(dir, 'scene.bin'), data, { signal });
    const output = path.join(dir, 'render.png');
    let mode = requested;
    try {
      await trace(binary, dir, mode, signal, onProgress);
    } catch (error) {
      if (mode !== 'hybrid' || signal.aborted || error.cause) throw error;
      // A driver or GPU memory error can occur after initial device discovery.
      await rm(output, { force: true });
      mode = 'cpu';
      onProgress(mode, 0);
      await trace(binary, dir, mode, signal, onProgress);
    }
    const image = await readFile(output, { signal });
    if (image.length < 24 || !png.equals(image.subarray(0, 8)) ||
        image.readUInt32BE(16) !== width || image.readUInt32BE(20) !== height) {
      throw new Error('Cycles returned an invalid image.');
    }
    return { image, mode };
  } finally {
    await rm(dir, { recursive: true, force: true, maxRetries: 3 });
  }
}

function registerCycles(ipcMain, trustedWindow, binary) {
  const jobs = new Map();
  let probing;
  ipcMain.handle('visualizer:cycles-devices', event => {
    trustedWindow(event);
    probing ??= probeCycles(binary).finally(() => { probing = null; });
    return probing;
  });
  ipcMain.handle('visualizer:cycles-render', async (event, id, mode, bytes) => {
    trustedWindow(event);
    const sender = event.sender;
    if (typeof id !== 'string' || !/^[a-f0-9-]{36}$/.test(id)) throw new Error('Invalid render ID.');
    if (jobs.has(sender)) throw new Error('A render is already running.');
    const controller = new AbortController();
    const cancel = () => controller.abort();
    jobs.set(sender, { id, cancel });
    sender.once('destroyed', cancel);
    sender.once('did-start-navigation', cancel);
    try {
      return await renderCycles(binary, bytes, mode, controller.signal, (device, percent) => {
        if (!controller.signal.aborted) sender.send('visualizer:cycles-progress', id, device, percent);
      });
    } finally {
      sender.off('destroyed', cancel);
      sender.off('did-start-navigation', cancel);
      jobs.delete(sender);
    }
  });
  ipcMain.on('visualizer:cycles-cancel', (event, id) => {
    const job = jobs.get(event.sender);
    if (job && job.id === id) job.cancel();
  });
}

module.exports = { registerCycles, probeCycles, renderCycles };
