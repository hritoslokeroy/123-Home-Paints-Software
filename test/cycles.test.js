import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { PNG } from 'pngjs';
import { probeCycles, renderCycles } from '../desktop/cycles.cjs';
import { encodeCyclesScene } from '../src/render/cycles-scene.js';

const binary = process.env.VISUALIZER_TEST_CYCLES ||
  resolve('native/runtime', process.platform === 'win32' ? 'cycles.exe' : 'cycles');
const native = { skip: !process.env.VISUALIZER_TEST_CYCLES && !existsSync(binary) && 'Native renderer not built', timeout: 90000 };

function sceneBytes({ plan = false, samples = 4 } = {}) {
  const map = { width: 1, height: 1, pixels: Uint8Array.of(245, 8, 10, 255), repeat: [1, 1] };
  // A red textured rectangle on the left and blue sky on the right.
  const scene = {
    positions: Float32Array.of(-2, -1, -1, 0, -1, -1, 0, 1, -1, -2, 1, -1),
    normals: Float32Array.of(0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1),
    uv: Float32Array.of(0, 0, 1, 0, 1, 1, 0, 1),
    triangles: Uint32Array.of(0, 1, 2, 0, 2, 3),
    materialIndices: Uint16Array.of(0, 1),
    materials: [0.2, 0.5].map(roughness => ({ map, color: [1, 1, 1], roughness, metalness: 0, emission: 1 })),
    lighting: { exposure: 1, sky: [0, 0, 1], lights: [
      { center: [0, 1, 1], across: [1, 0, 0], along: [0, 1, 0], normal: [0, 0, -1], radiance: [0.5, 0.5, 0.5] },
    ] },
  };
  const camera = { plan, eye: [0, 0, 0], right: [1, 0, 0], up: [0, 1, 0],
    forward: [0, 0, -1], halfWidth: 1.6, halfHeight: 1 };
  return encodeCyclesScene(scene, camera, { width: 64, height: 40, samples, bounces: 3 });
}

function checkPixels(bytes) {
  const { width, height, data } = PNG.sync.read(bytes);
  assert.equal(width, 64);
  assert.equal(height, 40);
  const left = 4 * (20 * width + 16), right = 4 * (20 * width + 48);
  assert.ok(data[left] > 170 && data[left + 1] < 100, 'Expected a textured red surface');
  assert.ok(data[right + 2] > 140 && data[right] < 80, 'Expected blue sky');
}

test('the native scene format shares texture data and specifies camera and sampling settings', () => {
  const bytes = sceneBytes({ plan: true });
  assert.equal(new TextDecoder().decode(bytes.slice(0, 8)), 'HVCCL001');
  assert.deepEqual([...new Uint32Array(bytes.buffer, 8, 10)], [64, 40, 4, 3, 1, 4, 2, 2, 1, 1]);
  assert.deepEqual([...bytes.slice(-4)], [245, 8, 10, 255]);
});

test('the desktop boundary rejects unknown modes, corrupt headers, oversize frames and canceled jobs before launch', async () => {
  const controller = new AbortController();
  const render = (bytes, mode = 'cpu') => renderCycles('unused', bytes, mode, controller.signal);
  await assert.rejects(render(sceneBytes(), '--version'), /Invalid Cycles device/);
  await assert.rejects(render(new Uint8Array(2)), /Invalid Cycles scene size/);
  await assert.rejects(render(new Uint8Array(124)), /Invalid Cycles scene header/);
  const oversized = sceneBytes();
  new DataView(oversized.buffer).setUint32(8, 2401, true);
  await assert.rejects(render(oversized), /Invalid Cycles scene header/);
  controller.abort();
  await assert.rejects(render(sceneBytes()), { name: 'AbortError' });
});

test('Cycles CPU renders geometry, UV textures and background in the expected orientation', native, async () => {
  const info = await probeCycles(binary);
  assert.ok(info.cpu);
  const progress = [];
  const result = await renderCycles(binary, sceneBytes(), 'cpu', new AbortController().signal,
    (device, percent) => progress.push([device, percent]));
  assert.equal(result.mode, 'cpu');
  assert.ok(progress.some(([device, percent]) => device === 'cpu' && percent > 0));
  checkPixels(result.image);
});

test('an orthographic hybrid render uses the detected GPU or retries on CPU when unavailable', native, async () => {
  const info = await probeCycles(binary);
  const result = await renderCycles(binary, sceneBytes({ plan: true }), 'hybrid', new AbortController().signal);
  assert.equal(result.mode, info.gpu ? 'hybrid' : 'cpu');
  checkPixels(result.image);
});

test('Cycles aborts an active render and rejects truncated mesh data', native, async () => {
  const controller = new AbortController();
  await assert.rejects(renderCycles(binary, sceneBytes({ samples: 512 }), 'cpu', controller.signal,
    () => controller.abort()), { name: 'AbortError' });
  await assert.rejects(renderCycles(binary, sceneBytes().slice(0, 160), 'cpu',
    new AbortController().signal), /Incomplete scene data/);
});
