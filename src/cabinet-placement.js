import polygonClipping from 'polygon-clipping';
import { MathUtils, Matrix4, ShapeUtils, Vector2, Vector3 } from 'three';
import { cabinetParts, hasCabinetParts, partOffset } from './cabinet-parts.js';
import { catalogById } from './design.js';
import { slabPoint } from './granite-build.js';
import { beamFootprint, perimeterRun, perimeterWalls, roomDimensionLimits, roomStructure, structureLimits } from './room-structure.js';
import { modelEuler } from './viewport-math.js';

const axes = ['x', 'y', 'z'];
const basis = [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)];
const epsilon = 0.000001;
export const elevationSides = ['above', 'below'];
export const adjacentSides = ['left', 'right', 'back', 'front', ...elevationSides];
const directions = { left: ['x', -1], right: ['x', 1], below: ['y', -1], above: ['y', 1], back: ['z', -1], front: ['z', 1] };
export const gapSides = Object.keys(directions);
export const measuredGap = value => Math.round(value * 10) / 10;
const precise = value => Math.round(value * 1000) / 1000;
const inRange = (value, [min, max]) => value >= min && value <= max;

export function placementRelation(side, name) {
  return `${side}${elevationSides.includes(side) ? '' : ' of'} ${name}`;
}

export function isCabinet(item) {
  return Boolean(item && hasCabinetParts(catalogById[item.type]));
}

function orientedBox(center, size, rotation, name) {
  const box = { center, half: size.map(value => value / 2), axes: basis.map(vector => vector.clone().applyEuler(rotation)), name };
  box.extents = basis.map(vector => radiusOn(box, vector));
  return box;
}

function radiusOn(box, axis) {
  return box.half.reduce((radius, half, index) => radius + half * Math.abs(box.axes[index].dot(axis)), 0);
}

function cabinetBox(item) {
  const rotation = modelEuler(item);
  const center = new Vector3(0, item.height / 2, 0).applyEuler(rotation).add(new Vector3(item.x, item.elevation, item.z));
  return orientedBox(center, [item.width, item.height, item.depth], rotation, item.name);
}

function roomBoxes(room) {
  const structure = roomStructure(room);
  const { height, width, depth } = room;
  const thickness = structure.wallThickness;
  const box = (name, center, size, angle = 0) => orientedBox(new Vector3(...center), size, modelEuler({ rotation: angle }), name);
  const blockers = [];
  for (const [id, { name }] of Object.entries(perimeterWalls)) {
    if (!structure.perimeter[id]) continue;
    const run = perimeterRun(room, id);
    const sideWall = run.axis === 'x';
    const length = run.length + (sideWall && structure.wallRuns?.[id]?.start === undefined ? thickness * 2 : 0);
    const pivot = new Vector3(sideWall ? run.boundary : run.pivot, 0, sideWall ? run.pivot : run.boundary);
    const center = pivot.clone();
    center[run.axis] += run.side * thickness / 2;
    center[run.along] = run.center;
    center.y = height / 2;
    center.sub(pivot).applyAxisAngle(basis[1], MathUtils.degToRad(run.angle)).add(pivot);
    blockers.push(box(name, center.toArray(), [sideWall ? thickness : length, height, sideWall ? length : thickness], run.angle));
  }
  for (const [index, wall] of structure.partitions.entries()) {
    blockers.push(box(`Partition wall ${index + 1}`, [wall.x, height / 2, wall.z], [wall.length, height, wall.thickness], wall.angle));
  }
  for (const [index, pillar] of (structure.pillars ?? []).entries()) {
    blockers.push(box(`Pillar ${index + 1}`, [pillar.x, height / 2, pillar.z], [pillar.width, height, pillar.depth], pillar.angle));
  }
  if (structure.floor) blockers.push(box('Floor', [0, -13.5, 0], [width, 27, depth], structure.floorAngle));
  if (structure.ceiling) {
    blockers.push(box('Ceiling', [0, height + 30, 0], [width, 60, depth], structure.ceilingAngle));
    for (const [index, beam] of structure.beams.entries()) {
      const span = beamFootprint(room, beam);
      blockers.push(box(`Beam ${index + 1}`, [span.x, height - beam.drop / 2, span.z], [span.width, beam.drop, span.depth], beam.angle));
    }
  }
  return blockers;
}

function boxCorners(center, half, directions = basis) {
  return [-1, 1].flatMap(x => [-1, 1].flatMap(y => [-1, 1].map(z =>
    [x, y, z].reduce((point, sign, index) => point.addScaledVector(directions[index], half[index] * sign), center.clone()))));
}

function modelFootprints(item, toPlan) {
  const root = new Matrix4().makeRotationFromEuler(modelEuler(item)).setPosition(item.x, item.elevation, item.z);
  const box = (size, center, transform) => boxCorners(new Vector3(...center), size.map(length => length / 2))
    .map(point => point.applyMatrix4(transform));
  if (item.slabRuns?.length) return item.slabRuns.map(run => {
    const transform = new Matrix4().makeRotationY(MathUtils.degToRad(run.angle)).setPosition(run.x, 0, run.z).premultiply(root);
    return convexHull(box([run.width, item.height, run.depth], [0, item.height / 2, 0], transform).map(toPlan));
  });

  const points = box([item.width, item.height, item.depth], [0, item.height / 2, 0], root);
  const transforms = new Map();
  for (const part of cabinetParts(item, catalogById[item.type])) {
    const edit = part.parametric ? undefined : item.partEdits?.[part.id];
    const { x, y, z } = edit ? partOffset(item, part.id) : { x: 0, y: 0, z: 0 };
    const transform = new Matrix4().makeRotationFromEuler(modelEuler({ ...edit, rotation: (part.yaw ?? 0) + (edit?.rotation ?? 0) }))
      .setPosition(part.position[0] + x, part.position[1] + y, part.position[2] + z)
      .premultiply(transforms.get(part.parent) ?? root);
    transforms.set(part.id, transform);
    if (part.size) points.push(...box(part.size, [part.center ?? 0, 0, part.centerZ ?? 0], transform));
  }
  return [convexHull(points.map(toPlan))];
}

function cross(from, to, point) {
  return (to[0] - from[0]) * (point[1] - from[1]) - (to[1] - from[1]) * (point[0] - from[0]);
}

function convexHull(points) {
  const sorted = points.sort(([x, z], [otherX, otherZ]) => x - otherX || z - otherZ);
  const chain = ordered => {
    const edge = [];
    for (const point of ordered) {
      while (edge.length > 1 && cross(edge.at(-2), edge.at(-1), point) <= epsilon) edge.pop();
      edge.push(point);
    }
    return edge.slice(0, -1);
  };
  return [...chain(sorted), ...chain(sorted.reverse())];
}

function randomPointInPolygons(polygons, random) {
  const triangles = [];
  let area = 0;
  for (const [outline, ...holes] of polygons) {
    const vertices = ring => ring.slice(0, -1).map(([x, z]) => new Vector2(x, z));
    const outer = vertices(outline), inner = holes.map(vertices);
    const points = [outer, ...inner].flat();
    for (const face of ShapeUtils.triangulateShape(outer, inner)) {
      const triangle = face.map(index => points[index].toArray());
      area += Math.abs(cross(...triangle)) / 2;
      triangles.push({ limit: area, triangle });
    }
  }
  if (!area) return null;
  const threshold = random() * area;
  const { triangle: [a, b, c] } = triangles.find(entry => entry.limit > threshold) ?? triangles.at(-1);
  const weight = Math.sqrt(random()), mix = random();
  return a.map((value, index) => (1 - weight) * value + weight * ((1 - mix) * b[index] + mix * c[index]));
}

export function findFloorPlacement(item, { room, items }, random = Math.random) {
  const floorAngle = roomStructure(room).floorAngle ?? 0;
  const toPlan = ({ x, z }) => slabPoint(x, z, -floorAngle);
  const source = modelFootprints({ ...item, x: 0, z: 0 }, toPlan);
  const allPoints = source.flat();
  const limits = [room.width, room.depth].map((size, index) => {
    const coordinates = allPoints.map(point => point[index]);
    return [-size / 2 - Math.min(...coordinates), size / 2 - Math.max(...coordinates)];
  });
  if (limits.some(([low, high]) => high < low - epsilon)) return null;

  const body = cabinetBox(item);
  const structures = roomBoxes(room).filter(box => box.name !== 'Floor' && box.name !== 'Ceiling'
    && body.center.y + body.extents[1] > box.center.y - box.extents[1] + epsilon
    && body.center.y - body.extents[1] < box.center.y + box.extents[1] - epsilon);
  const footprints = [
    ...items.flatMap(other => modelFootprints(other, toPlan)),
    ...structures.map(box => convexHull(boxCorners(box.center, box.half, box.axes).map(toPlan))),
  ];
  // Each hull describes the model centers that would make two footprints overlap.
  const blocked = footprints.flatMap(outline => source.map(shape => convexHull(outline.flatMap(([x, z]) =>
    shape.map(([u, v]) => [x - u, z - v])))));
  const positionLimit = item.slabRuns ? [-48000, 48000] : structureLimits.position;
  const usable = point => {
    const world = slabPoint(...point, floorAngle);
    for (const [x, z] of [world.map(Math.round), world]) {
      if (!inRange(x, positionLimit) || !inRange(z, positionLimit)) continue;
      const center = toPlan({ x, z });
      if (center.some((value, index) => {
        const [low, high] = limits[index];
        return value < low - epsilon || value > high + epsilon;
      })) continue;
      if (!blocked.some(ring => ring.every((vertex, index) => cross(vertex, ring[(index + 1) % ring.length], center) > epsilon))) return { x, z };
    }
    return null;
  };

  for (let attempt = 0; attempt < 24; attempt++) {
    const result = usable(limits.map(([low, high]) => MathUtils.lerp(low, high, random())));
    if (result) return result;
  }

  // Sample the remaining area directly when the room has only small openings.
  const rectangle = ([[left, right], [back, front]]) => [[left, back], [right, back], [right, front], [left, front], [left, back]];
  const bounds = rectangle([positionLimit, positionLimit]).map(([x, z]) => toPlan({ x, z }));
  const allowed = polygonClipping.intersection([rectangle(limits)], [bounds]);
  const free = blocked.length ? polygonClipping.difference(allowed, ...blocked.map(ring => [[...ring, ring[0]]])) : allowed;
  const point = randomPointInPolygons(free, random);
  return point && usable(point);
}

function contactPlanes(source, obstacle) {
  const separation = obstacle.center.clone().sub(source.center);
  const normals = [...source.axes, ...obstacle.axes];
  for (const a of source.axes) {
    for (const b of obstacle.axes) {
      const normal = new Vector3().crossVectors(a, b);
      if (normal.lengthSq() > epsilon ** 2) normals.push(normal.normalize());
    }
  }
  return normals.map(normal => ({ normal, center: separation.dot(normal), radius: radiusOn(source, normal) + radiusOn(obstacle, normal) }));
}

// Find the range of travel along a world axis for which the two oriented boxes intersect.
function contactRange(planes, axis) {
  let entry = -Infinity, exit = Infinity;
  for (const { normal, center, radius } of planes) {
    if (Math.abs(normal[axis]) < epsilon) {
      // A face that only touches sideways cannot block a slide, such as the floor under a base cabinet.
      if (Math.abs(center) >= radius - epsilon) return null;
      continue;
    }
    const near = (center - radius) / normal[axis], far = (center + radius) / normal[axis];
    entry = Math.max(entry, Math.min(near, far));
    exit = Math.min(exit, Math.max(near, far));
    if (entry >= exit - epsilon) return null;
  }
  return { entry, exit };
}

function dimensionPoints(source, obstacle, axis, sign, amount) {
  const start = source.center.clone();
  for (const [index, other] of axes.entries()) {
    if (other === axis) {
      start[axis] += sign * source.extents[index];
      continue;
    }
    const low = Math.max(source.center[other] - source.extents[index], obstacle.center[other] - obstacle.extents[index]);
    const high = Math.min(source.center[other] + source.extents[index], obstacle.center[other] + obstacle.extents[index]);
    if (high > low) start[other] = (low + high) / 2;
  }
  const end = start.clone();
  end[axis] += sign * amount;
  return [start.toArray(), end.toArray()];
}

export function cabinetGaps(item, project) {
  if (!isCabinet(item)) return [];
  const source = cabinetBox(item);
  const neighbors = project.items.filter(other => other.id !== item.id && isCabinet(other)).map(cabinetBox);
  const nearest = {};
  for (const obstacle of [...neighbors, ...roomBoxes(project.room)]) {
    const planes = contactPlanes(source, obstacle);
    for (const axis of axes) {
      const range = contactRange(planes, axis);
      if (!range) continue;
      const { entry, exit } = range;
      const sign = entry >= -epsilon ? 1 : exit <= epsilon ? -1 : Math.sign(obstacle.center[axis] - source.center[axis]) || 1;
      const side = gapSides.find(key => directions[key][0] === axis && directions[key][1] === sign);
      const amount = sign === 1 ? entry : -exit;
      if (nearest[side] && amount >= nearest[side].amount - epsilon) continue;
      nearest[side] = { side, axis, sign, amount: Math.abs(amount) < epsilon ? 0 : amount, name: obstacle.name,
        points: dimensionPoints(source, obstacle, axis, sign, amount) };
    }
  }
  return gapSides.flatMap(side => nearest[side] ? [nearest[side]] : []);
}

export function moveForGap(item, gaps, side, value) {
  const gap = gaps.find(entry => entry.side === side);
  if (!gap || !Number.isFinite(value) || value < 0) return null;
  const other = gaps.find(entry => entry.axis === gap.axis && entry.sign === -gap.sign);
  const step = gap.amount - value;
  if (step < 0 && other && -step > Math.max(0, other.amount) + 0.001) return null;
  const field = gap.axis === 'y' ? 'elevation' : gap.axis;
  const position = precise(item[field] + step * gap.sign);
  return inRange(position, field === 'elevation' ? [0, roomDimensionLimits.height[1]] : structureLimits.position) ? { [field]: position } : null;
}

function sideAxes(target, side) {
  const [axis, sign] = directions[side];
  const yaw = MathUtils.degToRad(target.rotation);
  const outward = basis[axes.indexOf(axis)].clone().applyAxisAngle(basis[1], yaw).multiplyScalar(sign);
  const backToFront = basis[2].clone().applyAxisAngle(basis[1], yaw);
  return { outward, backToFront };
}

export function adjacentPlacement(item, target, side) {
  if (!adjacentSides.includes(side) || !isCabinet(item) || !isCabinet(target) || item.id === target.id) return null;
  const source = cabinetBox(item), neighbor = cabinetBox(target);
  const { outward, backToFront } = sideAxes(target, side);
  const center = neighbor.center.clone().addScaledVector(outward, radiusOn(source, outward) + radiusOn(neighbor, outward));
  if (side === 'left' || side === 'right') {
    center.addScaledVector(backToFront, radiusOn(source, backToFront) - radiusOn(neighbor, backToFront));
  }
  const x = precise(item.x + center.x - source.center.x), z = precise(item.z + center.z - source.center.z);
  if (!inRange(x, structureLimits.position) || !inRange(z, structureLimits.position)) return null;
  if (!elevationSides.includes(side)) return { x, z };
  const elevation = precise(item.elevation + center.y - source.center.y);
  return inRange(elevation, [0, roomDimensionLimits.height[1]]) ? { x, z, elevation } : null;
}

export function adjacentArrowPoints(target, side) {
  const box = cabinetBox(target);
  const { outward } = sideAxes(target, side);
  const center = box.center.clone();
  if (!elevationSides.includes(side)) center.y += box.extents[1] + 20;
  return [center.clone().addScaledVector(outward, radiusOn(box, outward)).toArray(), center.toArray()];
}
