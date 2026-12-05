import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cabinetParts, changeFrontAppearance } from '../src/cabinet-parts.js';
import { catalogById, cutParts, emptyProject, finishById, makeItem } from '../src/design.js';
import { buildModel, disposeModel } from '../src/models.js';
import { parseProjectFile, serializeProject } from '../src/project-file.js';

const parts = item => cabinetParts(item, catalogById[item.type]);
const front = (item, id) => parts(item).find(part => part.id === id);

test('a copied laminate stays on the chosen front in the scene, project file, and cut list', () => {
  const laminate = Object.values(finishById).find(finish => finish.kind === 'laminate');
  const item = makeItem('semi-double-frame', { finish: 'ivory', cabinetOptions: { externalFinish: 'charcoal', internalFinish: 'olive' } });
  const change = changeFrontAppearance(item, front(item, 'door-1-1'), 'externalFinish', laminate.id);
  const file = serializeProject({ ...emptyProject('Copied face finish'), items: [{ ...item, ...change }] });
  const [reopened] = parseProjectFile(file).items;
  assert.equal(JSON.parse(file).version, 11);
  assert.equal(front(reopened, 'door-1-1').externalFinish, laminate.id);
  assert.equal(front(reopened, 'door-1-2').externalFinish, 'charcoal');
  const group = buildModel(reopened);
  try {
    const face = group.getObjectByName('door-1-1');
    assert.equal(face.userData.frontId, face.name);
    assert.equal(face.children.find(child => child.isMesh).material[1].color.getHexString(), laminate.color.slice(1));
  } finally {
    disposeModel(group);
  }
  const doorRows = cutParts([reopened]).filter(part => part.part === 'Door');
  assert.equal(doorRows.length, 2);
  assert.ok(doorRows.some(part => part.quantity === 1 && part.externalFinish === laminate.name));
});

test('a copied handle preserves its profile and color on just one front and can restore a removed handle', () => {
  const item = makeItem('semi-double-frame', { finish: 'ivory', partEdits: { 'door-1-1-handle': { deleted: true, x: 15 } } });
  const source = makeItem('wall', { finish: 'ivory', cabinetOptions: { upperHandle: 'champagne' } });
  const sourceDoor = front(source, 'door-1-1');
  const change = changeFrontAppearance(item, front(item, 'door-1-1'), 'handle', sourceDoor.handle);
  const applied = { ...item, ...change };
  const hardware = front(applied, 'door-1-1-handle');
  assert.equal(hardware.style, 'g-profile');
  assert.equal(hardware.color, front(source, sourceDoor.handleId).color);
  assert.equal(hardware.frontId, 'door-1-1');
  assert.deepEqual(applied.partEdits['door-1-1-handle'], { x: 15 });
  assert.equal(front(applied, 'door-1-2').handle, 'aluminium');
  assert.equal(changeFrontAppearance(applied, front(applied, 'door-1-2'), 'handle', 'unknown'), null);
  const [reopened] = parseProjectFile(serializeProject({ ...emptyProject('Copied hardware'), items: [applied] })).items;
  assert.equal(front(reopened, 'door-1-1').handle, 'champagne');
});

test('lower doors and drawer fascias retain a copied upper bar pull after reopening', () => {
  const upper = makeItem('wall', { cabinetOptions: { upperHandle: 'bar' } });
  const source = front(upper, 'door-1-1');
  const hardware = front(upper, source.handleId);
  for (const [type, targetId, neighbourId] of [
    ['full-double-door', 'door-1-1', 'door-1-2'],
    ['full-three-drawer', 'drawer-1-face', 'drawer-2-face'],
  ]) {
    const item = makeItem(type);
    const change = changeFrontAppearance(item, front(item, targetId), 'handle', source.handle);
    const [saved] = parseProjectFile(serializeProject({ ...emptyProject('Copied bar pull'), items: [{ ...item, ...change }] })).items;
    const face = front(saved, targetId);
    const copied = front(saved, face.handleId);
    assert.equal(face.handle, 'bar');
    assert.equal(copied.style, hardware.style);
    assert.equal(copied.color, hardware.color);
    assert.equal(front(saved, neighbourId).handle, 'aluminium');
  }
});
