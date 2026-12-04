import polygonClipping from 'polygon-clipping';
import { cabinetParts } from './cabinet-parts.js';

export const builtGraniteType = 'built-granite-countertop';
export const slabLimits = { size: [1, 24000], position: [-24000, 24000], top: [12, 8500], thickness: [12, 100] };
export const maxSlabRuns = 128;

const radians = angle => angle * Math.PI / 180;
const wrap = angle => (Math.round(angle) % 360 + 360) % 360;

export function slabPoint(x, z, angle, originX = 0, originZ = 0) {
  const sine = Math.sin(radians(angle)), cosine = Math.cos(radians(angle));
  return [originX + x * cosine + z * sine, originZ + z * cosine - x * sine];
}

export function slabRectangle({ x, z, width, depth, angle }) {
  const ring = [[-width / 2, -depth / 2], [width / 2, -depth / 2], [width / 2, depth / 2], [-width / 2, depth / 2]]
    .map(([u, v]) => slabPoint(u, v, angle, x, z).map(value => Math.round(value * 1000) / 1000));
  return [...ring, ring[0]];
}

function unionRuns(runs) {
  return runs.length ? polygonClipping.union(...runs.map(run => [slabRectangle(run)])) : [];
}

export function graniteLevels(runs) {
  const levels = new Map();
  for (const run of runs) {
    const height = Math.round(run.top);
    const level = levels.get(height) ?? [];
    level.push(run);
    levels.set(height, level);
  }
  return [...levels].map(([top, sections]) => ({ top, runs: sections, polygons: unionRuns(sections) }));
}

export function supportsGranite(item, catalogue) {
  return catalogue[item.type]?.category === 'Base' && !item.rotationX && !item.rotationZ;
}

function joinCabinetGaps(runs) {
  const aligned = runs.filter(run => run.angle % 90 === 0);
  const halfSpan = (run, axis) => run[(run.angle % 180 === 0) === (axis === 'x') ? 'width' : 'depth'] / 2;
  for (const [index, first] of aligned.entries()) {
    for (const second of aligned.slice(index + 1)) {
      if (first.top !== second.top) continue;
      for (const [axis, across] of [['x', 'z'], ['z', 'x']]) {
        const [from, to] = first[axis] < second[axis] ? [first, second] : [second, first];
        const gap = to[axis] - halfSpan(to, axis) - from[axis] - halfSpan(from, axis);
        const overlap = Math.min(from[across] + halfSpan(from, across), to[across] + halfSpan(to, across))
          - Math.max(from[across] - halfSpan(from, across), to[across] - halfSpan(to, across));
        if (gap <= 0 || gap > 75 || overlap < 80) continue;
        const extendsWidth = (to.angle % 180 === 0) === (axis === 'x');
        const run = extendsWidth ? to : from;
        const field = (run.angle % 180 === 0) === (axis === 'x') ? 'width' : 'depth';
        const extra = gap + 1;
        if (run[field] + extra > slabLimits.size[1]) continue;
        run[axis] += (run === from ? 1 : -1) * extra / 2;
        run[field] += extra;
      }
    }
  }
  return runs;
}

export function detectGraniteRuns(items, catalogue) {
  const runs = items.filter(item => supportsGranite(item, catalogue)).slice(0, maxSlabRuns).map(item => {
    const countertop = cabinetParts(item, catalogue[item.type]).find(part => part.style === 'countertop');
    const frame = catalogue[item.type].frameDoors;
    const [width, , depth] = countertop?.size ?? [item.width, 0, frame ? 600 : item.depth];
    const [offsetX, , offsetZ] = countertop?.position ?? [0, 0, frame ? (item.depth - depth) / 2 : 0];
    const [x, z] = slabPoint(offsetX, offsetZ, item.rotation, item.x, item.z);
    // Small fitted overhangs also join cabinet runs across normal installation gaps.
    return { x: Math.round(x), z: Math.round(z), width: Math.max(width, item.width + 40), depth: depth + (countertop ? 20 : 40),
      angle: item.rotation, top: Math.round(item.elevation + item.height) };
  });
  return joinCabinetGaps(runs);
}

function insideRing(x, z, ring) {
  let inside = false;
  for (let i = 0, previous = ring.length - 1; i < ring.length; previous = i++) {
    const [ax, az] = ring[previous], [bx, bz] = ring[i];
    if ((az > z) !== (bz > z) && x < (bx - ax) * (z - az) / (bz - az) + ax) inside = !inside;
  }
  return inside;
}

function insidePolygon(x, z, [outline, ...voids]) {
  return insideRing(x, z, outline) && !voids.some(ring => insideRing(x, z, ring));
}

export function savedGraniteRuns(items) {
  return items.filter(item => item.type === builtGraniteType).flatMap(item => item.slabRuns.map(run => {
    const [x, z] = slabPoint(run.x, run.z, item.rotation, item.x, item.z);
    return { ...run, x, z, angle: wrap(run.angle + item.rotation), top: item.elevation + item.height };
  }));
}

export function granitePieces(levels, options) {
  let number = 0;
  return levels.flatMap(level => level.polygons.map(polygon => {
    const ring = polygon[0];
    const xs = ring.map(([x]) => x), zs = ring.map(([, z]) => z);
    const lowX = Math.min(...xs), highX = Math.max(...xs), lowZ = Math.min(...zs), highZ = Math.max(...zs);
    const x = (lowX + highX) / 2, z = (lowZ + highZ) / 2;
    const slabRuns = level.runs.filter(run => insidePolygon(run.x, run.z, polygon)).map(run => ({
      x: run.x - x, z: run.z - z, width: run.width, depth: run.depth, angle: run.angle,
    }));
    return { name: `Granite countertop ${++number}`, x, z, width: Math.round((highX - lowX) * 1000) / 1000,
      depth: Math.round((highZ - lowZ) * 1000) / 1000, height: options.thickness, elevation: level.top - options.thickness,
      rotation: 0, granite: options.material, slabRuns };
  }));
}

export function graniteOutline(item, holes = []) {
  const shape = unionRuns(item.slabRuns);
  return holes.length ? polygonClipping.difference(shape, ...holes.map(hole => [hole])) : shape;
}

export function cabinetBelowSlab(item, slab) {
  if (!slab) return item;
  const partEdits = { ...item.partEdits };
  delete partEdits.countertop;
  return { ...item, countertop: { material: slab.granite, thickness: slab.height }, partEdits };
}

export function fittedGranite(items, catalogue) {
  const covers = new Map(), holes = new Map();
  const slabs = items.filter(item => item.type === builtGraniteType && !item.rotationX && !item.rotationZ)
    .map(item => ({ item, outline: graniteOutline(item) }));

  for (const cabinet of items) {
    if (!supportsGranite(cabinet, catalogue)) continue;
    for (const { item, outline } of slabs) {
      if (Math.abs(item.elevation + item.height - cabinet.elevation - cabinet.height) > 1) continue;
      const [x, z] = slabPoint(cabinet.x - item.x, cabinet.z - item.z, -item.rotation);
      if (!outline.some(polygon => insidePolygon(x, z, polygon))) continue;
      covers.set(cabinet.id, item);
      const top = cabinetParts(cabinetBelowSlab(cabinet, item), catalogue[cabinet.type]).find(part => part.style === 'countertop');
      if (top?.cutout) {
        const [width, depth, offsetX, offsetZ] = top.cutout;
        const [worldX, worldZ] = slabPoint(top.position[0] + offsetX, top.position[2] + offsetZ, cabinet.rotation, cabinet.x, cabinet.z);
        const [holeX, holeZ] = slabPoint(worldX - item.x, worldZ - item.z, -item.rotation);
        const cutout = slabRectangle({ x: holeX, z: holeZ, width, depth, angle: cabinet.rotation - item.rotation });
        holes.set(item.id, [...(holes.get(item.id) ?? []), cutout]);
      }
      break;
    }
  }
  return { covers, holes };
}
