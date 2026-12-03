import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cutCsv, cutParts, makeItem, sampleProject } from '../src/design.js';

test('changing cabinet width, thickness, or finish updates the panel schedule', () => {
  const island = makeItem('island', { width: 2100, depth: 950, thickness: 20, finish: 'ivory' });
  const parts = cutParts([island]);
  const side = parts.find(part => part.part === 'Side panel');
  const bottom = parts.find(part => part.part === 'Top and bottom');
  const top = parts.find(part => part.part === 'Countertop');
  assert.deepEqual([side.quantity, side.length, side.width, side.thickness, side.material], [2, 800, 930, 20, 'Warm Ivory']);
  assert.equal(bottom.length, 2060);
  assert.deepEqual([top.length, top.width, top.thickness], [2210, 1050, 30]);
});

test('the example generates positive panel dimensions and excludes premade appliances and stools', () => {
  const project = sampleProject();
  const parts = cutParts(project.items);
  assert.equal(new Set(parts.map(part => part.id)).size, 11);
  assert.ok(parts.every(part => part.length > 0 && part.width > 0 && part.quantity > 0));
  assert.ok(!parts.some(part => ['range', 'stool-a', 'stool-b'].includes(part.id)));
});

test('CSV includes millimeter units and quotes module names', () => {
  const cabinet = makeItem('base', { name: 'Cabinet, "A"' });
  const csv = cutCsv(cutParts([cabinet]));
  assert.match(csv, /"Length \(mm\)","Width \(mm\)","Thickness \(mm\)"/);
  assert.match(csv, /"Cabinet, ""A""","Side panel"/);
});

test('CSV treats formula-like names from imported projects as text', () => {
  const cabinet = makeItem('base', { name: ' =1+2' });
  assert.match(cutCsv(cutParts([cabinet])), /"' =1\+2","Side panel"/);
});

test('opening and moving parts keeps cut sizes, while deleting parts updates the quantities', () => {
  const cabinet = makeItem('drawer');
  const open = { ...cabinet, open: true, partEdits: { 'drawer-1': { z: 100 }, 'side-right': { x: 35 } } };
  assert.deepEqual(cutParts([open]), cutParts([cabinet]));

  open.partEdits['drawer-2'] = { deleted: true };
  open.partEdits['side-left'] = { deleted: true };
  const quantities = Object.fromEntries(cutParts([open]).map(part => [part.part, part.quantity]));
  assert.deepEqual([quantities['Drawer front'], quantities['Drawer box side'], quantities['Drawer bottom']], [2, 4, 2]);
  assert.equal(quantities['Side panel'], 1);
});

test('unequal SEMI drawer fronts export by size and material', () => {
  const unit = makeItem('semi-three-drawer', { drawerRatios: [1, 1, 2] });
  const parts = cutParts([unit]);
  const fronts = parts.filter(part => part.part === 'Drawer front');
  assert.deepEqual(fronts.map(part => [part.width, part.quantity, part.material]), [[208, 2, 'Smoked Walnut'], [417, 1, 'Smoked Walnut']]);
  assert.equal(parts.find(part => part.part === 'Side panel').material, 'Warm Ivory');
  assert.ok(parts.every(part => part.part !== 'Toe kick'));
  const two = cutParts([makeItem('semi-two-drawer')]).filter(part => part.part === 'Drawer front');
  assert.equal(two.reduce((sum, part) => sum + part.quantity, 0), 2);
});

test('a FULL cabinet cut list includes wooden skirting and keeps drawer fronts separate', () => {
  const cabinet = makeItem('full-three-drawer', { finish: 'olive' });
  const parts = cutParts([cabinet]);
  const skirting = parts.filter(part => part.part.startsWith('Skirting'));
  assert.deepEqual(skirting.map(part => [part.length, part.width, part.thickness, part.material, part.quantity]), [
    [580, 90, 18, 'Smoked Walnut', 2], [444, 90, 18, 'Smoked Walnut', 2],
  ]);
  assert.deepEqual(parts.filter(part => part.part === 'Drawer front').map(part => [part.width, part.material, part.quantity]), [
    [191, 'Olive Green', 2], [382, 'Olive Green', 1],
  ]);
});

test('standalone fillers and granite record their face sizes, thickness and material', () => {
  const panels = [
    makeItem('horizontal-plywood-filler', { width: 820, height: 24, depth: 78 }),
    makeItem('vertical-plywood-filler', { width: 65, height: 910, depth: 20 }),
    makeItem('vertical-granite-slab', { width: 450, height: 1580, depth: 25, granite: 'brown-granite', rotation: 90 }),
  ];
  assert.deepEqual(cutParts(panels).map(part => [part.length, part.width, part.thickness, part.material, part.quantity]), [
    [820, 78, 24, 'Plywood', 1], [910, 65, 20, 'Plywood', 1], [1580, 450, 25, 'Brown Granite', 1],
  ]);
});
