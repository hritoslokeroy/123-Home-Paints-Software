import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector3 } from 'three';
import { defaultRoom, emptyProject, makeItem } from '../src/design.js';
import { buildRoom, disposeModel } from '../src/models.js';
import { beamFootprint, fittedWindow, partitionEndChange, perimeterMove, perimeterRun, resizeFromWall, roomStructure,
  roomWindows, visibleRoomWindow, wallEndChange } from '../src/room-structure.js';
import { parseProjectFile, serializeProject } from '../src/project-file.js';

test('room structure produces the selected walls, a partition, and a suspended beam', () => {
  const initial = roomStructure(defaultRoom);
  const room = { ...defaultRoom, structure: {
    ...initial, floor: false, wallThickness: 200,
    perimeter: { ...initial.perimeter, back: false },
    partitions: [{ id: 'partition', length: 1800, thickness: 120, angle: 90, x: 600, z: -400 }],
    beams: [{ id: 'beam', axis: 'x', width: 300, drop: 360, offset: 700 }],
    pillars: [{ id: 'pillar', width: 350, depth: 400, x: -400, z: 750 }],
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
  const pillar = model.getObjectByName('room-pillar');
  assert.deepEqual(pillar.scale.toArray(), [0.35, 2.67, 0.4]);
  assert.deepEqual(pillar.position.toArray(), [-0.4, 1.335, 0.75]);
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

test('moving one perimeter wall keeps the opposite wall and existing objects anchored', () => {
  const project = emptyProject('Project');
  const structure = roomStructure(project.room);
  const window = { template: 'picture', width: 1000, height: 1000, sill: 900, offset: 400 };
  project.room.structure = { ...structure,
    pillars: [{ id: 'pillar', width: 300, depth: 300, x: -1000, z: 0 }],
    beams: [{ id: 'beam', width: 350, drop: 220, offset: 900, axis: 'z' }],
    windows: { back: window, left: window },
  };
  project.items.push(makeItem('base', { x: 1000, z: -1000 }));
  const motion = perimeterMove(project.room, { axis: 'x', side: -1 }, -600);
  const next = resizeFromWall(project, motion);
  const shift = motion.delta / 2;
  assert.equal(next.room.width, 5800);
  assert.equal(next.room.width / 2 + shift, project.room.width / 2);
  assert.equal(next.items[0].x + shift, 1000);
  assert.equal(next.room.structure.pillars[0].x + shift, -1000);
  assert.equal(beamFootprint(next.room, next.room.structure.beams[0]).x + shift, 900);
  assert.equal(next.room.structure.windows.back.offset + shift, 400);
  assert.equal(next.room.structure.windows.left.offset, 400);
  assert.equal(perimeterMove(project.room, { axis: 'z', side: 1 }, -8000).size, 2200);
});

test('a window stays inside its wall when the room gets smaller', () => {
  const room = { ...defaultRoom, width: 2200, height: 1800 };
  const window = { template: 'casement', width: 2600, height: 1600, offset: 500, sill: 1100 };
  assert.deepEqual(fittedWindow(room, 'back', window), { ...window, width: 2080, sill: 140, offset: 0 });
  assert.equal(roomWindows(defaultRoom, true).back.template, 'sliding');
  assert.deepEqual(roomWindows({ ...defaultRoom, structure: { windows: {} } }, true), {});
});

test('either end of a rotated perimeter wall can shrink independently of the room', () => {
  const project = emptyProject('Freestanding short wall');
  const { room } = project;
  room.structure = { ...roomStructure(room), wallRuns: { back: { angle: 47, pivot: 500 } },
    windows: { back: { template: 'picture', width: 1200, height: 1000, offset: 900, sill: 900 } } };
  const run = perimeterRun(room, 'back');
  const wall = { ...room.structure.wallRuns.back, ...wallEndChange(room, 'back', 'start', 1000) };
  assert.equal(wall.end, run.end);
  room.structure.wallRuns.back = wall;
  const shortened = wallEndChange(room, 'back', 'end', 999);
  assert.deepEqual(shortened, { start: 1000, end: 1001 });
  assert.ok(visibleRoomWindow(room, 'back', room.structure.windows.back));
  const before = { ...room, structure: { ...room.structure, floor: false, windows: {} } };
  const after = { ...before, structure: { ...before.structure, wallRuns: { back: { ...wall, ...shortened } } } };
  const [long, short] = [before, after].map(data => buildRoom(data, false));
  try {
    const pointAtStart = model => model.getObjectsByProperty('name', 'room-wall').find(group => group.userData.wall.id === 'back')
      .localToWorld(new Vector3(1, 0, -room.depth / 2000));
    assert.ok(pointAtStart(long).distanceToSquared(pointAtStart(short)) < 1e-20);
  } finally {
    disposeModel(long);
    disposeModel(short);
  }
  const reopened = parseProjectFile(serializeProject({ ...project, room: after }));
  assert.equal(reopened.room.width, room.width);
  assert.equal(perimeterRun(reopened.room, 'back').length, 1);
  assert.equal(visibleRoomWindow(reopened.room, 'back', room.structure.windows.back), null);
});

test('shortening a partition from either end keeps the opposite end fixed', () => {
  const wall = { length: 1500, angle: 40, x: 2250, z: -150 };
  const direction = new Vector3(Math.cos(40 * Math.PI / 180), 0, -Math.sin(40 * Math.PI / 180));
  const point = ({ x, z, length }, sign) => new Vector3(x, 0, z).addScaledVector(direction, sign * length / 2);
  for (const [end, delta, anchor] of [['start', 5000, 1], ['end', -550, -1]]) {
    const trimmed = partitionEndChange(wall, end, delta);
    assert.ok(point(trimmed, anchor).distanceToSquared(point(wall, anchor)) < 1e-20);
    assert.equal(trimmed.length, end === 'start' ? 1 : 950);
  }
});
