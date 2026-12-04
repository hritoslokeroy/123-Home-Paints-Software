import assert from 'node:assert/strict';
import { test } from 'node:test';
import { catalogById, cutCsv, cutParts, emptyProject, makeItem } from '../src/design.js';
import { builtGraniteType, detectGraniteRuns, fittedGranite, graniteLevels, graniteOutline, granitePieces, savedGraniteRuns } from '../src/granite-build.js';
import { parseProjectFile, serializeProject } from '../src/project-file.js';

const material = 'grey-granite', thickness = 40;
const generate = runs => granitePieces(graniteLevels(runs), { material, thickness }).map(piece => makeItem(builtGraniteType, piece));

test('detecting a right-angle run makes a concave slab and keeps the island separate', () => {
  const cabinets = [
    makeItem('base', { x: -600, z: -300 }), makeItem('drawer', { x: 80, z: -300 }),
    makeItem('base', { x: -600, z: 300, rotation: 90 }), makeItem('island', { x: 1500, z: 1300 }),
    makeItem('wall', { x: 0, z: -300 }), makeItem('base', { x: 0, z: 500, rotationX: 10 }),
  ];
  const runs = detectGraniteRuns(cabinets, catalogById);
  const [counter, island] = generate(runs);
  assert.equal(runs.length, 4);
  assert.equal(counter.slabRuns.length, 3);
  assert.equal(island.slabRuns.length, 1);
  assert.equal(counter.elevation, 860);
  assert.equal(island.elevation, 880);
  const [[outline]] = graniteOutline(counter);
  const area = outline.slice(1).reduce((sum, [x, z], index) => sum + outline[index][0] * z - x * outline[index][1], 0) / 2;
  assert.ok(outline.length > 5);
  assert.ok(Math.abs(area) < counter.width * counter.depth * 0.9);
  assert.equal(fittedGranite([...cabinets, counter, island], catalogById).covers.size, 4);
});

test('generated granite keeps live sink cutouts in the outline and exports as one slab', () => {
  const sink = makeItem('sink', { width: 900, rotation: 90 });
  const runs = detectGraniteRuns([sink], catalogById);
  runs[0].width += 100;
  const [slab] = generate(runs);
  const project = { ...emptyProject('Stone and sink'), items: [sink, slab] };
  const raw = serializeProject(project);
  const reopened = parseProjectFile(raw);
  assert.equal(JSON.parse(raw).version, 10);
  const loadedRuns = savedGraniteRuns(reopened.items);
  assert.deepEqual(loadedRuns, runs);
  const fitted = fittedGranite(reopened.items, catalogById);
  assert.equal(fitted.covers.get(sink.id).id, slab.id);
  assert.equal(graniteOutline(slab, fitted.holes.get(slab.id))[0].length, 2);
  const rows = cutParts(reopened.items);
  const stones = rows.filter(row => /granite|countertop/i.test(row.part));
  assert.equal(stones.length, 1);
  assert.equal(stones[0].thickness, thickness);
  assert.match(stones[0].outline, / \| /);
  assert.match(cutCsv(rows), /Outline X,Z \(mm\)/);
  assert.equal(fittedGranite([{ ...sink, sink: false }, slab], catalogById).holes.size, 0);
});
