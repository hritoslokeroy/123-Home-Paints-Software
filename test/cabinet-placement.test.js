import assert from 'node:assert/strict';
import { test } from 'node:test';
import { adjacentPlacement, cabinetGaps, findFloorPlacement, measuredGap, moveForGap } from '../src/cabinet-placement.js';
import { emptyProject, makeItem } from '../src/design.js';
import { slabPoint } from '../src/granite-build.js';

const base = changes => makeItem('full-double-door', changes);
const dimensions = gaps => Object.fromEntries(gaps.map(gap => [gap.side, [measuredGap(gap.amount), gap.name]]));

test('editable gaps use the nearest surface in every direction and translate only the chosen axis', () => {
  const selected = base({ name: 'Selected cabinet' });
  const neighbor = base({ name: 'Neighbor', x: 1050 });
  const stacked = makeItem('wall', { name: 'Upper cabinet', elevation: 1500 });
  const project = { ...emptyProject('Gap test'), items: [selected, neighbor, stacked] };
  const gaps = cabinetGaps(selected, project);
  assert.deepEqual(dimensions(gaps), {
    left: [2200, 'Left wall'], right: [250, 'Neighbor'], below: [0, 'Floor'], above: [630, 'Upper cabinet'],
    back: [1770, 'Back wall'], front: [1770, 'Front wall'],
  });
  const nearer = { ...selected, ...moveForGap(selected, gaps, 'right', 125) };
  const farther = { ...nearer, ...moveForGap(nearer, cabinetGaps(nearer, project), 'right', 300) };
  assert.equal(nearer.x, 125);
  assert.equal(farther.x, -50);
  assert.equal(measuredGap(cabinetGaps(farther, project).find(gap => gap.side === 'right').amount), 300);
  assert.deepEqual(moveForGap(selected, gaps, 'below', 75), { elevation: 75 });
  assert.equal(moveForGap(selected, gaps, 'below', 650), null);
  assert.equal(neighbor.x, 1050);
});

test('overlaps can be cleared and a shortened wall is measured only along its actual span', () => {
  const selected = base({});
  const neighbor = base({ name: 'Overlapping cabinet', x: 600 });
  const project = { ...emptyProject('Shortened wall'), items: [selected, neighbor] };
  project.room.structure = { wallRuns: { left: { start: 600, end: 1700 } } };
  const gaps = cabinetGaps(selected, project);
  assert.equal(gaps.find(gap => gap.side === 'left'), undefined);
  assert.deepEqual(dimensions(gaps).right, [-200, 'Overlapping cabinet']);
  const changes = moveForGap(selected, gaps, 'right', 0);
  assert.deepEqual(changes, { x: -200 });
  assert.equal(dimensions(cabinetGaps({ ...selected, ...changes }, project)).right[0], 0);
});

test('editing a clearance to a rotated cabinet uses its projected contact distance', () => {
  const selected = base({});
  const neighbor = base({ name: 'Angled cabinet', x: 1400, rotation: 45 });
  const project = { ...emptyProject('Angled fit'), items: [selected, neighbor] };
  const gaps = cabinetGaps(selected, project);
  assert.deepEqual(dimensions(gaps).right, [519.2, neighbor.name]);
  const moved = { ...selected, ...moveForGap(selected, gaps, 'right', 125) };
  assert.deepEqual(dimensions(cabinetGaps(moved, project)).right, [125, neighbor.name]);
});

test('adjacent placement follows the target yaw and aligns the backs of side-by-side cabinets', () => {
  const item = base({ width: 600, depth: 500, elevation: 75 });
  const target = base({ x: 450, z: -300, rotation: 90 });
  assert.deepEqual(adjacentPlacement(item, target, 'left'), { x: 470, z: 350 });
  assert.deepEqual(adjacentPlacement(item, target, 'right'), { x: 470, z: -950 });
  assert.deepEqual(adjacentPlacement(item, target, 'front'), { x: 1030, z: -300 });
  assert.deepEqual(adjacentPlacement(item, target, 'back'), { x: -130, z: -300 });
  assert.equal(adjacentPlacement(item, item, 'right'), null);
});

test('vertical placement stacks cabinet bodies flush and rejects placements below floor level', () => {
  const item = base({ x: 1250, z: 600, rotation: 90 });
  const target = makeItem('wall', { x: -550, z: 400, elevation: 1500 });
  const above = adjacentPlacement(item, target, 'above');
  const below = adjacentPlacement(item, target, 'below');
  assert.deepEqual(above, { x: -550, z: 400, elevation: 2200 });
  assert.deepEqual(below, { x: -550, z: 400, elevation: 630 });
  assert.equal(adjacentPlacement(item, { ...target, elevation: 0 }, 'below'), null);
  const project = { ...emptyProject('Stacked cabinets'), items: [item, target] };
  assert.deepEqual(dimensions(cabinetGaps({ ...item, ...above }, project)).below, [0, target.name]);
  assert.deepEqual(dimensions(cabinetGaps({ ...item, ...below }, project)).above, [0, target.name]);
});

test('new models sample different points while staying within the rotated floor', () => {
  const project = emptyProject('Rotated floor');
  const angle = 38;
  project.room.structure = { floorAngle: angle, perimeter: { back: false, left: false, right: false, front: false } };
  const item = makeItem('wall');
  const placements = [0.05, 0.95].map(value => findFloorPlacement(item, project, () => value));
  assert.notDeepEqual(...placements);
  for (const { x, z } of placements) {
    for (const signX of [-1, 1]) for (const signZ of [-1, 1]) {
      const [u, v] = slabPoint(x + signX * item.width / 2, z + signZ * item.depth / 2, -angle);
      assert.ok(Math.abs(u) <= project.room.width / 2);
      assert.ok(Math.abs(v) <= project.room.depth / 2);
    }
  }
});

test('new cabinets skip occupied footprints even at different elevations', () => {
  const project = emptyProject('Crowded kitchen');
  const item = base({});
  const fixed = base({ elevation: 1500 });
  project.room.structure = {
    partitions: [{ id: 'wall', x: 1250, z: 0, length: 850, thickness: 120, angle: 37 }],
    pillars: [{ id: 'pillar', x: -1400, z: 0, width: 350, depth: 350 }],
  };
  project.items = [fixed];
  const span = project.room.width - item.width;
  const samples = [-1400, 1250, 0, -2000].flatMap(x => [0.5 + x / span, 0.5]);
  const placed = findFloorPlacement(item, project, () => samples.shift());
  assert.equal(placed?.x, -2000);
  assert.ok(Math.abs(placed.z) < 10);
  assert.equal(samples.length, 0);
});

test('placement finds narrow openings and includes a cabinet countertop overhang', () => {
  const project = emptyProject('Narrow bay');
  project.room = { ...project.room, width: 2200, depth: 2200 };
  const panel = changes => makeItem('horizontal-plywood-filler', { depth: 2200, ...changes });
  project.items = [panel({ x: -630, width: 940 }), panel({ x: 785, width: 630 })];
  const item = base({ width: 600 });
  const placed = findFloorPlacement(item, project, () => 0.25);
  assert.ok(placed && placed.x >= 140 && placed.x <= 170);
  const extended = makeItem('base', { countertop: { left: 25, right: 25 } });
  assert.equal(findFloorPlacement(extended, project, () => 0.25), null);
  project.items = [panel({ width: 2200 })];
  assert.equal(findFloorPlacement(item, project, () => 0.4), null);
});
