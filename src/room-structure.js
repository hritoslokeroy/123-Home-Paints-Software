export const perimeterWalls = {
  back: { name: 'Back wall', axis: 'z', side: -1 },
  right: { name: 'Right wall', axis: 'x', side: 1 },
  front: { name: 'Front wall', axis: 'z', side: 1 },
  left: { name: 'Left wall', axis: 'x', side: -1 },
};

export const roomDimensionLimits = {
  width: [2200, 12000],
  depth: [2200, 12000],
  height: [1800, 5000],
};

export const structureLimits = {
  thickness: [50, 500],
  wallLength: [300, 17000],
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

export function beamOffsetLimit(room, beam) {
  return roomPositionLimit(room, beam.axis === 'x' ? 'z' : 'x', beam.width);
}

export function beamFootprint(room, beam) {
  const alongWidth = beam.axis === 'x';
  const limit = beamOffsetLimit(room, beam);
  const offset = Math.max(-limit, Math.min(limit, beam.offset));
  return {
    x: alongWidth ? 0 : offset,
    z: alongWidth ? offset : 0,
    width: alongWidth ? room.width : beam.width,
    depth: alongWidth ? beam.width : room.depth,
  };
}

export function roomPositionLimit(room, axis, size = 0) {
  return Math.floor((room[dimensionOnAxis[axis]] - size) / 2);
}

export function wallSpan(room, id) {
  return perimeterWalls[id].axis === 'x' ? room.depth : room.width;
}

export function windowOffsetLimit(room, id, width) {
  return Math.floor((wallSpan(room, id) - width) / 2 - windowMargin);
}

export function fittedWindow(room, id, window) {
  const span = wallSpan(room, id);
  const width = Math.min(window.width, span - 2 * windowMargin);
  const height = Math.min(window.height, room.height - 2 * windowMargin);
  const limit = windowOffsetLimit(room, id, width);
  return { ...window, width, height, offset: clamp(window.offset, -limit, limit),
    sill: clamp(window.sill, windowMargin, room.height - height - windowMargin) };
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
  const rebase = entry => ({ ...entry, [axis]: clamp(entry[axis] - shift, ...structureLimits.position) });
  if (room.structure) {
    const { beams, partitions, pillars, windows } = room.structure;
    room.structure = { ...room.structure };
    if (partitions) room.structure.partitions = partitions.map(rebase);
    if (pillars) room.structure.pillars = pillars.map(rebase);
    if (beams) room.structure.beams = beams.map(beam => {
      if (beam.axis === axis) return beam;
      const limit = beamOffsetLimit(room, beam);
      const span = beamFootprint(project.room, beam);
      return { ...beam, offset: clamp(span[axis] - shift, -limit, limit) };
    });
    if (windows) room.structure.windows = Object.fromEntries(Object.entries(windows).map(([id, window]) => {
      if (perimeterWalls[id].axis === axis) return [id, window];
      const { offset } = fittedWindow(project.room, id, window);
      return [id, fittedWindow(room, id, { ...window, offset: offset - shift })];
    }));
  }
  return { ...project, room, items: project.items.map(rebase) };
}
