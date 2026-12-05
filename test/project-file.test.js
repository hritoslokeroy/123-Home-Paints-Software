import assert from 'node:assert/strict';
import { test } from 'node:test';
import { copyProject, makeItem, sampleProject } from '../src/design.js';
import { parseProjectFile, serializeProject } from '../src/project-file.js';
import { roomStructure } from '../src/room-structure.js';

test('a project file preserves room, cabinet settings, placement, and finish', () => {
  const project = sampleProject();
  project.name = 'Cuisine d’été';
  project.room.flooring = 'stone';
  const island = project.items.find(item => item.type === 'island');
  Object.assign(island, { width: 2100, rotation: 90, finish: 'ivory', thickness: 20 });
  assert.deepEqual(parseProjectFile(serializeProject(project)), project);
});

test('project copies have separate identities, unique names, and independent room and cabinet edits', () => {
  const original = sampleProject();
  original.name = 'A'.repeat(70);
  original.clientName = 'Client';
  original.items[0].partEdits = { 'door-1-1': { externalFinish: 'ivory' } };
  const first = copyProject(original, [original]);
  const second = copyProject(original, [original, first]);
  assert.notEqual(first.id, original.id);
  assert.notEqual(first.id, second.id);
  assert.match(first.name, / \(copy\)$/);
  assert.match(second.name, / \(copy 2\)$/);
  assert.equal(first.name.length, 70);
  assert.equal(second.name.length, 70);
  assert.equal(second.clientName, original.clientName);
  assert.deepEqual(parseProjectFile(serializeProject(second)), second);
  first.room.width = 3600;
  first.items[0].partEdits['door-1-1'].externalFinish = 'charcoal';
  assert.equal(original.room.width, 5200);
  assert.equal(second.items[0].partEdits['door-1-1'].externalFinish, 'ivory');
});

test('opening a project rejects invalid JSON and unsupported versions', () => {
  assert.throws(() => parseProjectFile('{"format":'), /could not be read/);
  const file = JSON.parse(serializeProject(sampleProject()));
  file.version = 99;
  assert.throws(() => parseProjectFile(JSON.stringify(file)), /supported/);
});

test('opening a project rejects unknown models and duplicate model IDs', () => {
  const project = sampleProject();
  const item = project.items[0];
  assert.throws(() => parseProjectFile(serializeProject({ ...project, items: [{ ...item, type: 'unknown' }] })), /invalid model/);
  assert.throws(() => parseProjectFile(serializeProject({ ...project, items: [item, item] })), /invalid model/);
});

test('project files preserve cabinet openings, offsets, and deleted parts', () => {
  const project = sampleProject();
  project.items[0].open = true;
  project.items[0].partEdits = { 'door-1-1': { x: -35 }, 'shelf-2': { y: 50, deleted: true } };
  const serialized = serializeProject(project);
  assert.equal(JSON.parse(serialized).version, 2);
  assert.deepEqual(parseProjectFile(serialized), project);
  project.items[0].partEdits['shelf-2'].y = '50';
  assert.throws(() => parseProjectFile(serializeProject(project)), /invalid cabinet part edit/);
});

test('a project file keeps countertop, sink, surface finish and three-axis settings', () => {
  const project = sampleProject();
  Object.assign(project.room, {
    wallColor: '#eee5d8', floorColor: '#d8cec1', flooring: 'marble',
    wallTiles: { layout: 'square', texture: 'textured', color: '#c7bca8' },
  });
  Object.assign(project.items[0], {
    rotationX: 23, rotationZ: 351,
  });
  const base = project.items.find(item => item.type === 'base');
  Object.assign(base, { countertop: { material: 'grey-granite', left: 41, right: 85, thickness: 35 }, sink: true });
  const serialized = serializeProject(project);
  assert.equal(JSON.parse(serialized).version, 3);
  assert.deepEqual(parseProjectFile(serialized), project);
  base.countertop.right = -5;
  assert.throws(() => parseProjectFile(serializeProject(project)), /invalid countertop/);
});

test('a project file keeps client details and room geometry alongside cabinets', () => {
  const project = sampleProject();
  project.clientName = 'Ananya Sen';
  const initial = roomStructure(project.room);
  project.room.structure = {
    ...initial, wallThickness: 175, floor: false, ceiling: false,
    perimeter: { ...initial.perimeter, right: false },
    partitions: [{ id: 'wall-1', length: 1500, thickness: 100, x: -300, z: 400, angle: 45 }],
    beams: [{ id: 'beam-1', axis: 'z', width: 200, drop: 240, offset: 650 }],
  };
  const serialized = serializeProject(project);
  assert.equal(JSON.parse(serialized).version, 4);
  assert.deepEqual(parseProjectFile(serialized), project);

  project.room.structure.beams[0].axis = 'y';
  assert.throws(() => parseProjectFile(serializeProject(project)), /invalid room structure/);
});

test('a project file preserves pillars and window templates on their walls', () => {
  const project = sampleProject();
  project.room.structure = { ...roomStructure(project.room),
    pillars: [{ id: 'pillar-1', width: 350, depth: 480, x: 700, z: -800 }],
    windows: { left: { template: 'casement', width: 1200, height: 1000, sill: 1050, offset: -450 } },
  };
  const serialized = serializeProject(project);
  assert.equal(JSON.parse(serialized).version, 5);
  assert.deepEqual(parseProjectFile(serialized), project);
  project.room.structure.windows.left.template = 'invalid';
  assert.throws(() => parseProjectFile(serializeProject(project)), /invalid room structure/);
});

test('SEMI cabinet exports keep shallow frames, handed doors, and drawer proportions', () => {
  const project = sampleProject();
  project.items.push(makeItem('semi-single-frame', { hingeSide: 'right', open: true }));
  project.items.push(makeItem('semi-two-drawer', { drawerRatios: [2, 3] }));
  const file = serializeProject(project);
  assert.equal(JSON.parse(file).version, 6);
  assert.deepEqual(parseProjectFile(file), project);
  project.items.at(-1).drawerRatios = [1, 0];
  assert.throws(() => parseProjectFile(serializeProject(project)), /invalid drawer proportions/);
});

test('FULL cabinet projects reopen with their hinge, drawer proportions, and skirting edits', () => {
  const project = sampleProject();
  project.items.push(makeItem('full-single-door', { hingeSide: 'right', open: true }));
  project.items.push(makeItem('full-three-drawer', { drawerRatios: [1, 2, 3], partEdits: { 'skirting-left': { z: 5 } } }));
  const file = serializeProject(project);
  assert.equal(JSON.parse(file).version, 7);
  assert.deepEqual(parseProjectFile(file), project);
});

test('project exports preserve thin panels, granite material and cabinet part dimensions', () => {
  const project = sampleProject();
  project.items[0].partEdits = { 'side-left': { width: 23, height: 1920, depth: 530, y: 40 } };
  project.items.push(makeItem('horizontal-plywood-filler'), makeItem('vertical-plywood-filler', { width: 40 }),
    makeItem('vertical-granite-slab', { depth: 22, granite: 'grey-granite', rotationX: 90 }));
  const file = serializeProject(project);
  assert.equal(JSON.parse(file).version, 8);
  assert.deepEqual(parseProjectFile(file), project);

  project.items.at(-1).granite = 'quartz';
  assert.throws(() => parseProjectFile(serializeProject(project)), /invalid granite slab material/);
  project.items.at(-1).granite = 'grey-granite';
  project.items[0].partEdits['side-left'].height = 0;
  assert.throws(() => parseProjectFile(serializeProject(project)), /invalid cabinet part edit/);
});
