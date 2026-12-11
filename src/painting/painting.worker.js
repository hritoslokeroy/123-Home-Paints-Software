import { loadAndCompile, loadLiteRt, Tensor } from '@litertjs/core';
import modelUrl from './wall-detector.tflite?url';
import { inferenceSize, maxPhotoPixels, photoSize, recolourWalls } from './photo.js';
import { refineWallMask, wallScores } from './wall-mask.js';

let activeId = 0;
let photo;
let runtime;
let model;

function loadDetector() {
  runtime ??= loadLiteRt(new URL('litert_wasm_compat_internal.js', self.location.href).href).catch(error => {
    runtime = undefined;
    throw error;
  });
  model ??= runtime.then(() => loadAndCompile(new URL(modelUrl, self.location.href).href,
    { accelerator: 'wasm', cpuOptions: { numThreads: 1 } })).catch(error => {
    model = undefined;
    throw error;
  });
  return model;
}

function getPixels(bitmap, width, height) {
  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bitmap, 0, 0, width, height);
  return { canvas, ctx, pixels: ctx.getImageData(0, 0, width, height) };
}

function prepareModelInput(bitmap) {
  const scale = inferenceSize / Math.max(bitmap.width, bitmap.height);
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const { pixels } = getPixels(bitmap, width, height);
  const input = new Float32Array(inferenceSize * inferenceSize * 3);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const source = (y * width + x) * 4, target = (y * inferenceSize + x) * 3;
      const opacity = pixels.data[source + 3] / 255;
      for (let c = 0; c < 3; c++) input[target + c] = (pixels.data[source + c] / 127.5 - 1) * opacity;
    }
  }
  return { input, width, height };
}

async function detectWall(id, source) {
  const detector = await loadDetector();
  if (id !== activeId) return;
  const { bitmap, previewWidth, previewHeight } = source;
  const resized = prepareModelInput(bitmap);
  const tensor = new Tensor(resized.input, [1, inferenceSize, inferenceSize, 3]);
  let output, scores, width, height;
  try {
    [output] = await detector.run(tensor);
    const [, rows, columns, classes] = output.shape;
    width = columns;
    height = rows;
    scores = wallScores(output.toTypedArray(), width, height, classes);
  } finally {
    output?.delete();
    tensor.delete();
  }
  if (id !== activeId) return;
  const { pixels } = getPixels(bitmap, previewWidth, previewHeight);
  const mask = refineWallMask(scores, width, height, resized.width * width / inferenceSize,
    resized.height * height / inferenceSize, pixels.data, previewWidth, previewHeight);
  self.postMessage({ type: 'mask', id, mask }, [mask.buffer]);
}

self.onmessage = async ({ data }) => {
  const { id, type } = data;
  let stage = type;
  try {
    if (type === 'open') {
      activeId = id;
      let bitmap;
      try { bitmap = await createImageBitmap(data.file); }
      catch { throw new Error('This image could not be opened. Choose a JPG, PNG or WebP photo.'); }
      if (id !== activeId) {
        bitmap.close();
        return;
      }
      if (bitmap.width * bitmap.height > maxPhotoPixels || Math.max(bitmap.width, bitmap.height) > 14400) {
        bitmap.close();
        throw new Error('Choose a photo up to 30 megapixels with either side at most 14,400 pixels.');
      }
      const [previewWidth, previewHeight] = photoSize(bitmap.width, bitmap.height, 1440);
      photo?.bitmap.close();
      photo = { bitmap, previewWidth, previewHeight };
      const { pixels } = getPixels(bitmap, previewWidth, previewHeight);
      self.postMessage({ type: 'photo', id, width: bitmap.width, height: bitmap.height, previewWidth, previewHeight, pixels: pixels.data }, [pixels.data.buffer]);
      stage = 'detect';
      await detectWall(id, photo);
    } else if (id === activeId && photo && type === 'detect') {
      await detectWall(id, photo);
    } else if (id === activeId && photo && type === 'export') {
      const { bitmap, previewWidth, previewHeight } = photo;
      const { canvas, ctx, pixels } = getPixels(bitmap, bitmap.width, bitmap.height);
      recolourWalls(pixels.data, bitmap.width, bitmap.height, data.mask, previewWidth, previewHeight,
        data.walls, data.shades, data.reference);
      ctx.putImageData(pixels, 0, 0);
      const blob = await canvas.convertToBlob({ type: 'image/png' });
      if (id === activeId) self.postMessage({ type: 'export', id, blob });
    }
  } catch (error) {
    if (stage === 'detect') console.warn('Wall detection failed.', error);
    if (id === activeId) self.postMessage({ type: 'error', id, stage, message: error.message });
  }
};
