import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sampleProject } from '../src/design.js';
import { parseProjectFile, serializeProject } from '../src/project-file.js';

test('a project file preserves room, cabinet settings, placement, and finish', () => {
  const project = sampleProject();
  project.name = 'Cuisine d’été';
  project.room.flooring = 'stone';
  const island = project.items.find(item => item.type === 'island');
  Object.assign(island, { width: 2100, rotation: 90, finish: 'ivory', thickness: 20 });
  assert.deepEqual(parseProjectFile(serializeProject(project)), project);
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
