import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector3 } from 'three';
import { cabinetParts } from '../src/cabinet-parts.js';
import { catalogById, makeItem } from '../src/design.js';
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
  for (const type of ['base', 'drawer', 'sink', 'island', 'console']) {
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
