import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultRoom } from '../src/design.js';
import { prepareRenderCamera } from '../src/render/camera.js';
import { buildBvh } from '../src/render/bvh.js';
import { encodePixels } from '../src/render/image.js';
import { createTracer } from '../src/render/trace.js';

test('the render camera can be built without a WebGL viewport', () => {
  const cutaway = prepareRenderCamera(defaultRoom, 640, 400, 'Current view', '3D');
  const interior = prepareRenderCamera(defaultRoom, 640, 400, 'Interior', '3D');
  assert.equal(cutaway.plan, false);
  assert.ok(cutaway.eye[0] > defaultRoom.width / 2000);
  assert.equal(interior.plan, false);
  assert.ok(interior.eye[0] < defaultRoom.width / 2000);
  assert.ok(Math.abs(interior.forward[1]) < 1e-8);
  assert.ok(interior.verticalShift < 0);
  assert.equal(prepareRenderCamera(defaultRoom, 640, 400, 'Current view', '2D').plan, true);
});

test('the BVH finds the nearest surface and honors shadow-ray distance limits', () => {
  const positions = new Float32Array(12 * 9);
  const indices = new Uint32Array(12 * 3);
  for (let i = 0; i < 12; i++) {
    positions.set([-1, -1, -i, 1, -1, -i, 0, 1, -i], i * 9);
    indices.set([i * 3, i * 3 + 1, i * 3 + 2], i * 3);
  }
  const bvh = buildBvh(positions, indices);
  const hit = {};
  assert.equal(bvh.hit(0, 0, 2, 0, 0, -1, Infinity, hit), true);
  assert.equal(hit.triangle, 0);
  assert.equal(hit.distance, 2);
  assert.equal(bvh.hit(0, 0, 2, 0, 0, -1, 1), false);
  assert.equal(bvh.hit(0, 0, 2, 0, 0, -1, 3), true);
  assert.equal(bvh.hit(2, 0, 2, 0, 0, -1, Infinity), false);
});

test('CPU tracing shades a material with an area light and produces reproducible tiles', () => {
  const scene = {
    positions: new Float32Array([-5, 0, -5, 5, 0, -5, 5, 0, 5, -5, 0, 5]),
    normals: new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]),
    uv: new Float32Array(8),
    triangles: new Uint32Array([0, 1, 2, 0, 2, 3]),
    materialIndices: new Uint16Array(2),
    materials: [{ color: [0.8, 0.4, 0.2], roughness: 0.65, metalness: 0, emission: 0 }],
    lighting: {
      lights: [{ center: [0, 1, 0], across: [0.4, 0, 0], along: [0, 0, 0.4], normal: [0, -1, 0], radiance: [3, 3, 3], area: 0.64 }],
      sky: [0.6, 0.6, 0.6],
      ground: [0.2, 0.2, 0.2],
      backdrop: [0.5, 0.5, 0.5],
    },
  };
  const camera = { eye: [0, 2, 0], right: [1, 0, 0], up: [0, 0, -1], forward: [0, -1, 0], halfWidth: 1, halfHeight: 1, plan: true };
  const trace = createTracer(scene, camera, { width: 6, height: 4, samples: 9, bounces: 2 });
  const full = trace(0, 4);
  assert.deepEqual(full.values.slice(48), trace(2, 4).values);
  assert.ok(full.values[0] > full.values[1] && full.values[1] > full.values[2]);
  assert.equal(full.values[3], 2);
  assert.ok(full.values.every(Number.isFinite));
  const rgba = encodePixels(full.values, full.guides, 6, 4, 1);
  assert.equal(rgba.length, 96);
  assert.ok(rgba[0] > rgba[1] && rgba[1] > rgba[2]);
  assert.equal(rgba[3], 255);
});

test('denoising keeps adjacent materials separate', () => {
  const values = new Float32Array([0.09, 0.09, 0.09, 3, 0.65, 0.65, 0.65, 3]);
  const guides = new Uint32Array([0, 1 << 15]);
  const original = encodePixels(values, guides, 2, 1, 1, 0);
  assert.deepEqual(encodePixels(values, guides, 2, 1, 1), original);
});

test('bright fixtures spread a little light to nearby pixels in a photographic image', () => {
  const width = 24, height = 12, rightOfLight = 4 * (5 * width + 12);
  const values = new Float32Array(width * height * 4);
  const guides = new Uint32Array(width * height);
  for (let y = 4; y < 8; y++) {
    for (let x = 8; x < 12; x++) values.set([7, 5, 2, 1], (y * width + x) * 4);
  }
  const original = encodePixels(values.slice(), guides, width, height, 1, 0);
  const photographic = encodePixels(values, guides, width, height, 1, 0, true);
  assert.equal(original[rightOfLight], 0);
  assert.ok(photographic[rightOfLight] > photographic[rightOfLight + 2]);
  assert.equal(photographic[0], 0);
});
