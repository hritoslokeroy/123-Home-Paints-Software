import {
  countertopMaterials, countertopOverhangLimit, maxCountertopThickness, minCountertopThickness, sinkEnabled,
} from './surface-options.js';
import { lowerHandleOptions, upperHandleOptions } from './cabinet-options.js';
import { cabinetConstruction, cabinetInteriorLayout, removeCabinetInteriorSubtree, supportsCabinetInterior } from './cabinet-interior.js';

export const partOffsetLimit = 12000;
export const partSizeLimit = 5000 + 2 * countertopOverhangLimit;
export const partDimensions = ['width', 'height', 'depth'];
export const drawerRatioLimit = 6;
const [WIDTH, HEIGHT, DEPTH] = [0, 1, 2];

export const hasCabinetParts = supportsCabinetInterior;

export function partOffset(item, id) {
  const { x = 0, y = 0, z = 0 } = item.partEdits?.[id] ?? {};
  return { x, y, z };
}

export function changeCabinetPart(item, id, changes) {
  const interiorPart = /^interior-(c[0-9]{2}[ab]*)-(panel|door|drawer|drawer-face)$/.exec(id);
  if (interiorPart && item.cabinetInterior?.[interiorPart[1]]) {
    const [, compartment, kind] = interiorPart;
    if (changes.deleted === true) return removeCabinetInteriorSubtree(item, compartment);
    if (kind === 'panel') return null;
  }
  const previous = item.partEdits?.[id];
  const values = { ...previous, ...partOffset(item, id), deleted: Boolean(previous?.deleted) };
  if (values.deleted || Object.entries(changes).every(([field, value]) => values[field] === value)) return null;
  return { partEdits: { ...item.partEdits, [id]: { ...previous, ...changes } } };
}

export function changeFrontAppearance(item, front, field, value) {
  if (front.style !== 'slab' || front[field] === value) return null;
  if (field === 'handle' && !Object.hasOwn(upperHandleOptions, value)) return null;
  const change = changeCabinetPart(item, front.id, { [field]: value });
  const oldHandle = item.partEdits?.[front.handleId];
  if (change && field === 'handle' && oldHandle?.deleted) {
    const { deleted: _, ...edit } = oldHandle;
    if (Object.keys(edit).length) change.partEdits[front.handleId] = edit;
    else delete change.partEdits[front.handleId];
  }
  return change;
}

export function partDimensionLimits(item, part, field) {
  if (field === 'height' && part.style === 'countertop') return [minCountertopThickness, maxCountertopThickness(item)];
  if (part.cutout && field !== 'height') {
    const [width, depth, x, z] = part.cutout;
    const span = field === 'width' ? width + 2 * Math.abs(x) : depth + 2 * Math.abs(z);
    return [Math.ceil(span + 2), partSizeLimit];
  }
  return [1, partSizeLimit];
}

// Positions and dimensions are in millimeters, relative to the parent part or cabinet.
export function cabinetParts(item, template) {
  if (!hasCabinetParts(template)) return [];
  const { width: w, height: h, depth: d, thickness: t, type, open } = item;
  const island = type === 'island';
  const construction = cabinetConstruction(item, template);
  const { toe, countertop, topThickness, bodyHeight, innerWidth, bodyDepth, bodyZ, frontEdge, bayHinges, dividers, shelves, stile, rail } = construction;
  const faceZ = frontEdge + 1 + t / 2;
  const sink = countertop && sinkEnabled(item);
  const sinkW = Math.min(w * 0.65, 550, innerWidth - 6);
  const sinkD = d * 0.60;
  const custom = item.cabinetInterior && cabinetInteriorLayout(item, template, construction);
  const customPanels = custom?.panels.filter(panel => !panel.fixed) ?? [];
  const customFronts = custom?.compartments.filter(compartment => compartment.canAddFront[compartment.frontType]) ?? [];
  const parts = new Map();

  function add(id, name, position, options = {}) {
    if ((!options.parametric && item.partEdits?.[id]?.deleted) || (options.parent && !parts.has(options.parent))) return;
    const part = { id, name, position, ...options };
    parts.set(id, part);
    return part;
  }

  function board(id, name, position, size, cut, options = {}) {
    if (!size.every(dimension => dimension > 0)) return;
    const edit = options.parametric ? undefined : item.partEdits?.[id];
    if (edit) size = size.map((dimension, index) => {
      const field = partDimensions[index];
      if (edit[field] === undefined) return dimension;
      const [min, max] = partDimensionLimits(item, options, field);
      return Math.min(max, Math.max(min, edit[field]));
    });
    const [label, axes, ...material] = cut ?? [];
    const cutRow = cut && [label, ...axes.map(axis => size[axis]), ...material];
    const exterior = options.style === 'slab' ? {
      exteriorFace: 'fascia', externalFinish: edit?.externalFinish ?? item.cabinetOptions?.externalFinish ?? item.finish,
    } : {};
    return add(id, name, position, { size, cut: cutRow, ...exterior, ...options });
  }

  function frontHandle(id, name, face, upper = false, hinge = 0) {
    if (!face) return;
    const options = upper ? upperHandleOptions : lowerHandleOptions;
    const { upperHandle, lowerHandle } = item.cabinetOptions ?? {};
    const override = item.partEdits?.[face.id]?.handle;
    const preferred = upper ? upperHandle : lowerHandle;
    const defaultHandle = Object.hasOwn(options, preferred) ? preferred : upper ? 'bar' : 'aluminium';
    const handle = Object.hasOwn(upperHandleOptions, override) ? override : defaultHandle;
    const choice = upperHandleOptions[handle];
    face.handleId = id;
    face.handle = null;
    if (!choice.style || item.partEdits?.[id]?.deleted) return;
    face.handle = handle;
    const [width, height, depth] = face.size;
    const x = face.center ?? 0, z = depth / 2 + (face.centerZ ?? 0);
    const edgePull = choice.style === 'g-profile';
    const position = edgePull ? [x, height / (upper ? -2 : 2), z]
      : [x - hinge * Math.max(0, width / 2 - 76), (type === 'wall' ? -1 : 1) * Math.max(0, height / 2 - 80), z + 5];
    const length = edgePull ? Math.max(1, width - 4) : Math.min(120, width * 0.66);
    add(id, name + (edgePull ? ' G-profile handle' : ' handle'), position, {
      parent: face.id, frontId: face.id, style: choice.style, color: choice.color, inverted: edgePull && upper, length: item.partEdits?.[id]?.width ?? length,
    });
  }

  const bodyY = toe + bodyHeight / 2;
  if (template.frameDoors) {
    const clearWidth = w - 2 * stile;
    for (const [side, sign] of [['left', -1], ['right', 1]]) {
      board('frame-stile-' + side, 'Frame stile (' + side + ')', [sign * (w - stile) / 2, bodyY, bodyZ],
        [stile, bodyHeight, bodyDepth], ['Frame stile', [HEIGHT, WIDTH, DEPTH]], { exteriorFace: 'front' });
    }
    for (const [side, sign] of [['bottom', -1], ['top', 1]]) {
      board('frame-rail-' + side, 'Frame rail (' + side + ')', [0, bodyY + sign * (bodyHeight - rail) / 2, bodyZ],
        [clearWidth, rail, bodyDepth], ['Frame rail', [WIDTH, HEIGHT, DEPTH]], { exteriorFace: 'front' });
    }
  } else {
    for (const [side, sign] of [['Left', -1], ['Right', 1]]) {
      board('side-' + side.toLowerCase(), side + ' side panel', [sign * (w - t) / 2, bodyY, bodyZ],
        [t, bodyHeight, bodyDepth], ['Side panel', [HEIGHT, DEPTH, WIDTH]], { exteriorFace: side.toLowerCase() });
    }
    const topY = toe + bodyHeight - t / 2;
    if ((template.doorBays || template.drawerRatios) && !sink) {
      const railDepth = Math.min(75, Math.floor(bodyDepth / 4));
      for (const [side, sign] of [['front', 1], ['back', -1]]) {
        board('top-rail-' + side, 'Top rail (' + side + ')', [0, topY, bodyZ + sign * (bodyDepth - railDepth) / 2],
          [innerWidth, t, railDepth], ['Top rail', [WIDTH, DEPTH, HEIGHT]]);
      }
    } else {
      board('top', 'Top panel', [0, topY, bodyZ], [innerWidth, t, bodyDepth],
        ['Top and bottom', [WIDTH, DEPTH, HEIGHT]], sink ? { cutout: [sinkW, sinkD, 0, -bodyZ] }
          : !countertop && toe === 0 ? { exteriorFace: 'top' } : undefined);
    }
    board('bottom', 'Bottom panel', [0, toe + t / 2, bodyZ], [innerWidth, t, bodyDepth],
      ['Top and bottom', [WIDTH, DEPTH, HEIGHT]], template.category === 'Wall' ? { exteriorFace: 'bottom' } : undefined);
    board('back', 'Back panel', [0, bodyY, -d / 2 + 3], [w, bodyHeight, 6],
      ['Back panel', [HEIGHT, WIDTH, DEPTH], 'Plywood'], { material: 'plywood', ...(island && { exteriorFace: 'back' }) });
    dividers.forEach((x, index) => {
      const headroom = sink && Math.abs(x) - t / 2 < sinkW / 2 ? Math.max(t, 120 - topThickness) : t;
      const height = bodyHeight - t - headroom;
      board(`divider-${index + 1}`, `Divider ${index + 1}`, [x, toe + t + height / 2, bodyZ],
        [t, height, bodyDepth], ['Internal divider', [HEIGHT, DEPTH, WIDTH]]);
    });
  }
  if (template.skirtingFinish) {
    const frontInset = Math.min(50, bodyDepth / 5);
    const backInset = Math.min(12, bodyDepth / 8);
    const width = w - 20;
    const depth = bodyDepth - frontInset - backInset;
    const z = bodyZ + (backInset - frontInset) / 2;
    const material = { material: 'skirting', exteriorFace: 'all' };
    for (const [side, sign] of [['front', 1], ['back', -1]]) {
      board(`skirting-${side}`, `Wooden skirting (${side})`, [0, toe / 2, z + sign * (depth - t) / 2],
        [width, toe, t], ['Skirting front / back', [WIDTH, HEIGHT, DEPTH]], material);
    }
    const returnDepth = depth - 2 * t;
    for (const [side, sign] of [['left', -1], ['right', 1]]) {
      board(`skirting-${side}`, `Wooden skirting (${side})`, [sign * (width - t) / 2, toe / 2, z],
        [t, toe, returnDepth], ['Skirting return', [DEPTH, HEIGHT, WIDTH]], material);
    }
    dividers.forEach((x, index) => {
      board(`skirting-support-${index + 1}`, `Skirting support ${index + 1}`, [x, toe / 2, z],
        [t, toe, returnDepth], ['Skirting support', [DEPTH, HEIGHT, WIDTH]], material);
    });
  } else if (toe) {
    board('toe-kick', 'Toe kick', [0, toe / 2, frontEdge - 50],
      [w, toe, t], ['Toe kick', [WIDTH, HEIGHT, DEPTH]], { material: 'dark', exteriorFace: 'all' });
  }

  shelves.forEach((y, index) => {
    const i = index + 1;
    board('shelf-' + i, 'Shelf ' + i, [0, y, bodyZ - 7.5],
      [innerWidth, t, bodyDepth - 15], ['Shelf', [WIDTH, DEPTH, HEIGHT]]);
  });

  function drawer(id, name, x, y, faceWidth, faceHeight, boxWidth, boxDepth, extension, boxHeightLimit, upper = false) {
    const boxZ = frontEdge - boxDepth / 2 - 8;
    const boxHeight = Math.min(boxHeightLimit, faceHeight - 18);
    const bottomY = -faceHeight / 2 + 12;
    add(id, name, [x, y, open ? boxDepth * extension : 0], { openable: true });
    const face = board(id + '-face', name + ' face', [0, 0, faceZ], [faceWidth, faceHeight, t],
      ['Drawer front', [WIDTH, HEIGHT, DEPTH]], { parent: id, style: 'slab' });
    frontHandle(id + '-handle', name, face, upper);
    const plywood = { parent: id, material: 'plywood' };
    const boxY = bottomY + (boxHeight + 6) / 2;
    for (const [side, sign] of [['Left', -1], ['Right', 1]]) {
      board(id + '-' + side.toLowerCase(), name + ' ' + side.toLowerCase() + ' side',
        [sign * (boxWidth + 12) / 2, boxY, boxZ], [12, boxHeight, boxDepth],
        ['Drawer box side', [DEPTH, HEIGHT, WIDTH], 'Plywood'], plywood);
    }
    for (const [side, sign] of [['front', 1], ['back', -1]]) {
      board(id + '-' + side, name + ' box ' + side,
        [0, boxY, boxZ + sign * (boxDepth - 12) / 2], [boxWidth, boxHeight, 12],
        ['Drawer box front / back', [WIDTH, HEIGHT, DEPTH], 'Plywood'], plywood);
    }
    board(id + '-bottom', name + ' bottom', [0, bottomY, boxZ], [boxWidth, 6, boxDepth],
      ['Drawer bottom', [WIDTH, DEPTH, HEIGHT], 'Plywood'], plywood);
  }

  const drawerUnit = type === 'drawer' || template.drawerRatios;
  const replacesSlideOuts = customPanels.length || customFronts.length;
  if (drawerUnit && !replacesSlideOuts) {
    const stockDrawer = (row, y, faceHeight, extension, boxHeightLimit) => drawer(`drawer-${row + 1}`, `Drawer ${row + 1}`,
      0, y, w - 4, faceHeight, innerWidth - 52, bodyDepth - 45, extension, boxHeightLimit);
    if (template.drawerRatios) {
      const ratios = item.drawerRatios ?? template.drawerRatios;
      const gap = 4;
      const total = ratios.reduce((sum, ratio) => sum + ratio, 0);
      const space = bodyHeight - gap * (ratios.length + 1);
      const heights = ratios.map(ratio => Math.floor(space * ratio / total));
      const remainder = space - heights.reduce((sum, height) => sum + height, 0);
      let top = toe + bodyHeight - gap - remainder / 2;
      heights.forEach((faceHeight, row) => {
        stockDrawer(row, top - faceHeight / 2, faceHeight, 0.72 - row * 0.12, 200);
        top -= faceHeight + gap;
      });
    } else {
      const faceHeight = Math.floor((bodyHeight - 8) / 3);
      for (let row = 0; row < 3; row++) stockDrawer(row, toe + (row + 0.5) * bodyHeight / 3, faceHeight, 0.86 - row * 0.12, 110);
    }
  } else if (template.pullout && !replacesSlideOuts) {
    const trayWidth = innerWidth - 22;
    const trayDepth = bodyDepth - 40;
    const trayZ = frontEdge - trayDepth / 2 - 8;
    const faceHeight = bodyHeight - 4;
    add('pullout', 'Pullout', [0, 0, open ? trayDepth * 0.84 : 0], { openable: true });
    const face = board('pullout-face', 'Pullout face', [0, bodyY, faceZ], [w - 4, faceHeight, t],
      ['Pullout front', [WIDTH, HEIGHT, DEPTH]], { parent: 'pullout', style: 'slab' });
    frontHandle('pullout-handle', 'Pullout', face);
    for (const [index, level] of [0.17, 0.57].entries()) {
      const id = 'pullout-tray-' + (index + 1);
      const name = 'Pullout tray ' + (index + 1);
      const y = toe + bodyHeight * level;
      const tray = board(id, name, [0, y, trayZ], [trayWidth, 12, trayDepth],
        ['Pullout tray bottom', [DEPTH, WIDTH, HEIGHT], 'Plywood'], { parent: 'pullout', material: 'plywood' });
      if (!tray) continue;
      const [width, height, depth] = tray.size;
      const railY = 19 + (height - 12) / 2;
      for (const [side, sign] of [['left', -1], ['right', 1]]) {
        board(id + '-' + side, name + ' ' + side + ' rail', [sign * (width - 5) / 2, railY, 0],
          [5, 38, depth], undefined, { parent: id, material: 'metal' });
      }
      for (const [side, sign] of [['front', 1], ['back', -1]]) {
        board(id + '-' + side, name + ' ' + side + ' rail', [0, railY, sign * (depth - 5) / 2],
          [width - 10, 38, 5], undefined, { parent: id, material: 'metal' });
      }
    }
  } else if (type !== 'shelf' && !drawerUnit && !template.pullout) {
    const columns = bayHinges?.length ?? template.frameDoors ?? (w > 620 ? 2 : 1);
    const rows = type === 'tall' ? 2 : 1;
    const doorWidth = Math.floor(w / columns) - 4, doorHeight = Math.floor(bodyHeight / rows) - 4;
    // Allow clearance for both the door and its edge pull at shared divider hinges.
    const pivotDepth = bayHinges ? t / 2 + 15 : 0;
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < columns; col++) {
        const id = `door-${row + 1}-${col + 1}`;
        const section = rows === 1 ? '' : row === 0 ? 'Lower ' : 'Upper ';
        const side = columns === 2 ? (col === 0 ? 'left ' : 'right ') : '';
        const label = section + side + 'door' + (columns > 2 ? ` ${col + 1}` : '');
        const name = label[0].toUpperCase() + label.slice(1);
        const hinge = template.reversibleHinge && item.hingeSide === 'right' ? 1 : bayHinges?.[col] ?? (col === 0 ? -1 : 1);
        const centerX = (col + 0.5) * w / columns - w / 2;
        const x = centerX + hinge * doorWidth / 2;
        const y = toe + (row + 0.5) * bodyHeight / rows;
        if (customFronts.some(front => front.left + 2 < centerX + doorWidth / 2 && front.right - 2 > centerX - doorWidth / 2
          && front.bottom + 2 < y + doorHeight / 2 && front.top - 2 > y - doorHeight / 2)) continue;
        const door = board(id, name, [x, y, faceZ + pivotDepth], [doorWidth, doorHeight, t], ['Door', [WIDTH, HEIGHT, DEPTH]],
          { style: 'slab', centerZ: -pivotDepth, yaw: open ? hinge * (bayHinges ? 84 : 100) : 0, openable: true });
        if (!door) continue;
        door.center = -hinge * door.size[0] / 2;
        const upper = template.category === 'Wall' || (type === 'tall' && row > 0);
        frontHandle(id + '-handle', name, door, upper, hinge);
      }
    }
  }

  for (const panel of customPanels) {
    const { left, right, bottom, top, back, front } = panel;
    const horizontal = panel.orientation === 'horizontal';
    const name = horizontal ? 'Interior shelf' : 'Interior divider';
    const cutAxes = horizontal ? [WIDTH, DEPTH, HEIGHT] : [HEIGHT, DEPTH, WIDTH];
    const interiorFace = horizontal ? ['top', 'bottom'] : ['left', 'right'];
    board(panel.partId, name, [(left + right) / 2, (bottom + top) / 2, (back + front) / 2],
      [right - left, top - bottom, front - back], [name, cutAxes], { interiorFace, parametric: true });
  }
  for (const front of customFronts) {
    const { left, right, bottom, top, back, front: edge, frontType } = front;
    const prefix = `interior-${front.id}`;
    const width = right - left - 4, height = top - bottom - 4;
    const x = (left + right) / 2, y = (bottom + top) / 2;
    const upper = template.category === 'Wall' || (type === 'tall' && y > bodyY);
    if (frontType === 'drawer') {
      drawer(`${prefix}-drawer`, 'Compartment drawer', x, y, width, height, right - left - 28, edge - back - 24, 0.8, 200, upper);
    } else {
      const hinge = item.hingeSide === 'right' ? 1 : -1;
      const door = board(`${prefix}-door`, 'Compartment door', [x + hinge * width / 2, y, faceZ], [width, height, t],
        ['Door', [WIDTH, HEIGHT, DEPTH]], { style: 'slab', yaw: open ? hinge * 94 : 0, openable: true });
      if (!door) continue;
      door.center = -hinge * door.size[0] / 2;
      frontHandle(`${prefix}-door-handle`, door.name, door, upper, hinge);
    }
  }

  if (countertop) {
    const { material, left, right } = countertop;
    const topW = w + left + right, topD = d + (island ? 100 : 20);
    const topX = (right - left) / 2;
    const topZ = island ? 25 : type === 'sink' ? 0 : 6;
    board('countertop', 'Countertop', [topX, h - topThickness / 2, topZ], [topW, topThickness, topD],
      ['Countertop', [WIDTH, DEPTH, HEIGHT], countertopMaterials[material].name],
      { style: 'countertop', material, cutout: sink ? [sinkW, sinkD, -topX, -topZ] : null });
    if (sink) {
      add('sink-bowl', 'Sink bowl', [-topX, topThickness / 2 - 54, -topZ],
        { parent: 'countertop', style: 'sink-bowl', sinkW, sinkD });
      add('faucet', 'Faucet', [-topX, topThickness / 2, -topZ - sinkD * 0.63],
        { parent: 'countertop', style: 'faucet', sinkD });
    }
    if (island && item.decorated) {
      const x = sink ? w * 0.3 : w * 0.15;
      add('fruit-bowl', 'Fruit bowl', [x - topX, topThickness / 2 + 20, 50 - topZ], { parent: 'countertop', style: 'fruit' });
    }
  }

  if (type === 'shelf') {
    for (let i = 0; i < 4; i++) {
      const height = 60 + (i % 2) * 40;
      add('cup-' + (i + 1), 'Cup ' + (i + 1),
        [w * (i - 1.5) / 4.8, (t + height) / 2, d * 0.15 - bodyZ],
        { parent: i < 3 ? 'bottom' : 'shelf-1', style: 'cup', index: i, height });
    }
  }
  return [...parts.values()];
}
