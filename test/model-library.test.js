import assert from 'node:assert/strict';
import { test } from 'node:test';
import { emptyProject, makeItem } from '../src/design.js';
import { copyCabinetForEditing, createCabinetPreset, instantiateModel, libraryModels, loadModelLibrary, modelLibraryKey } from '../src/model-library.js';
import { parseProjectFile, serializeProject } from '../src/project-file.js';

test('cabinet presets keep dimensions and part edits while copies get independent placement', () => {
  const source = makeItem('full-three-drawer', {
    width: 720, x: 100, z: 250, elevation: 50, rotation: 90, rotationX: 10, open: true,
    drawerRatios: [1, 2, 3], partEdits: { back: { deleted: true }, 'side-left': { x: -12, width: 24, height: 690 } },
  });
  const draft = copyCabinetForEditing(source);
  assert.notEqual(draft.id, source.id);
  assert.equal(draft.elevation, 0);
  assert.equal(draft.rotation, 0);
  draft.width = 750;
  draft.partEdits['side-left'].x = -24;
  const preset = createCabinetPreset(draft, ' Walnut drawer unit ', 'Base', 'SEMI');
  const entry = libraryModels({ custom: [preset] })[0];
  const first = instantiateModel(entry, { x: 500 });
  const second = instantiateModel(entry);

  assert.equal(entry.name, 'Walnut drawer unit');
  assert.equal(entry.baseSection, 'SEMI');
  assert.deepEqual(entry.size, [750, source.height, source.depth]);
  assert.notEqual(first.id, second.id);
  assert.equal(first.x, 500);
  assert.equal(second.x, 0);
  assert.equal(first.open, false);
  assert.deepEqual(first.drawerRatios, [1, 2, 3]);
  assert.equal(first.partEdits.back.deleted, true);
  assert.deepEqual(first.partEdits['side-left'], { x: -24, width: 24, height: 690 });
  first.partEdits['side-left'].x = -80;
  assert.equal(second.partEdits['side-left'].x, -24);
  assert.equal(source.partEdits['side-left'].x, -12);
  assert.equal(source.width, 720);
});

test('library removal survives reload and placed cabinet models remain portable', () => {
  const preset = createCabinetPreset(makeItem('full-single-door', { hingeSide: 'right' }), 'Side Cabinet', 'Wall');
  const data = { custom: [preset, { category: 'bad', item: preset.item }], removed: ['base', preset.item.id, 'unknown'] };
  const state = loadModelLibrary({ getItem(key) { assert.equal(key, modelLibraryKey); return JSON.stringify(data); } });
  assert.deepEqual(state.custom, [preset]);
  assert.deepEqual(state.removed, ['base', preset.item.id]);
  const entries = libraryModels(state);
  const saved = entries.find(entry => entry.id === preset.item.id);
  assert.equal(saved.category, 'Wall');
  const project = emptyProject('Customer design');
  project.items = [instantiateModel(saved)];
  assert.deepEqual(parseProjectFile(serializeProject(project)), project);
  assert.equal(project.items[0].hingeSide, 'right');
  assert.deepEqual(loadModelLibrary({ getItem: () => null }), { custom: [], removed: [] });
});
