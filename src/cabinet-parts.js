import { countertopMaterials, countertopSettings, sinkEnabled } from './surface-options.js';

export const partOffsetLimit = 12000;
export const drawerRatioLimit = 6;

export function hasCabinetParts(template) {
  return Boolean(template && !template.appliance && !template.furniture);
}

export function partOffset(item, id) {
  const { x = 0, y = 0, z = 0 } = item.partEdits?.[id] ?? {};
  return { x, y, z };
}

export function changeCabinetPart(item, id, changes) {
  const previous = item.partEdits?.[id];
  const values = { ...partOffset(item, id), deleted: Boolean(previous?.deleted) };
  if (values.deleted || Object.entries(changes).every(([field, value]) => values[field] === value)) return null;
  return { partEdits: { ...item.partEdits, [id]: { ...previous, ...changes } } };
}

// Positions and dimensions are in millimeters, relative to the parent part or cabinet.
export function cabinetParts(item, template) {
  if (!hasCabinetParts(template)) return [];
  const { width: w, height: h, depth: d, thickness: t, type, open } = item;
  const island = type === 'island';
  const toe = template.countertop || template.skirtingFinish || type === 'console' ? 90 : 0;
  const countertop = template.countertop || item.countertop ? countertopSettings(item) : null;
  const topThickness = countertop?.thickness ?? 0;
  const bodyHeight = h - toe - topThickness;
  const innerWidth = w - 2 * t;
  const bodyDepth = d - t;
  const bodyZ = 6 - t / 2;
  const frontEdge = bodyZ + bodyDepth / 2;
  const faceZ = frontEdge + 1 + t / 2;
  const sink = countertop && sinkEnabled(item);
  const sinkW = Math.min(w * 0.65, 550, innerWidth - 6);
  const sinkD = d * 0.60;
  const bayHinges = template.doorBays?.flatMap(count => count === 2 ? [-1, 1] : [-1]);
  const dividers = [];
  if (template.doorBays) {
    let doors = 0;
    for (const bay of template.doorBays.slice(0, -1)) {
      doors += bay;
      dividers.push(w * (doors / bayHinges.length - 0.5));
    }
  }
  const parts = new Map();

  function add(id, name, position, options = {}) {
    if (item.partEdits?.[id]?.deleted || (options.parent && !parts.has(options.parent))) return;
    parts.set(id, { id, name, position, ...options });
  }

  function board(id, name, position, size, cut, options) {
    if (size.every(dimension => dimension > 0)) add(id, name, position, { size, cut, ...options });
  }

  const bodyY = toe + bodyHeight / 2;
  if (template.frameDoors) {
    const stile = Math.min(52, Math.floor(w / 5));
    const rail = Math.min(55, Math.floor(bodyHeight / 5));
    const clearWidth = w - 2 * stile;
    for (const [side, sign] of [['left', -1], ['right', 1]]) {
      board('frame-stile-' + side, 'Frame stile (' + side + ')', [sign * (w - stile) / 2, bodyY, bodyZ],
        [stile, bodyHeight, bodyDepth], ['Frame stile', bodyHeight, stile, bodyDepth]);
    }
    for (const [side, sign] of [['bottom', -1], ['top', 1]]) {
      board('frame-rail-' + side, 'Frame rail (' + side + ')', [0, bodyY + sign * (bodyHeight - rail) / 2, bodyZ],
        [clearWidth, rail, bodyDepth], ['Frame rail', clearWidth, rail, bodyDepth]);
    }
  } else {
    for (const [side, sign] of [['Left', -1], ['Right', 1]]) {
      board('side-' + side.toLowerCase(), side + ' side panel', [sign * (w - t) / 2, bodyY, bodyZ],
        [t, bodyHeight, bodyDepth], ['Side panel', bodyHeight, bodyDepth, t]);
    }
    const topY = toe + bodyHeight - t / 2;
    if ((template.doorBays || template.drawerRatios) && !sink) {
      const railDepth = Math.min(75, Math.floor(bodyDepth / 4));
      for (const [side, sign] of [['front', 1], ['back', -1]]) {
        board('top-rail-' + side, 'Top rail (' + side + ')', [0, topY, bodyZ + sign * (bodyDepth - railDepth) / 2],
          [innerWidth, t, railDepth], ['Top rail', innerWidth, railDepth, t]);
      }
    } else {
      board('top', 'Top panel', [0, topY, bodyZ], [innerWidth, t, bodyDepth],
        ['Top and bottom', innerWidth, bodyDepth, t], sink ? { cutout: [sinkW, sinkD, 0, -bodyZ] } : undefined);
    }
    board('bottom', 'Bottom panel', [0, toe + t / 2, bodyZ], [innerWidth, t, bodyDepth], ['Top and bottom', innerWidth, bodyDepth, t]);
    board('back', 'Back panel', [0, bodyY, -d / 2 + 3], [w, bodyHeight, 6], ['Back panel', bodyHeight, w, 6, 'Plywood'], { material: 'plywood' });
    dividers.forEach((x, index) => {
      const headroom = sink && Math.abs(x) - t / 2 < sinkW / 2 ? Math.max(t, 120 - topThickness) : t;
      const height = bodyHeight - t - headroom;
      board(`divider-${index + 1}`, `Divider ${index + 1}`, [x, toe + t + height / 2, bodyZ],
        [t, height, bodyDepth], ['Internal divider', height, bodyDepth, t]);
    });
  }
  if (template.skirtingFinish) {
    const frontInset = Math.min(50, bodyDepth / 5);
    const backInset = Math.min(12, bodyDepth / 8);
    const width = w - 20;
    const depth = bodyDepth - frontInset - backInset;
    const z = bodyZ + (backInset - frontInset) / 2;
    const material = { material: 'skirting' };
    for (const [side, sign] of [['front', 1], ['back', -1]]) {
      board(`skirting-${side}`, `Wooden skirting (${side})`, [0, toe / 2, z + sign * (depth - t) / 2],
        [width, toe, t], ['Skirting front / back', width, toe, t], material);
    }
    const returnDepth = depth - 2 * t;
    for (const [side, sign] of [['left', -1], ['right', 1]]) {
      board(`skirting-${side}`, `Wooden skirting (${side})`, [sign * (width - t) / 2, toe / 2, z],
        [t, toe, returnDepth], ['Skirting return', returnDepth, toe, t], material);
    }
    dividers.forEach((x, index) => {
      board(`skirting-support-${index + 1}`, `Skirting support ${index + 1}`, [x, toe / 2, z],
        [t, toe, returnDepth], ['Skirting support', returnDepth, toe, t], material);
    });
  } else if (toe) {
    board('toe-kick', 'Toe kick', [0, toe / 2, frontEdge - 50],
      [w, toe, t], ['Toe kick', w, toe, t], { material: 'dark' });
  }

  const shelves = template.frameDoors || template.pullout || template.drawerRatios || dividers.length ? 0 : ({ drawer: 0, sink: 0, tall: 4, wall: 2, shelf: 2 }[type] ?? 1);
  for (let i = 1; i <= shelves; i++) {
    const y = toe + t + i * (bodyHeight - 2 * t) / (shelves + 1);
    board('shelf-' + i, 'Shelf ' + i, [0, y, bodyZ - 7.5],
      [innerWidth, t, bodyDepth - 15], ['Shelf', innerWidth, bodyDepth - 15, t]);
  }

  if (type === 'drawer' || template.drawerRatios) {
    const boxDepth = bodyDepth - 45, boxWidth = innerWidth - 52;
    const boxZ = frontEdge - boxDepth / 2 - 8;
    function drawer(row, y, faceHeight, extension, boxHeightLimit) {
      const id = 'drawer-' + (row + 1), name = 'Drawer ' + (row + 1);
      const boxHeight = Math.min(boxHeightLimit, faceHeight - 18);
      const bottomY = -faceHeight / 2 + 12;
      add(id, name, [0, y, open ? boxDepth * extension : 0], { openable: true });
      board(id + '-face', name + ' face', [0, 0, faceZ], [w - 4, faceHeight, t],
        ['Drawer front', w - 4, faceHeight, t], { parent: id, style: 'slab' });
      add(id + '-handle', name + ' G-profile handle', [0, faceHeight / 2, t / 2],
        { parent: id + '-face', style: 'g-profile', length: w - 8 });
      const plywood = { parent: id, material: 'plywood' };
      const boxY = bottomY + (boxHeight + 6) / 2;
      for (const [side, sign] of [['Left', -1], ['Right', 1]]) {
        board(id + '-' + side.toLowerCase(), name + ' ' + side.toLowerCase() + ' side',
          [sign * (boxWidth + 12) / 2, boxY, boxZ], [12, boxHeight, boxDepth],
          ['Drawer box side', boxDepth, boxHeight, 12, 'Plywood'], plywood);
      }
      for (const [side, sign] of [['front', 1], ['back', -1]]) {
        board(id + '-' + side, name + ' box ' + side,
          [0, boxY, boxZ + sign * (boxDepth - 12) / 2], [boxWidth, boxHeight, 12],
          ['Drawer box front / back', boxWidth, boxHeight, 12, 'Plywood'], plywood);
      }
      board(id + '-bottom', name + ' bottom', [0, bottomY, boxZ], [boxWidth, 6, boxDepth],
        ['Drawer bottom', boxWidth, boxDepth, 6, 'Plywood'], plywood);
    }
    if (template.drawerRatios) {
      const ratios = item.drawerRatios ?? template.drawerRatios;
      const gap = 4;
      const total = ratios.reduce((sum, ratio) => sum + ratio, 0);
      const space = bodyHeight - gap * (ratios.length + 1);
      const heights = ratios.map(ratio => Math.floor(space * ratio / total));
      const remainder = space - heights.reduce((sum, height) => sum + height, 0);
      let top = toe + bodyHeight - gap - remainder / 2;
      heights.forEach((faceHeight, row) => {
        drawer(row, top - faceHeight / 2, faceHeight, 0.72 - row * 0.12, 200);
        top -= faceHeight + gap;
      });
    } else {
      const faceHeight = Math.floor((bodyHeight - 8) / 3);
      for (let row = 0; row < 3; row++) drawer(row, toe + (row + 0.5) * bodyHeight / 3, faceHeight, 0.86 - row * 0.12, 110);
    }
  } else if (template.pullout) {
    const trayWidth = innerWidth - 22;
    const trayDepth = bodyDepth - 40;
    const trayZ = frontEdge - trayDepth / 2 - 8;
    const faceHeight = bodyHeight - 4;
    add('pullout', 'Pullout', [0, 0, open ? trayDepth * 0.84 : 0], { openable: true });
    board('pullout-face', 'Pullout face', [0, bodyY, faceZ], [w - 4, faceHeight, t],
      ['Pullout front', w - 4, faceHeight, t], { parent: 'pullout', style: 'slab' });
    add('pullout-handle', 'Pullout G-profile handle', [0, faceHeight / 2, t / 2],
      { parent: 'pullout-face', style: 'g-profile', length: w - 8 });
    for (const [index, level] of [0.17, 0.57].entries()) {
      const id = 'pullout-tray-' + (index + 1);
      const name = 'Pullout tray ' + (index + 1);
      const y = toe + bodyHeight * level;
      board(id, name, [0, y, trayZ], [trayWidth, 12, trayDepth],
        ['Pullout tray bottom', trayDepth, trayWidth, 12, 'Plywood'], { parent: 'pullout', material: 'plywood' });
      for (const [side, sign] of [['left', -1], ['right', 1]]) {
        board(id + '-' + side, name + ' ' + side + ' rail', [sign * (trayWidth - 5) / 2, 19, 0],
          [5, 38, trayDepth], undefined, { parent: id, material: 'metal' });
      }
      for (const [side, sign] of [['front', 1], ['back', -1]]) {
        board(id + '-' + side, name + ' ' + side + ' rail', [0, 19, sign * (trayDepth - 5) / 2],
          [trayWidth - 10, 38, 5], undefined, { parent: id, material: 'metal' });
      }
    }
  } else if (type !== 'shelf') {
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
        const center = -hinge * doorWidth / 2;
        const x = (col + 0.5) * w / columns - w / 2 - center;
        const y = toe + (row + 0.5) * bodyHeight / rows;
        board(id, name, [x, y, faceZ + pivotDepth], [doorWidth, doorHeight, t],
          ['Door', doorWidth, doorHeight, t],
          { style: 'slab', center, centerZ: -pivotDepth, yaw: open ? hinge * (bayHinges ? 84 : 100) : 0, openable: true });
        if (template.category === 'Base' || type === 'console' || (type === 'tall' && row === 0)) {
          add(id + '-handle', name + ' G-profile handle', [center, doorHeight / 2, t / 2 - pivotDepth],
            { parent: id, style: 'g-profile', length: doorWidth - 4 });
        } else {
          const handleX = center - hinge * Math.max(0, doorWidth / 2 - 76);
          const handleY = (type === 'wall' ? -1 : 1) * Math.max(0, doorHeight / 2 - 80);
          add(id + '-handle', name + ' handle', [handleX, handleY, t / 2 + 5],
            { parent: id, style: 'handle', length: Math.min(120, doorWidth * 0.66) });
        }
      }
    }
  }

  if (countertop) {
    const { material, left, right } = countertop;
    const topW = w + left + right, topD = d + (island ? 100 : 20);
    const topX = (right - left) / 2;
    const topZ = island ? 25 : type === 'sink' ? 0 : 6;
    board('countertop', 'Countertop', [topX, h - topThickness / 2, topZ], [topW, topThickness, topD],
      ['Countertop', topW, topD, topThickness, countertopMaterials[material].name],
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
