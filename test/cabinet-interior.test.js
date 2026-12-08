import assert from 'node:assert/strict';
import { test } from 'node:test';
import { adjustCabinetPanelGap, cabinetInteriorLayout, setCabinetCompartmentFront, splitCabinetCompartment } from '../src/cabinet-interior.js';
import { cabinetParts, changeCabinetPart, partOffset } from '../src/cabinet-parts.js';
import { catalogById, cutParts, emptyProject, makeItem } from '../src/design.js';
import { parseProjectFile, serializeProject } from '../src/project-file.js';

test('panel gap edits move the split and fit its board within all six sides of the parent opening', () => {
  const template = catalogById['full-single-door'];
  let item = makeItem(template.id);
  const opening = cabinetInteriorLayout(item, template).compartments[0];
  item = { ...item, ...splitCabinetCompartment(item, template, opening.id, 'horizontal') };
  for (const [side, amount] of [['bottom', 123], ['left', 20], ['right', 30], ['back', 24], ['front', 46]]) {
    item = { ...item, ...adjustCabinetPanelGap(item, template, opening.id, side, amount) };
  }
  const layout = cabinetInteriorLayout(item, template);
  const panel = layout.panels.find(part => !part.stock);
  const gaps = Object.fromEntries(panel.gaps.map(({ side, value }) => [side, value]));
  assert.deepEqual(gaps, { bottom: 123, top: opening.top - opening.bottom - item.thickness - 123, left: 20, right: 30, back: 24, front: 46 });
  assert.equal(layout.compartments.find(entry => entry.id === `${opening.id}a`).top, opening.bottom + 123);
  const parts = cabinetParts(item, template);
  const board = parts.find(part => part.id === panel.partId);
  const [width, thickness, depth] = board.size;
  assert.equal(board.parametric, true);
  assert.equal(changeCabinetPart(item, panel.partId, { width: width + 30, x: 80 }), null);
  assert.deepEqual([width, thickness, depth], [opening.right - opening.left - 50, item.thickness, opening.front - opening.back - 70]);
  const cut = cutParts([item]).find(part => part.part === 'Interior shelf');
  assert.deepEqual([cut.length, cut.width, cut.thickness], [width, depth, thickness]);
});

test('custom doors and drawers fit their opening, open with the cabinet and round-trip through project files', () => {
  const template = catalogById['full-four-door'];
  let item = makeItem(template.id);
  const [first, second] = cabinetInteriorLayout(item, template).compartments;
  item = { ...item, ...splitCabinetCompartment(item, template, first.id, 'vertical') };
  const [left, right] = cabinetInteriorLayout(item, template).compartments;
  item = { ...item, ...setCabinetCompartmentFront(item, template, left.id, 'door') };
  item = { ...item, ...setCabinetCompartmentFront(item, template, right.id, 'drawer') };
  const after = cabinetInteriorLayout(item, template);
  assert.ok(after.compartments.some(compartment => compartment.id === second.id && compartment.frontType === null));
  const closed = cabinetParts(item, template);
  const open = cabinetParts({ ...item, open: true }, template);
  const doorId = `interior-${left.id}-door`, drawerId = `interior-${right.id}-drawer`;
  assert.equal(closed.find(part => part.id === doorId).yaw, 0);
  assert.notEqual(open.find(part => part.id === doorId).yaw, 0);
  assert.equal(closed.find(part => part.id === drawerId).position[2], 0);
  assert.ok(open.find(part => part.id === drawerId).position[2] > 0);
  assert.ok(closed.some(part => part.id === 'door-1-3'));
  assert.ok(!closed.some(part => part.id === 'door-1-1'));
  assert.ok(cutParts([item]).some(part => part.part === 'Drawer bottom'));

  const saved = serializeProject({ ...emptyProject('Custom storage'), items: [item] });
  assert.equal(JSON.parse(saved).version, 12);
  assert.deepEqual(parseProjectFile(saved).items[0].cabinetInterior, item.cabinetInterior);
  item.partEdits = { [doorId]: { externalFinish: 'walnut' }, 'side-left': { width: 20 } };
  const removed = { ...item, ...changeCabinetPart(item, `interior-${first.id}-panel`, { deleted: true }) };
  assert.ok(cabinetParts(removed, template).some(part => part.id === 'door-1-1'));
  assert.deepEqual(removed.cabinetInterior, {});
  assert.deepEqual(removed.partEdits, { 'side-left': { width: 20 } });
});

test('editing an axis gap clamps it to leave room for both children, including a fitted drawer', () => {
  const template = catalogById['full-double-door'];
  let item = makeItem(template.id);
  const opening = cabinetInteriorLayout(item, template).compartments[0];
  item = { ...item, ...splitCabinetCompartment(item, template, opening.id, 'vertical') };
  const drawerRegion = cabinetInteriorLayout(item, template).compartments[0];
  item = { ...item, ...setCabinetCompartmentFront(item, template, drawerRegion.id, 'drawer') };
  item = { ...item, ...adjustCabinetPanelGap(item, template, opening.id, 'left', 0) };
  const drawer = cabinetInteriorLayout(item, template).compartments[0];
  assert.equal(drawer.right - drawer.left, 80);
  assert.equal(drawer.frontType, 'drawer');
});

test('the interior editor uses the measured stock shelf and saves both movement and edge edits', () => {
  const template = catalogById.wall;
  let item = makeItem(template.id, { partEdits: { 'shelf-1': { y: 15, depth: 270, z: -4 } } });
  const shelf = () => cabinetInteriorLayout(item, template).panels.find(panel => panel.id === 'shelf-1');
  const gap = side => shelf().gaps.find(entry => entry.side === side).value;
  const start = shelf();
  const distanceToNextShelf = start.gaps.find(entry => entry.side === 'top').value;
  item = { ...item, ...adjustCabinetPanelGap(item, template, start.id, 'bottom', gap('bottom') + 35) };
  assert.equal(gap('top'), distanceToNextShelf - 35);
  item = { ...item, ...adjustCabinetPanelGap(item, template, start.id, 'front', gap('front') + 10) };
  assert.equal(shelf().front, start.front - 10);
  assert.equal(shelf().back, start.back);
  const board = cabinetParts(item, template).find(part => part.id === start.id);
  const offset = partOffset(item, board.id);
  assert.equal(board.position[1] + offset.y + board.size[1] / 2, shelf().top);
  assert.equal(board.position[2] + offset.z + board.size[2] / 2, shelf().front);

  const saved = parseProjectFile(serializeProject({ ...emptyProject('Adjusted shelves'), items: [item] })).items[0];
  assert.deepEqual(saved.partEdits, item.partEdits);
});

test('moving a stock divider leaves room for custom shelves and drawers in adjoining compartments', () => {
  const template = catalogById['full-four-door'];
  let item = makeItem(template.id);
  const [left] = cabinetInteriorLayout(item, template).compartments;
  item = { ...item, ...splitCabinetCompartment(item, template, left.id, 'vertical') };
  item = { ...item, ...setCabinetCompartmentFront(item, template, `${left.id}b`, 'drawer') };
  const stock = cabinetInteriorLayout(item, template).panels.find(panel => panel.partId === 'divider-1');
  const adjusted = { ...item, ...adjustCabinetPanelGap(item, template, stock.id, 'left', 1) };
  const layout = cabinetInteriorLayout(adjusted, template);
  const moved = layout.panels.find(panel => panel.id === stock.id);
  assert.equal(moved.left - layout.bounds.left, 30 + item.thickness + 80);
  const drawer = layout.compartments.find(compartment => compartment.id === `${left.id}b`);
  assert.equal(drawer.frontType, 'drawer');
  assert.equal(drawer.right - drawer.left, 80);
  assert.ok(cabinetParts(adjusted, template).some(part => part.id === `interior-${left.id}b-drawer`));
});
