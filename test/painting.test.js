import assert from 'node:assert/strict';
import { test } from 'node:test';
import { brushMask, photoSize, recolourPhoto, recolourWalls, wallReference } from '../src/painting/photo.js';
import { paintPalettes } from '../src/painting/palette.js';
import { refineWallMask, wallScores } from '../src/painting/wall-mask.js';
import { coveredWalls, lassoWall } from '../src/painting/wall-regions.js';

test('the complete shade book retains every colour family and the supplied codes and sRGB values', () => {
  const book = paintPalettes.find(palette => palette.id === 'complete-shade-book');
  assert.deepEqual(Object.fromEntries(book.groups.map(group => [group.name, group.shades.length])), {
    Blue: 167, Brown: 339, Green: 592, Grey: 174, 'Off-White': 136, Orange: 135,
    Pink: 227, Purple: 245, Red: 61, White: 13, Yellow: 135,
  });
  const shades = book.groups.flatMap(group => group.shades);
  assert.equal(new Set(shades.map(shade => shade.code)).size, 2224);
  assert.ok(shades.every(shade => /^#[0-9A-F]{6}$/.test(shade.hex)));
  assert.deepEqual(shades.find(shade => shade.code === '0U29'), {
    id: 'complete-shade-book/Blue/0U29/Armada', name: 'Armada', code: '0U29',
    hex: '#35485A', palette: 'Complete Shade Book',
  });
  assert.equal(shades.find(shade => shade.code === '7358').hex, '#238CB0');
  assert.equal(paintPalettes.find(palette => palette.id === 'royale').groups
    .flatMap(group => group.shades).find(shade => shade.code === '7358').hex, '#2386B2');
});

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

const polygon = (...points) => points.map(([x, y]) => ({ x, y }));

test('a polygon assigns detected pixels to a new wall and preserves the original mask', () => {
  const mask = Uint8ClampedArray.of(255, 64, 255, 255, 255, 0, 255, 255, 255, 255, 0, 255);
  const fullLeft = polygon([0, 0], [2, 0], [2, 3], [0, 3]);
  const first = lassoWall(mask, null, 4, 3, fullLeft, 1);
  assert.deepEqual([...first.walls], [1, 1, 0, 0, 1, 0, 0, 0, 1, 1, 0, 0]);
  assert.equal(mask[1], 64);
  assert.equal(mask[5], 0);
  const overlap = polygon([0, 1], [3, 1], [3, 3], [0, 3]);
  const second = lassoWall(mask, first.walls, 4, 3, overlap, 2);
  assert.deepEqual([...second.walls], [1, 1, 0, 0, 2, 0, 2, 0, 2, 2, 0, 0]);
  assert.deepEqual([...coveredWalls(mask, second.walls)], [1, 0, 2]);
  assert.equal(second.source, 1);
  assert.equal(first.walls[4], 1);
  assert.equal(lassoWall(mask, second.walls, 4, 3, polygon([1, 1], [2, 1], [2, 2], [1, 2]), 3), null);
});

test('mask strokes refine the selected wall and assign new pixels to it', () => {
  const mask = new Uint8ClampedArray(24);
  const walls = new Uint32Array(24);
  mask[7] = mask[8] = 255;
  walls[7] = 1;
  const point = { x: 1, y: 1 };
  brushMask(mask, 6, 4, point, point, 2, false, walls, 1);
  assert.equal(mask[7], 0);
  assert.equal(mask[8], 255);
  brushMask(mask, 6, 4, point, point, 2, true, walls, 1);
  assert.equal(walls[13], 1);
  assert.equal(walls[8], 0);
  assert.ok(mask[13] > 0);
});

test('multiple shades share a smooth edge in full-size exports and preserve transparent wall gaps', () => {
  const mask = Uint8ClampedArray.of(255, 255, 0, 255);
  const walls = Uint32Array.of(0, 1, 1, 2);
  const shades = ['#D04040', '#4072D0', null];
  const originalPixel = [160, 160, 160, 231];
  const rgba = new Uint8ClampedArray(Array.from({ length: 12 }, () => originalPixel).flat());
  recolourWalls(rgba, 12, 1, mask, 4, 1, walls, shades, 160);
  const sample = x => [...rgba.slice(x * 4, (x + 1) * 4)];
  assert.deepEqual(sample(0), [208, 64, 64, 231]);
  assert.deepEqual(sample(4), [64, 114, 208, 231]);
  assert.ok(sample(2)[0] < 208 && sample(2)[2] > 64);
  assert.deepEqual(sample(7), originalPixel);
  assert.deepEqual(sample(11), originalPixel);
});
