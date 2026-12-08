export const perimeterWalls = {
  back: { name: 'Back wall', axis: 'z', side: -1 },
  right: { name: 'Right wall', axis: 'x', side: 1 },
  front: { name: 'Front wall', axis: 'z', side: 1 },
  left: { name: 'Left wall', axis: 'x', side: -1 },
};

export const isWallKind = kind => kind === 'perimeter' || kind === 'partitions';

export const roomDimensionLimits = {
  width: [2200, 12000],
  depth: [2200, 12000],
  height: [1800, 5000],
};

export const structureLimits = {
  thickness: [50, 500],
  wallLength: [1, 24000],
  wallEnd: [-12000, 12000],
  partitionPosition: [-24000, 24000],
  beamWidth: [50, 1200],
  beamDrop: [50, 1500],
  pillarSpan: [100, 1800],
  position: [-6000, 6000],
};

export const windowTemplates = {
  picture: { name: 'Picture window', width: 1200, height: 950, mullion: false, transom: false },
  sliding: { name: 'Sliding window', width: 1500, height: 1000, mullion: true, transom: false },
  casement: { name: 'Casement window', width: 1100, height: 1100, mullion: true, transom: true },
};

export const windowMargin = 60;
export const minimumWindowSize = 300;

const defaultPerimeter = { back: true, right: true, front: true, left: true };
const dimensionOnAxis = { x: 'width', z: 'depth' };
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

export function roomStructure(room) {
  return {
    wallThickness: 120,
    floor: true,
    ceiling: true,
    partitions: [],
    beams: [],
    ...room.structure,
    perimeter: { ...defaultPerimeter, ...room.structure?.perimeter },
  };
}

export function sameWallGeometry(previous, next) {
  if (previous === next) return true;
  if (previous.width !== next.width || previous.depth !== next.depth || previous.height !== next.height) return false;
  if (previous.structure === next.structure) return true;
  const first = roomStructure(previous), second = roomStructure(next);
  if (first.wallThickness !== second.wallThickness || first.partitions.length !== second.partitions.length) return false;
  for (const id of Object.keys(perimeterWalls)) {
    if (first.perimeter[id] !== second.perimeter[id]) return false;
    const before = perimeterRun(previous, id), after = perimeterRun(next, id);
    if (['start', 'end', 'pivot', 'angle'].some(field => before[field] !== after[field])) return false;
  }
  return first.partitions.every((wall, index) => ['id', 'x', 'z', 'length', 'thickness', 'angle']
    .every(field => wall[field] === second.partitions[index][field]));
}

export function beamOffsetLimit(room, beam) {
  return roomPositionLimit(room, beam.axis === 'x' ? 'z' : 'x', beam.width);
}

export function beamFootprint(room, beam) {
  const alongWidth = beam.axis === 'x';
  const limit = beamOffsetLimit(room, beam);
  const offset = Math.max(-limit, Math.min(limit, beam.offset));
  const span = {
    x: alongWidth ? 0 : offset,
    z: alongWidth ? offset : 0,
    width: alongWidth ? room.width : beam.width,
    depth: alongWidth ? beam.width : room.depth,
  };
  if (!beam.angle) return span;

  const yaw = beam.angle * Math.PI / 180;
  const direction = alongWidth ? [Math.cos(yaw), -Math.sin(yaw)] : [Math.sin(yaw), Math.cos(yaw)];
  const half = [room.width / 2 - Math.abs(direction[1]) * beam.width / 2,
    room.depth / 2 - Math.abs(direction[0]) * beam.width / 2];
  let from = -Infinity, to = Infinity;
  const center = [span.x, span.z];
  center.forEach((value, index) => {
    center[index] = clamp(value, -half[index], half[index]);
    if (Math.abs(direction[index]) < 0.00001) return;
    const a = (-half[index] - center[index]) / direction[index];
    const b = (half[index] - center[index]) / direction[index];
    from = Math.max(from, Math.min(a, b));
    to = Math.min(to, Math.max(a, b));
  });
  const length = Math.max(1, to - from), shift = (to + from) / 2;
  return { x: center[0] + direction[0] * shift, z: center[1] + direction[1] * shift,
    width: alongWidth ? length : beam.width, depth: alongWidth ? beam.width : length };
}

export function roomPositionLimit(room, axis, size = 0) {
  return Math.floor((room[dimensionOnAxis[axis]] - size) / 2);
}

export function perimeterRun(room, id) {
  const { axis, side } = perimeterWalls[id];
  const nominal = axis === 'x' ? room.depth : room.width;
  const edit = room.structure?.wallRuns?.[id];
  const start = edit?.start ?? -nominal / 2, end = edit?.end ?? nominal / 2;
  const angle = edit?.angle ?? 0;
  return { axis, along: axis === 'x' ? 'z' : 'x', side, angle, pivot: edit?.pivot ?? 0, start, end, length: end - start,
    center: (start + end) / 2, boundary: room[dimensionOnAxis[axis]] * side / 2 };
}

export function wallSpan(room, id) {
  return perimeterRun(room, id).length;
}

export function wallEndChange(room, id, end, value) {
  const run = perimeterRun(room, id);
  const [low, high] = structureLimits.wallEnd;
  const coordinate = Math.round(value);
  return end === 'start' ? { start: clamp(coordinate, low, run.end - 1), end: run.end }
    : { start: run.start, end: clamp(coordinate, run.start + 1, high) };
}

export function partitionEndChange(partition, end, amount) {
  const maxLength = structureLimits.wallLength[1];
  let min = end === 'start' ? partition.length - maxLength : 1 - partition.length;
  let max = end === 'start' ? partition.length - 1 : maxLength - partition.length;
  const yaw = partition.angle * Math.PI / 180;
  const x = Math.cos(yaw) / 2, z = -Math.sin(yaw) / 2;
  for (const [component, origin] of [[x, partition.x], [z, partition.z]]) {
    if (Math.abs(component) < 0.00001) continue;
    const [a, b] = structureLimits.partitionPosition.map(limit => (limit - origin) / component);
    min = Math.max(min, Math.min(a, b));
    max = Math.min(max, Math.max(a, b));
  }
  const delta = clamp(Math.round(amount), Math.ceil(min), Math.floor(max));
  return { length: partition.length + (end === 'start' ? -delta : delta),
    x: partition.x + x * delta, z: partition.z + z * delta };
}

export function windowOffsetLimit(room, id, width) {
  return Math.floor((wallSpan(room, id) - width) / 2 - windowMargin);
}

export function fittedWindow(room, id, window) {
  const run = perimeterRun(room, id);
  const width = Math.min(window.width, Math.max(0, run.length - 2 * windowMargin));
  const height = Math.min(window.height, room.height - 2 * windowMargin);
  const limit = Math.max(0, windowOffsetLimit(room, id, width));
  return { ...window, width, height, offset: clamp(window.offset, run.center - limit, run.center + limit),
    sill: clamp(window.sill, windowMargin, room.height - height - windowMargin) };
}

export function visibleRoomWindow(room, id, window) {
  if (!window) return null;
  const opening = fittedWindow(room, id, window);
  return opening.width >= minimumWindowSize ? opening : null;
}

export function rotateRoomWindow(room, id, window) {
  const opening = visibleRoomWindow(room, id, window);
  if (!opening) return window;
  const { width, height, sill } = opening;
  return fittedWindow(room, id, { ...opening, width: height, height: width,
    sill: Math.round(sill + (height - width) / 2), turns: ((window.turns ?? 0) + 1) % 4 });
}

export function roomWindows(room, staged) {
  if (room.structure?.windows !== undefined) return room.structure.windows;
  if (!staged || room.height <= 1800) return {};
  const height = Math.min(1000, room.height * 0.36);
  return { back: { template: 'sliding', width: Math.min(room.width * 0.32, 1700), height,
    sill: Math.min(room.height - 600, 1830) - height / 2, offset: room.width * 0.235 } };
}

export function perimeterMove(room, { axis, side }, delta) {
  const dimension = dimensionOnAxis[axis];
  const size = clamp(Math.round(room[dimension] + side * delta), ...roomDimensionLimits[dimension]);
  return { axis, dimension, size, delta: (size - room[dimension]) * side };
}

export function resizeFromWall(project, { axis, dimension, size, delta }) {
  const shift = delta / 2;
  const room = { ...project.room, [dimension]: size };
  const rebase = (entry, limits) => ({ ...entry, [axis]: clamp(entry[axis] - shift, ...limits) });
  if (room.structure) {
    const { beams, partitions, pillars, windows, wallRuns } = room.structure;
    room.structure = { ...room.structure };
    if (partitions) room.structure.partitions = partitions.map(entry => rebase(entry, structureLimits.partitionPosition));
    if (pillars) room.structure.pillars = pillars.map(entry => rebase(entry, structureLimits.position));
    if (wallRuns) room.structure.wallRuns = Object.fromEntries(Object.entries(wallRuns).map(([id, run]) => {
      if (perimeterWalls[id].axis === axis) return [id, run];
      const [low, high] = structureLimits.wallEnd;
      const movement = run.start === undefined ? -shift : clamp(-shift, low - run.start, high - run.end);
      return [id, { ...run,
        ...(run.start !== undefined && { start: run.start + movement, end: run.end + movement }),
        ...(run.pivot !== undefined && { pivot: clamp(run.pivot + movement, low, high) }),
      }];
    }));
    if (beams) room.structure.beams = beams.map(beam => {
      if (beam.axis === axis) return beam;
      const limit = beamOffsetLimit(room, beam);
      const span = beamFootprint(project.room, beam);
      return { ...beam, offset: clamp(span[axis] - shift, -limit, limit) };
    });
    if (windows) room.structure.windows = Object.fromEntries(Object.entries(windows).map(([id, window]) => {
      if (perimeterWalls[id].axis === axis) return [id, window];
      const { offset } = fittedWindow(project.room, id, window);
      return [id, visibleRoomWindow(room, id, { ...window, offset: offset - shift }) ?? window];
    }));
  }
  return { ...project, room, items: project.items.map(entry => rebase(entry, entry.slabRuns ? [-48000, 48000] : structureLimits.position)) };
}
