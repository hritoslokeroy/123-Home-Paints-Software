import { catalogById, finishById } from './design.js';
import { partOffsetLimit } from './cabinet-parts.js';

const format = '123-home-visualizer';
const originalVersion = 1;
const cabinetPartsVersion = 2;
const idPattern = /^[a-zA-Z0-9_-]{1,80}$/;
const partIdPattern = /^[a-z][a-z0-9-]{0,54}$/;

export const maxProjectFileBytes = 8 * 1024 * 1024;

const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const between = (value, min, max) => Number.isFinite(value) && value >= min && value <= max;
const isId = value => typeof value === 'string' && idPattern.test(value);
const isName = value => typeof value === 'string' && value.trim().length > 0 && value.length <= 70;

export function serializeProject(project) {
  const hasCabinetChanges = project.items.some(item => item.open !== undefined || item.partEdits !== undefined);
  const version = hasCabinetChanges ? cabinetPartsVersion : originalVersion;
  return JSON.stringify({ format, version, project }, null, 2) + '\n';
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
    if (edit.deleted !== undefined) {
      if (typeof edit.deleted !== 'boolean') throw invalid();
      result.deleted = edit.deleted;
    }
    return [id, result];
  }));
}

export function parseProjectFile(text) {
  let contents;
  try {
    contents = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    throw new Error('This file could not be read as a 123 Home Visualizer project.');
  }
  if (contents?.format !== format || ![originalVersion, cabinetPartsVersion].includes(contents.version)) {
    throw new Error('Choose a supported 123 Home Visualizer project (.123hv).');
  }
  const project = contents.project;
  if (!isRecord(project) || !isId(project.id) || !isName(project.name) ||
      !Array.isArray(project.items) || typeof project.staged !== 'boolean') {
    throw new Error('The project is missing required information.');
  }

  const { room } = project;
  if (!isRecord(room) || !between(room.width, 2200, 12000) || !between(room.depth, 2200, 12000) ||
      !between(room.height, 1800, 5000) || !['oak', 'stone'].includes(room.flooring)) {
    throw new Error('The project contains invalid room dimensions or flooring.');
  }

  const ids = new Set();
  const items = project.items.map(item => {
    if (!isRecord(item)) throw new Error('The project contains an invalid model.');
    const { id, type, name, width, height, depth, x, z, elevation, rotation, finish, thickness, decorated } = item;
    if (!isId(id) || ids.has(id) || !isName(name) || typeof type !== 'string' || !Object.hasOwn(catalogById, type) ||
        typeof finish !== 'string' || !Object.hasOwn(finishById, finish) || !between(width, 150, 5000) || !between(height, 160, 3500) ||
        !between(depth, 150, 5000) || !between(x, -6000, 6000) || !between(z, -6000, 6000) ||
        !between(elevation, 0, 5000) || !between(rotation, 0, 359) || !between(thickness, 9, 30) ||
        (decorated !== undefined && typeof decorated !== 'boolean')) {
      throw new Error('The project contains an invalid model, dimension, or finish.');
    }
    ids.add(id);
    const result = { id, type, name, width, height, depth, x, z, elevation, rotation, finish, thickness };
    if (decorated !== undefined) result.decorated = decorated;
    if (item.open !== undefined) {
      if (typeof item.open !== 'boolean') throw new Error('The project contains an invalid cabinet opening.');
      result.open = item.open;
    }
    if (item.partEdits !== undefined) result.partEdits = readPartEdits(item.partEdits);
    return result;
  });

  const { width, depth, height, flooring } = room;
  return { id: project.id, name: project.name, room: { width, depth, height, flooring }, items, staged: project.staged };
}
