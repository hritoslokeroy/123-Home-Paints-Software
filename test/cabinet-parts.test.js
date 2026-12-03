import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector3 } from 'three';
import { cabinetParts } from '../src/cabinet-parts.js';
import { catalogById, makeItem } from '../src/design.js';
import { buildModel, disposeModel } from '../src/models.js';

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
