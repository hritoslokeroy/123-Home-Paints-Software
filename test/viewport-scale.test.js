import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Object3D } from 'three';
import { scaledMillimeters, snapMillimeters } from '../src/viewport-math.js';
import { roomScaleTarget } from '../src/viewport-room-interactions.js';

test('hard snap always uses the grid while soft snap only catches its proximity', () => {
  assert.equal(snapMillimeters(623, 'hard'), 600);
  assert.equal(snapMillimeters(623, 'soft'), 623);
  assert.equal(snapMillimeters(643, 'soft'), 650);
  assert.equal(snapMillimeters(-646, 'soft'), -650);
  assert.equal(snapMillimeters(643, 'off'), 643);
  assert.equal(snapMillimeters(49, 'soft', 10), 50);
  assert.equal(snapMillimeters(46, 'soft', 10), 46);
});

test('scaling snaps the resulting dimensions within valid bounds', () => {
  assert.equal(scaledMillimeters(613, 22, 180, 5000, 'hard'), 650);
  assert.equal(scaledMillimeters(613, 22, 180, 5000, 'soft'), 635);
  assert.equal(scaledMillimeters(613, 50, 180, 660, 'hard'), 650);
  assert.equal(scaledMillimeters(613, 70, 180, 660, 'hard'), 660);
  assert.equal(scaledMillimeters(613, -900, 180, 5000, 'soft'), 180);
});

test('room scaling respects the cabinet planner’s pillar placement and beam drop', () => {
  const room = { width: 4000, depth: 3600, height: 3000, structure: {
    pillars: [{ id: 'pillar', width: 300, depth: 200, x: 1700, z: 0 }],
    beams: [{ id: 'beam', axis: 'z', width: 200, drop: 250, offset: 10 }],
  } };
  const model = new Object3D();
  const pillar = roomScaleTarget(room, { kind: 'pillars', id: 'pillar' }, model);
  assert.equal(pillar.dimensions.x.field, 'width');
  assert.equal(pillar.dimensions.y, undefined);
  assert.deepEqual(pillar.preview('width', 900, { y: 1.5 }), { width: 900, x: 1550, z: 0 });
  assert.equal(model.position.x, 1.55);
  const beam = roomScaleTarget(room, { kind: 'beams', id: 'beam' }, model);
  assert.equal(beam.dimensions.x.field, 'width');
  assert.equal(beam.dimensions.y.sign, -1);
  assert.deepEqual(beam.preview('drop', 500, { y: 1.5 }), { drop: 500, offset: 10 });
  assert.equal(model.position.y, 2.75);
});
