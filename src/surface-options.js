export const graniteMaterials = {
  'black-granite': { name: 'Black Granite', color: '#272829', grains: ['#0f1113b0', '#757b7f72', '#a7a59b54'] },
  'grey-granite': { name: 'Grey Granite', color: '#8b8982', grains: ['#33352f89', '#d7d4c6a0', '#f5f1e286'] },
  'brown-granite': { name: 'Brown Granite', color: '#615043', grains: ['#2c262399', '#ab937caa', '#d4b29e7a'] },
};

export const countertopMaterials = {
  quartz: { name: 'Cream Quartz', color: '#e2d9c8', grains: ['#a89a7a30', '#fff9e5b0'] },
  ...graniteMaterials,
};

export const wallTileLayouts = {
  none: { name: 'No tiles' },
  subway: { name: 'Subway tiles', width: 0.20, height: 0.10, staggered: true },
  square: { name: 'Square tiles', width: 0.16, height: 0.16 },
  large: { name: 'Large rectangular tiles', width: 0.60, height: 0.30 },
};

export const wallTileTextures = {
  glazed: { name: 'Glossy glaze', roughness: 0.24, surface: 'glazedTile' },
  matte: { name: 'Matte ceramic', roughness: 0.54, surface: 'ceramic' },
  textured: { name: 'Textured stone', roughness: 0.73, surface: 'texturedTile' },
  marble: { name: 'Veined marble', roughness: 0.32, surface: 'glazedTile' },
  terrazzo: { name: 'Terrazzo', roughness: 0.51, surface: 'ceramic' },
  concrete: { name: 'Cast concrete', roughness: 0.76, surface: 'texturedTile' },
  travertine: { name: 'Travertine', roughness: 0.64, surface: 'texturedTile' },
};

export const floorMaterials = {
  oak: { name: 'Natural oak', color: '#c9ab83', wood: true },
  walnut: { name: 'Walnut planks', color: '#977252', wood: true },
  stone: { name: 'Honed stone', color: '#b7b1a3', texture: 'textured', roughness: 0.63 },
  porcelain: { name: 'Porcelain tiles', color: '#dfd9ca', texture: 'glazed', roughness: 0.33 },
  marble: { name: 'Veined marble', color: '#eeeae3', texture: 'marble', roughness: 0.31 },
};

export const countertopOverhangLimit = 6000;
export const minCountertopThickness = 12;
export const defaultWallColor = '#e7dfcd';
export const tileLimits = { start: [0, 5000], height: [1, 5000], tileWidth: [20, 2400], tileHeight: [20, 2400], depth: [1, 100] };

export function canFitCountertop(template) {
  return Boolean(template?.countertop || template?.countertopOptional || template?.id === 'console');
}

export function maxCountertopThickness(item) {
  return Math.min(100, Math.max(30, item.height - 90 - 2 * item.thickness));
}

export function countertopSettings(item) {
  const overhang = item.type === 'island' ? 55 : 2;
  const { material = 'quartz', left = overhang, right = overhang, thickness = 30 } = item.countertop ?? {};
  const slabThickness = item.partEdits?.countertop?.height ?? thickness;
  return { material, left, right, thickness: Math.min(maxCountertopThickness(item), Math.max(minCountertopThickness, slabThickness)) };
}

export function sinkEnabled(item) {
  return item.sink ?? item.type === 'sink';
}

export function wallTileSettings(room, staged) {
  return { layout: staged ? 'subway' : 'none', texture: 'matte', color: '#d8cdb8', ...room.wallTiles };
}

export function wallTilesFor(room, staged, id, partition = false) {
  const settings = { ...wallTileSettings(room, staged && !partition), ...(partition && { layout: 'none' }), ...room.wallFinishes?.[id] };
  const layout = wallTileLayouts[settings.layout];
  const start = Math.min(room.height - 1, settings.start ?? 900);
  return {
    ...settings, start,
    height: Math.min(room.height - start, settings.height ?? 670), depth: settings.depth ?? 8,
    tileWidth: settings.tileWidth ?? (layout.width ?? 0.20) * 1000,
    tileHeight: settings.tileHeight ?? (layout.height ?? 0.10) * 1000,
  };
}
