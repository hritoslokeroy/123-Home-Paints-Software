import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultRoom } from '../src/design.js';
import { buildRoom, disposeModel } from '../src/models.js';
import { beamFootprint, roomStructure } from '../src/room-structure.js';

test('room structure produces the selected walls, a partition, and a suspended beam', () => {
  const initial = roomStructure(defaultRoom);
  const room = { ...defaultRoom, structure: {
    ...initial, floor: false, wallThickness: 200,
    perimeter: { ...initial.perimeter, back: false },
    partitions: [{ id: 'partition', length: 1800, thickness: 120, angle: 90, x: 600, z: -400 }],
    beams: [{ id: 'beam', axis: 'x', width: 300, drop: 360, offset: 700 }],
  } };
  const model = buildRoom(room, false);
  const walls = model.getObjectsByProperty('name', 'room-wall');
  assert.deepEqual(walls.map(wall => wall.userData.wall.id).sort(), ['front', 'left', 'right']);
  assert.equal(walls.find(wall => wall.userData.wall.id === 'left').children[0].scale.x, 0.2);
  assert.equal(model.getObjectByName('room-floor'), undefined);
  assert.ok(model.getObjectByName('room-ceiling'));
  const partition = model.getObjectByName('partition-wall');
  assert.deepEqual(partition.scale.toArray(), [1.8, 2.67, 0.12]);
  assert.deepEqual(partition.position.toArray(), [0.6, 1.335, -0.4]);
  assert.equal(partition.rotation.y, Math.PI / 2);
  const beam = model.getObjectByName('ceiling-beam');
  assert.deepEqual(beam.scale.toArray(), [5.2, 0.36, 0.3]);
  assert.deepEqual(beam.position.toArray().map(value => Math.round(value * 1000)), [0, 2490, 700]);
  disposeModel(model);

  room.structure.ceiling = false;
  const openRoom = buildRoom(room, false);
  assert.equal(openRoom.getObjectByName('room-ceiling'), undefined);
  assert.equal(openRoom.getObjectByName('ceiling-beam'), undefined);
  disposeModel(openRoom);
});

test('a depthwise beam spans resized rooms and stops at the wall', () => {
  const span = beamFootprint({ ...defaultRoom, width: 3000 }, { axis: 'z', width: 400, offset: 1600 });
  assert.deepEqual(span, { x: 1300, z: 0, width: 400, depth: 4100 });
});
