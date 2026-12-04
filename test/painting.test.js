import assert from 'node:assert/strict';
import { test } from 'node:test';
import { brushMask, photoSize, recolourPhoto, wallReference } from '../src/painting/photo.js';
import { refineWallMask, wallScores } from '../src/painting/wall-mask.js';

test('recolouring preserves pixels outside the mask and keeps the direction of the wall lighting', () => {
  const original = [100, 100, 100, 255, 200, 200, 200, 255, 18, 40, 90, 121];
  const painted = new Uint8ClampedArray(original);
  const mask = new Uint8ClampedArray([255, 255, 0]);
  const reference = wallReference(painted, mask);
  recolourPhoto(painted, 3, 1, mask, 3, 1, '#91AE8D', reference);
  assert.deepEqual([...painted.slice(8)], original.slice(8));
  assert.deepEqual([...painted.slice(4, 8)], [145, 174, 141, 255]);
  assert.ok(painted[1] < painted[5] && painted[3] === 255);
  assert.deepEqual(photoSize(720, 1280, 1000), [563, 1000]);
});

test('the wall category masks a surface and excludes an adjacent object', () => {
  const logits = new Float32Array([0, 6, 0, 0, -4, 5, 0, 6, 0, 0, -4, 5]);
  const scores = wallScores(logits, 2, 2, 3);
  assert.deepEqual([...scores], [1, 0, 1, 0]);
  const rgba = new Uint8ClampedArray(64 * 32 * 4);
  for (let i = 0; i < 64 * 32; i++) rgba.set(i % 64 < 32 ? [219, 219, 219, 255] : [85, 82, 75, 255], i * 4);
  const mask = refineWallMask(scores, 2, 2, 2, 2, rgba, 64, 32);
  assert.equal(mask[16 * 64 + 10], 255);
  assert.equal(mask[16 * 64 + 54], 0);
});

test('mask brushes join fast pointer moves and only edit the area under the brush', () => {
  const mask = new Uint8ClampedArray(20 * 20);
  brushMask(mask, 20, 20, { x: 3, y: 10 }, { x: 17, y: 10 }, 3, true);
  assert.equal(mask[10 * 20 + 10], 255);
  assert.equal(mask[2 * 20 + 10], 0);
  brushMask(mask, 20, 20, { x: 10, y: 10 }, { x: 10, y: 10 }, 3, false);
  assert.equal(mask[10 * 20 + 10], 0);
  assert.equal(mask[10 * 20 + 5], 255);
});
