import { buildRenderScene } from './scene.js';
import { encodeCyclesScene } from './cycles-scene.js';
import { createTracer } from './trace.js';
import { encodePixels } from './image.js';

let trace, exposure, settings;

self.onmessage = async ({ data }) => {
  try {
    if (data.type === 'prepare' || data.type === 'prepareCycles') {
      settings = data.settings;
      const scene = await buildRenderScene(data.project, data.camera, settings.lighting);
      if (data.type === 'prepareCycles') {
        const bytes = encodeCyclesScene(scene, data.camera, settings);
        self.postMessage({ type: 'scene', bytes }, [bytes.buffer]);
        return;
      }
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
      const pixels = encodePixels(data.values, data.guides, width, height, exposure, 5, samples > 9);
      const canvas = new OffscreenCanvas(width, height);
      canvas.getContext('2d').putImageData(new ImageData(pixels, width, height), 0, 0);
      self.postMessage({ type: 'finished', png: await canvas.convertToBlob({ type: 'image/png' }) });
    }
  } catch (error) {
    self.postMessage({ type: 'error', message: error.message || 'The renderer could not finish.' });
  }
};
