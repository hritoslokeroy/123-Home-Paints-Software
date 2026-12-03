import { hasCabinetParts } from './cabinet-parts.js';
import { catalog, catalogById, makeItem } from './design.js';
import { parseProjectItem } from './project-file.js';

export const modelLibraryKey = '123-home-visualizer:model-library:v1';
export const modelCategories = {
  Base: { name: 'Base cabinets' }, Wall: { name: 'Wall' }, Tall: { name: 'Tall' },
  Appliances: { name: 'Appliances' }, Furniture: { name: 'Furniture' },
  Filler: { name: 'Filler' }, Granite: { name: 'Granite' },
};
export const baseSections = { SEMI: { name: 'SEMI' }, FULL: { name: 'FULL' } };

function categoryDetails(category, baseSection) {
  if (!Object.hasOwn(modelCategories, category)) throw new Error('Choose a model category.');
  if (category === 'Base' && !Object.hasOwn(baseSections, baseSection)) throw new Error('Choose a base cabinet section.');
  return { category, ...(category === 'Base' && { baseSection }) };
}

export function loadModelLibrary(storage = globalThis.localStorage) {
  const custom = [];
  const ids = new Set(catalog.map(entry => entry.id));
  try {
    const saved = JSON.parse(storage?.getItem(modelLibraryKey));
    for (const entry of Array.isArray(saved?.custom) ? saved.custom : []) {
      try {
        const item = parseProjectItem(entry.item);
        if (!hasCabinetParts(catalogById[item.type]) || ids.has(item.id)) continue;
        custom.push({ ...categoryDetails(entry.category, entry.baseSection), item });
        ids.add(item.id);
      } catch { /* Other saved cabinets can still be loaded. */ }
    }
    const removed = Array.isArray(saved?.removed) ? [...new Set(saved.removed.filter(id => ids.has(id)))] : [];
    return { custom, removed };
  } catch {
    return { custom, removed: [] };
  }
}

export function libraryModels(state) {
  return [...state.custom.map(({ item, category, baseSection }) => ({
    id: item.id, name: item.name, size: [item.width, item.height, item.depth], category, baseSection, item,
  })), ...catalog];
}

export function instantiateModel(entry, overrides = {}) {
  if (!entry.item) return makeItem(entry.id, overrides);
  return { ...structuredClone(entry.item), id: crypto.randomUUID(), ...overrides };
}

export function isCabinetTemplate(entry) {
  return hasCabinetParts(catalogById[entry.item?.type ?? entry.id]);
}

export function copyCabinetForEditing(item) {
  return {
    ...structuredClone(item), id: crypto.randomUUID(), x: 0, z: 0, elevation: 0, rotation: 0,
    rotationX: undefined, rotationZ: undefined,
  };
}

export function createCabinetPreset(item, name, category, baseSection) {
  const template = catalogById[item.type];
  if (!hasCabinetParts(template)) throw new Error('Choose a cabinet to save.');
  const model = parseProjectItem({
    ...copyCabinetForEditing(item), name: name.trim(), elevation: template.elevation ?? 0, open: false,
  });
  return { ...categoryDetails(category, baseSection), item: model };
}
