import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cabinetParts } from '../src/cabinet-parts.js';
import { applyCabinetParameters, catalogById, cutCsv, cutParts, emptyProject, makeItem } from '../src/design.js';
import { createCabinetPreset, loadModelLibrary } from '../src/model-library.js';
import { buildModel, disposeModel } from '../src/models.js';
import { parseProjectFile, serializeProject } from '../src/project-file.js';

const parameters = {
  externalFinish: 'olive', internalFinish: 'ivory', upperHandle: 'matte-black', lowerHandle: 'champagne',
  interiorEdgebanding: 0.8, exteriorEdgebanding: 1, plyThickness: 16,
};

test('project cabinet parameters update casework, plywood filler and cut specifications', () => {
  const base = makeItem('base', { partEdits: { 'shelf-1': { width: 550 } } });
  const granite = makeItem('vertical-granite-slab');
  const range = makeItem('oven');
  const items = [base, makeItem('horizontal-plywood-filler'), makeItem('vertical-plywood-filler'), granite, range];
  const [cabinet, horizontal, vertical, slab, oven] = items.map(item => applyCabinetParameters(item, parameters));
  assert.deepEqual([cabinet.thickness, horizontal.height, vertical.depth], [16, 16, 16]);
  assert.equal(slab, granite);
  assert.equal(oven, range);
  assert.equal(applyCabinetParameters(cabinet, parameters), cabinet);

  const parts = cutParts([cabinet, horizontal, slab]);
  const shelf = parts.find(part => part.part === 'Shelf');
  const door = parts.find(part => part.part === 'Door');
  const filler = parts.find(part => part.id === horizontal.id);
  assert.deepEqual([shelf.length, shelf.thickness, shelf.edgebanding, shelf.internalFinish], [550, 16, 0.8, 'Warm Ivory']);
  assert.deepEqual([door.core, door.edgebanding, door.externalFinish, door.internalFinish], ['BWP plywood', 1, 'Olive Green', 'Warm Ivory']);
  assert.deepEqual([filler.core, filler.edgebanding], ['BWP plywood', 1]);
  assert.equal(parts.find(part => part.id === slab.id).edgebanding, undefined);
  assert.match(cutCsv(parts), /"Core material","External finish","Internal finish","Edgebanding \(mm\)"/);
});

test('cabinet geometry shows both panel finishes and separates upper and lower handles', () => {
  const item = applyCabinetParameters(makeItem('wall', { finish: 'ivory', open: true }), parameters);
  const model = buildModel(item);
  try {
    const mesh = model.getObjectByName('door-1-1').children.find(child => child.isMesh);
    assert.deepEqual(mesh.material.map(material => material.color.getHexString()), ['e6ddca', '656d55']);
    const [inside, outside] = mesh.geometry.groups;
    assert.deepEqual([inside.count, outside.count], [6, 30]);
    assert.equal(mesh.geometry.getAttribute('normal').getZ(mesh.geometry.index.getX(inside.start)), -1);
    const profile = model.getObjectByName('door-1-1-handle').children[0];
    assert.equal(profile.material.color.getHexString(), '28292b');
    assert.equal(profile.rotation.z, Math.PI);
  } finally {
    disposeModel(model);
  }
  const pantry = applyCabinetParameters(makeItem('tall'), { ...parameters, upperHandle: 'none' });
  const handles = cabinetParts(pantry, catalogById.tall).filter(part => part.style === 'g-profile' || part.style === 'handle');
  assert.deepEqual(handles.map(part => [part.id, part.color, part.inverted]), [['door-1-1-handle', '#b09879', false]]);
});

test('project exports and saved cabinets retain their applied parameters', () => {
  const item = applyCabinetParameters(makeItem('wall'), parameters);
  const project = { ...emptyProject('Kitchen'), cabinetParameters: parameters, items: [item] };
  const file = serializeProject(project);
  assert.equal(JSON.parse(file).version, 9);
  assert.deepEqual(parseProjectFile(file), project);
  assert.throws(() => parseProjectFile(serializeProject({ ...project, cabinetParameters: { lowerHandle: 'bar' } })), /invalid cabinet parameters/);
  const custom = [createCabinetPreset(item, 'Main upper cabinet', 'Wall')];
  const library = loadModelLibrary({ getItem: () => JSON.stringify({ custom }) });
  assert.deepEqual(library.custom[0].item.cabinetOptions, item.cabinetOptions);
});
