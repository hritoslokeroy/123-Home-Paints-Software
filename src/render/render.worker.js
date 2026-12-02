import { buildRenderScene } from './scene.js';
import { createTracer } from './trace.js';
import { encodePixels } from './image.js';

let trace, exposure, settings;

self.onmessage = async ({ data }) => {
  try {
    if (data.type === 'prepare') {
      settings = data.settings;
      const scene = buildRenderScene(data.project, data.camera, settings.lighting);
      exposure = scene.lighting.exposure;
      trace = createTracer(scene, data.camera, settings);
      self.postMessage({ type: 'ready' });
    } else if (data.type === 'tile') {
      const { start, end } = data;
      const { values, guides } = trace(start, end);
      self.postMessage({ type: 'tile', start, end, values, guides }, [values.buffer, guides.buffer]);
    } else if (data.type === 'finish') {
      trace = null;
      const { width, height, samples } = settings;
      const pixels = encodePixels(data.values, data.guides, width, height, exposure, samples <= 9 ? 5 : 4);
      const canvas = new OffscreenCanvas(width, height);
      canvas.getContext('2d').putImageData(new ImageData(pixels, width, height), 0, 0);
      self.postMessage({ type: 'finished', png: await canvas.convertToBlob({ type: 'image/png' }) });
    }
  } catch (error) {
    self.postMessage({ type: 'error', message: error.message || 'The CPU renderer could not finish.' });
  }
};
