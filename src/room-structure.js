export const perimeterWallNames = {
  back: 'Back wall',
  right: 'Right wall',
  front: 'Front wall',
  left: 'Left wall',
};

export const structureLimits = {
  thickness: [50, 500],
  wallLength: [300, 17000],
  beamWidth: [50, 1200],
  beamDrop: [50, 1500],
  position: [-6000, 6000],
};

const defaultPerimeter = { back: true, right: true, front: true, left: true };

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
  const crossSpan = beam.axis === 'x' ? room.depth : room.width;
  return Math.floor((crossSpan - beam.width) / 2);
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
