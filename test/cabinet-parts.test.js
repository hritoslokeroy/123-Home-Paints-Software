import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector3 } from 'three';
import { cabinetParts, changeCabinetPart } from '../src/cabinet-parts.js';
import { catalogById, cutParts, makeItem } from '../src/design.js';
import { buildModel, disposeModel } from '../src/models.js';
import { underCabinetLights } from '../src/render/fixtures.js';
import { modelEuler } from '../src/viewport-math.js';

test('a rotated cabinet hinges its doors outward and applies individual part edits', () => {
  const cabinet = makeItem('wall', { width: 720, finish: 'ivory', rotation: 90 });
  const closed = buildModel(cabinet);
  const opened = buildModel({ ...cabinet, open: true, partEdits: { 'shelf-1': { y: 70 }, back: { deleted: true } } });
  try {
    const name = 'door-1-1';
    assert.ok(closed.getObjectByName(name).position.equals(opened.getObjectByName(name).position));
    const faceCenter = model => {
      const face = model.getObjectByName(name).children.find(child => child.isMesh);
      return model.worldToLocal(face.getWorldPosition(new Vector3()));
    };
    assert.ok(faceCenter(opened).z - faceCenter(closed).z > 0.15);
    const shift = opened.getObjectByName('shelf-1').position.y - closed.getObjectByName('shelf-1').position.y;
    assert.ok(Math.abs(shift - 0.07) < 1e-8);
    assert.equal(opened.getObjectByName('back'), undefined);
    assert.ok(opened.getObjectByName('door-1-1-handle'));
  } finally {
    disposeModel(closed);
    disposeModel(opened);
  }
});

test('drawers carry their box pieces as they extend', () => {
  const drawer = makeItem('drawer');
  const closed = cabinetParts(drawer, catalogById.drawer);
  const opened = cabinetParts({ ...drawer, open: true }, catalogById.drawer);
  assert.equal(closed.find(part => part.id === 'drawer-1').position[2], 0);
  assert.ok(opened.find(part => part.id === 'drawer-1').position[2] > 300);
  const boxSide = opened.find(part => part.id === 'drawer-1-left');
  assert.equal(boxSide.parent, 'drawer-1');
  assert.deepEqual(boxSide, closed.find(part => part.id === 'drawer-1-left'));
});

test('lower cabinet doors and drawer fascias have flat fronts and aluminium edge pulls', () => {
  for (const type of ['base', 'drawer', 'sink', 'island', 'console', 'semi-single-frame', 'semi-double-frame', 'semi-three-drawer', 'semi-two-drawer']) {
    const parts = cabinetParts(makeItem(type, { width: 850 }), catalogById[type]);
    const fronts = parts.filter(part => part.cut?.[0] === 'Door' || part.cut?.[0] === 'Drawer front');
    const handles = parts.filter(part => part.id.endsWith('-handle'));
    assert.ok(fronts.length > 0, type);
    assert.equal(handles.length, fronts.length, type);
    for (const front of fronts) {
      const handle = handles.find(part => part.parent === front.id);
      assert.equal(front.style, 'slab', type);
      assert.equal(handle?.style, 'g-profile', type);
      assert.equal(handle.position[1], front.size[1] / 2, type);
      assert.equal(handle.length, front.size[0] - 4, type);
    }
  }
});

test('SEMI frames have clear openings and the single door can hinge on either side', () => {
  const item = makeItem('semi-single-frame', { finish: 'ivory', open: true });
  const left = cabinetParts(item, catalogById[item.type]);
  const right = cabinetParts({ ...item, hingeSide: 'right' }, catalogById[item.type]);
  assert.equal(left.filter(part => part.id.startsWith('frame-')).length, 4);
  assert.ok(!left.some(part => part.id === 'back' || part.id.startsWith('shelf')));
  const leftDoor = left.find(part => part.id === 'door-1-1');
  const rightDoor = right.find(part => part.id === 'door-1-1');
  assert.ok(leftDoor.position[0] < 0 && leftDoor.yaw < 0);
  assert.ok(rightDoor.position[0] > 0 && rightDoor.yaw > 0);
  const double = cabinetParts(makeItem('semi-double-frame', { width: 600 }), catalogById['semi-double-frame']);
  assert.equal(double.filter(part => part.openable).length, 2);
});

test('FULL cabinet doors keep their configured count and swing within their own bays', () => {
  const doorAngles = {
    'full-single-door': [-84], 'full-double-door': [-84, 84],
    'full-three-door': [-84, -84, 84], 'full-four-door': [-84, 84, -84, 84],
  };
  for (const [type, angles] of Object.entries(doorAngles)) {
    const item = makeItem(type, { width: 1200, open: true });
    const parts = cabinetParts(item, catalogById[type]);
    const doors = parts.filter(part => part.openable);
    assert.deepEqual(doors.map(door => door.yaw), angles);
    assert.ok(parts.some(part => part.id === 'back'));
    assert.equal(parts.filter(part => part.cut?.[0] === 'Internal divider').length, doors.length > 2 ? 1 : 0);
    assert.equal(parts.some(part => part.id === 'shelf-1'), doors.length <= 2);
    assert.ok(doors.every(door => parts.find(part => part.parent === door.id)?.style === 'g-profile'));
  }
  const item = makeItem('full-single-door', { open: true, hingeSide: 'right' });
  assert.equal(cabinetParts(item, catalogById[item.type]).find(part => part.openable).yaw, 84);
});

test('all six FULL models have a continuous wooden skirting and raised cabinet bottom', () => {
  const types = ['full-single-door', 'full-double-door', 'full-three-door', 'full-four-door', 'full-two-drawer', 'full-three-drawer'];
  for (const type of types) {
    const item = makeItem(type);
    const parts = cabinetParts(item, catalogById[type]);
    for (const side of ['left', 'right', 'front', 'back']) {
      const skirting = parts.find(part => part.id === `skirting-${side}`);
      assert.equal(skirting.material, 'skirting', type);
      assert.equal(skirting.position[1] - skirting.size[1] / 2, 0, type);
    }
    assert.equal(parts.find(part => part.id === 'bottom').position[1] - item.thickness / 2, 90, type);
    assert.equal(parts.find(part => part.id === 'toe-kick'), undefined, type);
  }
});

test('the narrow pullout moves its fascia and trays without adding feet', () => {
  const item = makeItem('semi-pullout');
  const parts = cabinetParts(item, catalogById[item.type]);
  const opened = cabinetParts({ ...item, open: true }, catalogById[item.type]);
  assert.ok(opened.find(part => part.id === 'pullout').position[2] > 300);
  assert.deepEqual(parts.find(part => part.id === 'pullout-face'), opened.find(part => part.id === 'pullout-face'));
  assert.equal(parts.filter(part => part.cut?.[0] === 'Pullout tray bottom').length, 2);
  assert.equal(parts.find(part => part.id === 'pullout-handle').style, 'g-profile');
  assert.ok(!parts.some(part => /leg|toe|countertop/.test(part.id)));
  assert.equal(parts.find(part => part.id === 'bottom').position[1] - item.thickness / 2, 0);
});

test('the lower pantry pull is an aluminium extrusion attached to a plain door', () => {
  const item = makeItem('tall', { finish: 'ivory', open: true });
  const model = buildModel(item);
  try {
    const door = model.getObjectByName('door-1-1');
    assert.equal(door.children.filter(child => child.isMesh).length, 1);
    const profile = model.getObjectByName('door-1-1-handle');
    assert.equal(profile.parent, door);
    assert.equal(profile.children[0].geometry.type, 'ExtrudeGeometry');
    assert.ok(profile.children[0].material.metalness > 0.6);
    assert.equal(model.getObjectByName('door-2-1').children.filter(child => child.isMesh).length, 1);
  } finally {
    disposeModel(model);
  }
});

test('resizing a single panel updates its mesh and cut dimensions in the panel’s grain orientation', () => {
  const cabinet = makeItem('wall', { finish: 'ivory', partEdits: { 'side-left': { x: 18 } } });
  const resized = { ...cabinet, ...changeCabinetPart(cabinet, 'side-left', { width: 24, height: 620, depth: 295 }) };
  const model = buildModel(resized);
  try {
    const left = model.getObjectByName('side-left');
    const right = model.getObjectByName('side-right');
    assert.deepEqual(left.children[0].scale.toArray(), [0.024, 0.62, 0.295]);
    assert.deepEqual(right.children[0].scale.toArray(), [0.018, 0.7, 0.322]);
    assert.ok(Math.abs(left.position.x - left.userData.partOrigin.x - 0.018) < 1e-9);
    assert.deepEqual(cutParts([resized]).filter(part => part.part === 'Side panel')
      .map(part => [part.length, part.width, part.thickness, part.quantity]), [[620, 295, 24, 1], [700, 322, 18, 1]]);
    assert.equal(changeCabinetPart(resized, 'side-left', { width: 24 }), null);
  } finally {
    disposeModel(model);
  }
});

test('resized cabinet doors keep their hinge and the edge pull follows the resized front', () => {
  const item = makeItem('full-single-door', { open: true, hingeSide: 'right' });
  const template = catalogById[item.type];
  const originalDoor = cabinetParts(item, template).find(part => part.id === 'door-1-1');
  const resized = cabinetParts({ ...item, partEdits: { 'door-1-1': { width: 398, height: 700, depth: 22 } } }, template);
  const door = resized.find(part => part.id === originalDoor.id);
  const handle = resized.find(part => part.parent === door.id);
  assert.deepEqual(door.position, originalDoor.position);
  assert.equal(door.yaw, originalDoor.yaw);
  assert.equal(door.center + door.size[0] / 2, 0);
  assert.equal(handle.position[0], door.center);
  assert.equal(handle.position[1], 350);
  assert.equal(handle.length, 394);
});

test('independent slab extensions keep the sink centred on the base cabinet', () => {
  const cabinet = makeItem('base', { countertop: { material: 'black-granite', left: 125, right: 45, thickness: 20 }, sink: true });
  const parts = cabinetParts(cabinet, catalogById.base);
  const find = id => parts.find(part => part.id === id);
  const top = find('countertop');
  assert.deepEqual(top.cut, ['Countertop', 770, 620, 20, 'Black Granite']);
  assert.equal(top.position[0], -40);
  assert.equal(top.cutout[2], 40);
  assert.equal(find('sink-bowl').parent, 'countertop');
  assert.equal(top.position[0] + find('sink-bowl').position[0], 0);
  assert.ok(find('top').cutout);
  const flat = cabinetParts({ ...cabinet, sink: false }, catalogById.base);
  assert.equal(flat.find(part => part.id === 'countertop').cutout, null);
  assert.ok(!flat.some(part => part.id === 'sink-bowl'));
});

test('resizing a slab respects the sink opening and keeps it at the new slab surface', () => {
  const item = makeItem('base', {
    countertop: { material: 'black-granite', left: 125, right: 45 }, sink: true,
    partEdits: { countertop: { width: 180, height: 55, depth: 200 } },
  });
  const parts = cabinetParts(item, catalogById.base);
  const top = parts.find(part => part.id === 'countertop');
  const faucet = parts.find(part => part.id === 'faucet');
  assert.deepEqual(top.size, [472, 55, 374]);
  assert.deepEqual(top.cut, ['Countertop', 472, 374, 55, 'Black Granite']);
  assert.equal(top.position[1] + faucet.position[1], item.height);
});

test('strip lighting follows the transformed upper cabinet bottom panel', () => {
  const item = makeItem('wall', {
    finish: 'ivory', rotation: 70, rotationX: 18, rotationZ: 25, partEdits: { bottom: { y: 36, z: 10 } },
  });
  const model = buildModel(item);
  const removed = buildModel({ ...item, partEdits: { bottom: { deleted: true } } });
  try {
    const strip = model.getObjectByName('under-cabinet-strip');
    assert.equal(strip.parent.name, 'bottom');
    const [light] = underCabinetLights(model, false);
    const down = new Vector3(0, -1, 0).applyEuler(modelEuler(item));
    assert.ok(new Vector3(...light.normal).distanceTo(down) < 1e-8);
    assert.deepEqual(light.center, strip.getWorldPosition(new Vector3()).toArray());
    assert.ok(light.radiance[0] > light.radiance[1] && light.radiance[1] > light.radiance[2]);
    assert.deepEqual(underCabinetLights(removed, false), []);
    assert.deepEqual(underCabinetLights(model, true), []);
  } finally {
    disposeModel(model);
    disposeModel(removed);
  }
});
