import { countertopMaterials, countertopSettings, sinkEnabled } from './surface-options.js';

export const partOffsetLimit = 12000;

export function hasCabinetParts(template) {
  return Boolean(template && !template.appliance && !template.furniture);
}

export function partOffset(item, id) {
  const { x = 0, y = 0, z = 0 } = item.partEdits?.[id] ?? {};
  return { x, y, z };
}

// Positions and dimensions are in millimeters, relative to the parent part or cabinet.
export function cabinetParts(item, template) {
  if (!hasCabinetParts(template)) return [];
  const { width: w, height: h, depth: d, thickness: t, type, open } = item;
  const island = type === 'island';
  const toe = template.countertop || type === 'console' ? 90 : 0;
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
  const parts = new Map();

  function add(id, name, position, options = {}) {
    if (item.partEdits?.[id]?.deleted || (options.parent && !parts.has(options.parent))) return;
    parts.set(id, { id, name, position, ...options });
  }

  function board(id, name, position, size, cut, options) {
    if (size.every(dimension => dimension > 0)) add(id, name, position, { size, cut, ...options });
  }

  const bodyY = toe + bodyHeight / 2;
  for (const [side, sign] of [['Left', -1], ['Right', 1]]) {
    board('side-' + side.toLowerCase(), side + ' side panel', [sign * (w - t) / 2, bodyY, bodyZ],
      [t, bodyHeight, bodyDepth], ['Side panel', bodyHeight, bodyDepth, t]);
  }
  board('top', 'Top panel', [0, toe + bodyHeight - t / 2, bodyZ],
    [innerWidth, t, bodyDepth], ['Top and bottom', innerWidth, bodyDepth, t],
    sink ? { cutout: [sinkW, sinkD, 0, -bodyZ] } : undefined);
  board('bottom', 'Bottom panel', [0, toe + t / 2, bodyZ],
    [innerWidth, t, bodyDepth], ['Top and bottom', innerWidth, bodyDepth, t]);
  board('back', 'Back panel', [0, bodyY, -d / 2 + 3],
    [w, bodyHeight, 6], ['Back panel', bodyHeight, w, 6, 'Plywood'], { material: 'plywood' });
  if (toe) {
    board('toe-kick', 'Toe kick', [0, toe / 2, frontEdge - 50],
      [w, toe, t], ['Toe kick', w, toe, t], { material: 'dark' });
  }

  const shelves = { drawer: 0, sink: 0, tall: 4, wall: 2, shelf: 2 }[type] ?? 1;
  for (let i = 1; i <= shelves; i++) {
    const y = toe + t + i * (bodyHeight - 2 * t) / (shelves + 1);
    board('shelf-' + i, 'Shelf ' + i, [0, y, bodyZ - 7.5],
      [innerWidth, t, bodyDepth - 15], ['Shelf', innerWidth, bodyDepth - 15, t]);
  }

  if (type === 'drawer') {
    const faceHeight = Math.floor((bodyHeight - 8) / 3);
    const boxDepth = bodyDepth - 45, boxWidth = innerWidth - 52;
    const boxHeight = Math.min(110, faceHeight - 18);
    const boxZ = frontEdge - boxDepth / 2 - 8;
    const bottomY = -faceHeight / 2 + 12;
    for (let row = 0; row < 3; row++) {
      const id = 'drawer-' + (row + 1), name = 'Drawer ' + (row + 1);
      const y = toe + (row + 0.5) * bodyHeight / 3;
      add(id, name, [0, y, open ? boxDepth * (0.86 - row * 0.12) : 0], { openable: true });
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
  } else if (type !== 'shelf') {
    const columns = w > 620 ? 2 : 1;
    const rows = type === 'tall' ? 2 : 1;
    const doorWidth = Math.floor(w / columns) - 4, doorHeight = Math.floor(bodyHeight / rows) - 4;
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < columns; col++) {
        const id = `door-${row + 1}-${col + 1}`;
        const section = rows === 1 ? '' : row === 0 ? 'Lower ' : 'Upper ';
        const side = columns === 1 ? '' : col === 0 ? 'left ' : 'right ';
        const label = section + side + 'door';
        const name = label[0].toUpperCase() + label.slice(1);
        const hinge = col === 0 ? -1 : 1;
        const center = -hinge * doorWidth / 2;
        const x = (col + 0.5) * w / columns - w / 2 - center;
        const y = toe + (row + 0.5) * bodyHeight / rows;
        board(id, name, [x, y, faceZ], [doorWidth, doorHeight, t],
          ['Door', doorWidth, doorHeight, t],
          { style: 'slab', center, yaw: open ? hinge * 100 : 0, openable: true });
        if (template.countertop || type === 'console' || (type === 'tall' && row === 0)) {
          add(id + '-handle', name + ' G-profile handle', [center, doorHeight / 2, t / 2],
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
