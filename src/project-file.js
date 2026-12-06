import { catalogById, finishById } from './design.js';
import { drawerRatioLimit, partDimensions, partOffsetLimit, partSizeLimit } from './cabinet-parts.js';
import { fabricationFields, lowerHandleOptions, upperHandleOptions } from './cabinet-options.js';
import { readCabinetInterior, supportsCabinetInterior } from './cabinet-interior.js';
import { builtGraniteType, maxSlabRuns, slabLimits } from './granite-build.js';
import { minimumWindowSize, perimeterWalls, roomDimensionLimits, structureLimits, windowMargin, windowTemplates } from './room-structure.js';
import { countertopMaterials, countertopOverhangLimit, floorMaterials, graniteMaterials, minCountertopThickness, tileLimits, wallTileLayouts, wallTileTextures } from './surface-options.js';

const format = '123-home-visualizer';
const originalVersion = 1;
const cabinetPartsVersion = 2;
const finishesVersion = 3;
const roomSetupVersion = 4;
const openingsVersion = 5;
const semiBaseVersion = 6;
const fullBaseVersion = 7;
const customPanelVersion = 8;
const cabinetParametersVersion = 9;
const workshopVersion = 10;
const cabinetFrontsVersion = 11;
const cabinetInteriorVersion = 12;
const idPattern = /^[a-zA-Z0-9_-]{1,80}$/;
const partIdPattern = /^[a-z][a-z0-9-]{0,54}$/;

export const maxProjectFileBytes = 8 * 1024 * 1024;
export const maxClientNameLength = 100;

const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const between = (value, min, max) => Number.isFinite(value) && value >= min && value <= max;
const isId = value => typeof value === 'string' && idPattern.test(value);
const isName = value => typeof value === 'string' && value.trim().length > 0 && value.length <= 70;
const isColor = value => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
const isOption = (options, value) => typeof value === 'string' && Object.hasOwn(options, value);

export function serializeProject(project) {
  const hasCabinetChanges = project.items.some(item => item.open !== undefined || item.partEdits !== undefined);
  const { room } = project;
  const hasFinishes = room.wallColor !== undefined || room.wallTiles !== undefined || room.floorColor !== undefined
    || !['oak', 'stone'].includes(room.flooring)
    || project.items.some(item => item.countertop !== undefined || item.sink !== undefined
      || item.rotationX !== undefined || item.rotationZ !== undefined);
  const hasRoomSetup = project.clientName !== undefined || room.structure !== undefined;
  const hasNewStructure = room.structure?.pillars !== undefined || room.structure?.windows !== undefined;
  const hasSemiBase = project.items.some(item => catalogById[item.type]?.baseSection === 'SEMI');
  const hasFullBase = project.items.some(item => catalogById[item.type]?.baseSection === 'FULL');
  const hasCustomPanels = project.items.some(item => catalogById[item.type]?.panelCutAxes
    || Object.values(item.partEdits ?? {}).some(edit => partDimensions.some(field => edit?.[field] !== undefined)));
  const hasCabinetParameters = project.cabinetParameters !== undefined || project.items.some(item => item.cabinetOptions !== undefined);
  const hasCabinetFronts = project.items.some(item => Object.values(item.partEdits ?? {}).some(edit => edit?.externalFinish !== undefined || edit?.handle !== undefined));
  const structure = room.structure;
  const hasDesignChanges = room.wallFinishes !== undefined || structure?.wallRuns !== undefined || structure?.floorAngle !== undefined
    || structure?.ceilingAngle !== undefined || structure?.pillars?.some(pillar => pillar.angle !== undefined)
    || structure?.partitions?.some(wall => !between(wall.length, 300, 17000) || !between(wall.x, -6000, 6000) || !between(wall.z, -6000, 6000))
    || structure?.beams?.some(beam => beam.angle !== undefined) || Object.values(structure?.windows ?? {}).some(window => window.turns !== undefined)
    || project.items.some(item => item.type === builtGraniteType || Object.values(item.partEdits ?? {}).some(edit => ['rotation', 'rotationX', 'rotationZ'].some(field => edit?.[field] !== undefined)));
  const hasCabinetInterior = project.items.some(item => item.cabinetInterior !== undefined);
  const version = hasCabinetInterior ? cabinetInteriorVersion : hasCabinetFronts ? cabinetFrontsVersion : hasDesignChanges ? workshopVersion : hasCabinetParameters ? cabinetParametersVersion : hasCustomPanels ? customPanelVersion : hasFullBase ? fullBaseVersion
    : hasSemiBase ? semiBaseVersion : hasNewStructure ? openingsVersion : hasRoomSetup ? roomSetupVersion
    : hasFinishes ? finishesVersion : hasCabinetChanges ? cabinetPartsVersion : originalVersion;
  return JSON.stringify({ format, version, project }, null, 2) + '\n';
}

function readCountertop(top) {
  if (!isRecord(top)
    || (top.material !== undefined && !isOption(countertopMaterials, top.material))
    || (top.left !== undefined && !between(top.left, 0, countertopOverhangLimit))
    || (top.right !== undefined && !between(top.right, 0, countertopOverhangLimit))
    || (top.thickness !== undefined && !between(top.thickness, minCountertopThickness, 100))) {
    throw new Error('The project contains invalid countertop settings.');
  }
  return Object.fromEntries(['material', 'left', 'right', 'thickness'].filter(key => top[key] !== undefined).map(key => [key, top[key]]));
}

function readRoomFinishes(room) {
  const { width, depth, height, flooring, wallColor, wallTiles, floorColor } = room;
  const result = { width, depth, height, flooring };
  for (const [key, value] of [['wallColor', wallColor], ['floorColor', floorColor]]) {
    if (value === undefined) continue;
    if (!isColor(value)) throw new Error('The project contains an invalid room colour.');
    result[key] = value;
  }
  function readTiles(tiles) {
    if (!isRecord(tiles) || !isOption(wallTileLayouts, tiles.layout) || !isOption(wallTileTextures, tiles.texture) || !isColor(tiles.color)) {
      throw new Error('The project contains invalid wall tile settings.');
    }
    const finish = { layout: tiles.layout, texture: tiles.texture, color: tiles.color };
    for (const [field, limits] of Object.entries(tileLimits)) {
      if (tiles[field] === undefined) continue;
      if (!between(tiles[field], ...limits)) throw new Error('The project contains invalid wall tile dimensions.');
      finish[field] = tiles[field];
    }
    return finish;
  }
  if (wallTiles !== undefined) result.wallTiles = readTiles(wallTiles);
  if (room.wallFinishes !== undefined) {
    if (!isRecord(room.wallFinishes)) throw new Error('The project contains invalid wall finishes.');
    result.wallFinishes = Object.fromEntries(Object.entries(room.wallFinishes).map(([id, tiles]) => {
      if (!isId(id)) throw new Error('The project contains an invalid wall finish reference.');
      return [id, readTiles(tiles)];
    }));
  }
  return result;
}

function readRoomStructure(structure) {
  const invalid = () => new Error('The project contains invalid room structure settings.');
  if (!isRecord(structure) || !isRecord(structure.perimeter) || typeof structure.floor !== 'boolean'
    || typeof structure.ceiling !== 'boolean' || !between(structure.wallThickness, ...structureLimits.thickness)
    || !Array.isArray(structure.partitions) || !Array.isArray(structure.beams)) throw invalid();
  const perimeter = {};
  for (const side of Object.keys(perimeterWalls)) {
    if (typeof structure.perimeter[side] !== 'boolean') throw invalid();
    perimeter[side] = structure.perimeter[side];
  }
  const ids = new Set();
  function readId(entry) {
    if (!isRecord(entry) || !isId(entry.id) || ids.has(entry.id)) throw invalid();
    ids.add(entry.id);
  }
  const partitions = structure.partitions.map(entry => {
    readId(entry);
    const { id, x, z, length, thickness, angle } = entry;
    if (!between(x, ...structureLimits.partitionPosition) || !between(z, ...structureLimits.partitionPosition)
      || !between(length, ...structureLimits.wallLength) || !between(thickness, ...structureLimits.thickness)
      || !between(angle, 0, 359)) throw invalid();
    return { id, x, z, length, thickness, angle };
  });
  const beams = structure.beams.map(entry => {
    readId(entry);
    const { id, axis, width, drop, offset } = entry;
    if (!['x', 'z'].includes(axis) || !between(width, ...structureLimits.beamWidth)
      || !between(drop, ...structureLimits.beamDrop) || !between(offset, ...structureLimits.position)) throw invalid();
    if (entry.angle !== undefined && !between(entry.angle, 0, 359)) throw invalid();
    return { id, axis, width, drop, offset, ...(entry.angle !== undefined && { angle: entry.angle }) };
  });
  const result = { perimeter, wallThickness: structure.wallThickness, floor: structure.floor, ceiling: structure.ceiling, partitions, beams };
  for (const field of ['floorAngle', 'ceilingAngle']) {
    if (structure[field] === undefined) continue;
    if (!between(structure[field], 0, 359)) throw invalid();
    result[field] = structure[field];
  }
  if (structure.wallRuns !== undefined) {
    if (!isRecord(structure.wallRuns)) throw invalid();
    result.wallRuns = Object.fromEntries(Object.entries(structure.wallRuns).map(([id, run]) => {
      if (!isOption(perimeterWalls, id) || !isRecord(run)) throw invalid();
      const edited = {};
      if (run.start !== undefined || run.end !== undefined) {
        if (!between(run.start, ...structureLimits.wallEnd) || !between(run.end, ...structureLimits.wallEnd) || run.end - run.start < 1) throw invalid();
        edited.start = run.start;
        edited.end = run.end;
      }
      if (run.angle !== undefined) {
        if (!between(run.angle, 0, 359)) throw invalid();
        edited.angle = run.angle;
      }
      if (run.pivot !== undefined) {
        if (!between(run.pivot, ...structureLimits.wallEnd)) throw invalid();
        edited.pivot = run.pivot;
      }
      return [id, edited];
    }));
  }
  if (structure.pillars !== undefined) {
    if (!Array.isArray(structure.pillars)) throw invalid();
    result.pillars = structure.pillars.map(entry => {
      readId(entry);
      const { id, width, depth, x, z } = entry;
      if (!between(width, ...structureLimits.pillarSpan) || !between(depth, ...structureLimits.pillarSpan)
        || !between(x, ...structureLimits.position) || !between(z, ...structureLimits.position)) throw invalid();
      if (entry.angle !== undefined && !between(entry.angle, 0, 359)) throw invalid();
      return { id, width, depth, x, z, ...(entry.angle !== undefined && { angle: entry.angle }) };
    });
  }
  if (structure.windows !== undefined) {
    if (!isRecord(structure.windows)) throw invalid();
    result.windows = Object.fromEntries(Object.entries(structure.windows).map(([side, window]) => {
      if (!isOption(perimeterWalls, side) || !isRecord(window)) throw invalid();
      const { template, width, height, sill, offset } = window;
      if (!isOption(windowTemplates, template) || !between(width, minimumWindowSize, structureLimits.wallLength[1] - 2 * windowMargin)
        || !between(height, minimumWindowSize, roomDimensionLimits.height[1] - 2 * windowMargin)
        || !between(sill, windowMargin, roomDimensionLimits.height[1]) || !between(offset, ...structureLimits.wallEnd)) throw invalid();
      if (window.turns !== undefined && (!Number.isInteger(window.turns) || !between(window.turns, 0, 3))) throw invalid();
      return [side, { template, width, height, sill, offset, ...(window.turns !== undefined && { turns: window.turns }) }];
    }));
  }
  return result;
}

function readPartEdits(edits) {
  const invalid = () => new Error('The project contains an invalid cabinet part edit.');
  if (!isRecord(edits)) throw invalid();
  return Object.fromEntries(Object.entries(edits).map(([id, edit]) => {
    if (!partIdPattern.test(id) || !isRecord(edit)) throw invalid();
    const result = {};
    for (const axis of ['x', 'y', 'z']) {
      if (edit[axis] === undefined) continue;
      if (!between(edit[axis], -partOffsetLimit, partOffsetLimit)) throw invalid();
      result[axis] = edit[axis];
    }
    for (const field of partDimensions) {
      if (edit[field] === undefined) continue;
      if (!between(edit[field], 1, partSizeLimit)) throw invalid();
      result[field] = edit[field];
    }
    for (const field of ['rotation', 'rotationX', 'rotationZ']) {
      if (edit[field] === undefined) continue;
      if (!between(edit[field], 0, 359)) throw invalid();
      result[field] = edit[field];
    }
    for (const [field, options] of Object.entries({ externalFinish: finishById, handle: upperHandleOptions })) {
      if (edit[field] === undefined) continue;
      if (!isOption(options, edit[field])) throw invalid();
      result[field] = edit[field];
    }
    if (edit.deleted !== undefined) {
      if (typeof edit.deleted !== 'boolean') throw invalid();
      result.deleted = edit.deleted;
    }
    return [id, result];
  }));
}

function readCabinetOptions(options, project = false) {
  const invalid = () => new Error('The project contains invalid cabinet parameters.');
  if (!isRecord(options)) throw invalid();
  const result = {};
  for (const [field, choices] of Object.entries({ externalFinish: finishById, internalFinish: finishById, lowerHandle: lowerHandleOptions, upperHandle: upperHandleOptions })) {
    if (options[field] === undefined) continue;
    if (!isOption(choices, options[field])) throw invalid();
    result[field] = options[field];
  }
  for (const [field, { min, max }] of Object.entries(fabricationFields)) {
    if (options[field] === undefined) continue;
    if ((!project && field === 'plyThickness') || !between(options[field], min, max)) throw invalid();
    result[field] = options[field];
  }
  if (options.ply !== undefined) {
    if (project || options.ply !== 'bwp') throw invalid();
    result.ply = options.ply;
  }
  return result;
}

export function parseProjectItem(item) {
  if (!isRecord(item)) throw new Error('The project contains an invalid model.');
  const { id, type, name, width, height, depth, x, z, elevation, rotation, finish, thickness, decorated } = item;
  const template = isOption(catalogById, type) ? catalogById[type] : null;
  const panel = Boolean(template?.panelCutAxes);
  const built = type === builtGraniteType;
  const placement = built ? [-48000, 48000] : structureLimits.position;
  if (!isId(id) || !isName(name) || !template || !isOption(finishById, finish) || !between(width, panel ? 1 : 150, built ? 96000 : 5000) ||
      !between(height, built ? slabLimits.thickness[0] : panel ? 1 : template.minHeight ?? 160, built ? slabLimits.thickness[1] : 3500) ||
      !between(depth, panel ? 1 : template.minDepth ?? 150, built ? 96000 : 5000) ||
      !between(x, ...placement) || !between(z, ...placement) ||
      !between(elevation, 0, built ? slabLimits.top[1] : 5000) || !between(rotation, 0, 359) || !between(thickness, 9, 30) ||
      (decorated !== undefined && typeof decorated !== 'boolean')) {
    throw new Error('The project contains an invalid model, dimension, or finish.');
  }
  const result = { id, type, name, width, height, depth, x, z, elevation, rotation, finish, thickness };
  if (built) {
    if (!isOption(graniteMaterials, item.granite) || !Array.isArray(item.slabRuns) || !between(item.slabRuns.length, 1, maxSlabRuns)) {
      throw new Error('The project contains an invalid granite layout.');
    }
    result.slabRuns = item.slabRuns.map(run => {
      if (!isRecord(run) || !between(run.x, ...placement) || !between(run.z, ...placement)
        || !between(run.width, ...slabLimits.size) || !between(run.depth, ...slabLimits.size) || !between(run.angle, 0, 359)) {
        throw new Error('The project contains invalid granite run dimensions.');
      }
      return { x: run.x, z: run.z, width: run.width, depth: run.depth, angle: run.angle };
    });
  }
  if (item.cabinetOptions !== undefined) result.cabinetOptions = readCabinetOptions(item.cabinetOptions);
  if (decorated !== undefined) result.decorated = decorated;
  if (item.open !== undefined) {
    if (typeof item.open !== 'boolean') throw new Error('The project contains an invalid cabinet opening.');
    result.open = item.open;
  }
  if (item.hingeSide !== undefined) {
    if (!template.reversibleHinge || !['left', 'right'].includes(item.hingeSide)) throw new Error('The project contains an invalid door hinge.');
    result.hingeSide = item.hingeSide;
  }
  if (item.drawerRatios !== undefined) {
    if (!template.drawerRatios || !Array.isArray(item.drawerRatios) || item.drawerRatios.length !== template.drawerRatios.length
      || item.drawerRatios.some(ratio => !Number.isInteger(ratio) || !between(ratio, 1, drawerRatioLimit))) {
      throw new Error('The project contains invalid drawer proportions.');
    }
    result.drawerRatios = item.drawerRatios;
  }
  if (item.partEdits !== undefined) result.partEdits = readPartEdits(item.partEdits);
  if (item.cabinetInterior !== undefined) {
    if (!supportsCabinetInterior(template)) throw new Error('The project contains an invalid cabinet interior layout.');
    result.cabinetInterior = readCabinetInterior(item.cabinetInterior);
  }
  for (const field of ['rotationX', 'rotationZ']) {
    if (item[field] === undefined) continue;
    if (!between(item[field], 0, 359)) throw new Error('The project contains an invalid rotation.');
    result[field] = item[field];
  }
  if (item.countertop !== undefined) result.countertop = readCountertop(item.countertop);
  if (item.granite !== undefined) {
    if (!template.granite || !isOption(graniteMaterials, item.granite)) throw new Error('The project contains an invalid granite slab material.');
    result.granite = item.granite;
  }
  if (item.sink !== undefined) {
    if (typeof item.sink !== 'boolean') throw new Error('The project contains an invalid sink setting.');
    result.sink = item.sink;
  }
  return result;
}

export function parseProjectFile(text) {
  let contents;
  try {
    contents = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    throw new Error('This file could not be read as a 123 Home Visualizer project.');
  }
  if (contents?.format !== format || ![originalVersion, cabinetPartsVersion, finishesVersion, roomSetupVersion, openingsVersion, semiBaseVersion,
    fullBaseVersion, customPanelVersion, cabinetParametersVersion, workshopVersion, cabinetFrontsVersion, cabinetInteriorVersion].includes(contents.version)) {
    throw new Error('Choose a supported 123 Home Visualizer project (.123hv).');
  }
  const project = contents.project;
  if (!isRecord(project) || !isId(project.id) || !isName(project.name) ||
      !Array.isArray(project.items) || typeof project.staged !== 'boolean') {
    throw new Error('The project is missing required information.');
  }
  if (project.clientName !== undefined && (typeof project.clientName !== 'string' || project.clientName.length > maxClientNameLength)) {
    throw new Error('The project contains an invalid client name.');
  }

  const { room } = project;
  if (!isRecord(room) || !between(room.width, ...roomDimensionLimits.width) || !between(room.depth, ...roomDimensionLimits.depth) ||
      !between(room.height, ...roomDimensionLimits.height) || !isOption(floorMaterials, room.flooring)) {
    throw new Error('The project contains invalid room dimensions or flooring.');
  }

  const ids = new Set();
  const items = project.items.map(item => {
    const model = parseProjectItem(item);
    if (ids.has(model.id)) throw new Error('The project contains an invalid model or duplicate model ID.');
    ids.add(model.id);
    return model;
  });

  const resolvedRoom = readRoomFinishes(room);
  if (room.structure !== undefined) resolvedRoom.structure = readRoomStructure(room.structure);
  return {
    id: project.id, name: project.name, room: resolvedRoom, items, staged: project.staged,
    ...(project.clientName !== undefined && { clientName: project.clientName }),
    ...(project.cabinetParameters !== undefined && { cabinetParameters: readCabinetOptions(project.cabinetParameters, true) }),
  };
}
