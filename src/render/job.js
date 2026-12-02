const tileHeight = 20;

export function renderOnCpu(project, camera, settings, signal, onProgress) {
  return new Promise((resolve, reject) => {
    const workers = [];
    let values, guides;
    let queuedRow = 0, completedRows = 0, settled = false;
    const { width, height } = settings;

    function stop(error, png) {
      if (settled) return;
      settled = true;
      signal.removeEventListener('abort', cancel);
      for (const worker of workers) worker.terminate();
      if (error) reject(error);
      else resolve(png);
    }
    function cancel() {
      stop(new DOMException('Render canceled.', 'AbortError'));
    }
    function queue(worker) {
      if (queuedRow >= height) return;
      const start = queuedRow;
      queuedRow = Math.min(height, start + tileHeight);
      worker.postMessage({ type: 'tile', start, end: queuedRow });
    }
    function handle(worker, data) {
      if (settled) return;
      if (data.type === 'ready') {
        queue(worker);
      } else if (data.type === 'tile') {
        values.set(data.values, data.start * width * 4);
        guides.set(data.guides, data.start * width);
        completedRows += data.end - data.start;
        if (completedRows === height) {
          onProgress({ phase: 'Finishing image', fraction: 0.99 });
          for (const other of workers) if (other !== worker) other.terminate();
          worker.postMessage({ type: 'finish', values, guides }, [values.buffer, guides.buffer]);
        } else {
          onProgress({ phase: 'Tracing light', fraction: completedRows / height * 0.98 });
          queue(worker);
        }
      } else if (data.type === 'finished') {
        stop(null, data.png);
      } else if (data.type === 'error') {
        stop(new Error(data.message));
      }
    }

    if (signal.aborted) {
      cancel();
      return;
    }
    signal.addEventListener('abort', cancel, { once: true });
    try {
      values = new Float32Array(width * height * 4);
      guides = new Uint32Array(width * height);
      // Leave capacity for the editor on two-thread processors and cap all render jobs at two workers.
      const count = Math.min(2, Math.max(1, (navigator.hardwareConcurrency || 2) - 1));
      for (let i = 0; i < count; i++) {
        const worker = new Worker(new URL('./render.worker.js', import.meta.url), { type: 'module' });
        workers.push(worker);
        worker.onmessage = event => handle(worker, event.data);
        worker.onerror = event => stop(new Error(event.message || 'The render worker could not start.'));
        worker.onmessageerror = () => stop(new Error('The render worker returned an unreadable image.'));
        worker.postMessage({ type: 'prepare', project, camera, settings });
      }
    } catch (error) {
      stop(error);
    }
  });
}

export function renderDataUrl(png) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(png);
  });
}
