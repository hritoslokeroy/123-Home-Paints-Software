export const finishes = [
  { id: 'olive', name: 'Olive Green', color: '#656d55', kind: 'paint' },
  { id: 'oak', name: 'Natural Oak', color: '#ad7d56', kind: 'wood' },
  { id: 'ivory', name: 'Warm Ivory', color: '#e6ddca', kind: 'paint' },
  { id: 'walnut', name: 'Smoked Walnut', color: '#74523b', kind: 'wood' },
  { id: 'charcoal', name: 'Charcoal', color: '#3f4341', kind: 'paint' },
];

export const catalog = [
  { id: 'base', name: 'Base Cabinet', category: 'Base', size: [600, 900, 600], finish: 'olive', countertop: true },
  { id: 'drawer', name: 'Drawer Cabinet', category: 'Base', size: [600, 900, 600], finish: 'ivory', countertop: true },
  { id: 'wall', name: 'Wall Cabinet', category: 'Wall', size: [600, 700, 340], finish: 'oak', elevation: 1500 },
  { id: 'tall', name: 'Tall Pantry', category: 'Tall', size: [600, 2250, 620], finish: 'olive' },
  { id: 'sink', name: 'Sink Cabinet', category: 'Base', size: [800, 900, 600], finish: 'olive', countertop: true },
  { id: 'island', name: 'Kitchen Island', category: 'Base', size: [1800, 920, 900], finish: 'walnut', countertop: true },
  { id: 'oven', name: 'Range Cooker', category: 'Appliances', size: [760, 900, 640], finish: 'charcoal', appliance: true },
  { id: 'fridge', name: 'Refrigerator', category: 'Appliances', size: [800, 1950, 700], finish: 'charcoal', appliance: true },
  { id: 'stool', name: 'Counter Stool', category: 'Furniture', size: [420, 660, 420], finish: 'oak', furniture: true },
  { id: 'shelf', name: 'Open Shelving', category: 'Wall', size: [900, 550, 265], finish: 'oak', elevation: 1490 },
  { id: 'console', name: 'Sideboard', category: 'Furniture', size: [1200, 760, 440], finish: 'oak' },
];

export const catalogById = Object.fromEntries(catalog.map(item => [item.id, item]));
export const finishById = Object.fromEntries(finishes.map(item => [item.id, item]));
export const defaultRoom = { width: 5200, depth: 4100, height: 2670, flooring: 'oak' };

export function makeItem(type, overrides = {}) {
  const model = catalogById[type];
  const [width, height, depth] = model.size;
  return {
    id: crypto.randomUUID(), type, name: model.name, width, height, depth,
    x: 0, z: 0, elevation: model.elevation ?? 0, rotation: 0,
    finish: model.finish, thickness: 18, ...overrides,
  };
}

export function sampleProject() {
  const placement = (type, id, x, z, parameters = {}) => makeItem(type, { id, x, z, ...parameters });
  return {
    id: crypto.randomUUID(), name: 'Oak & Olive Kitchen', room: { ...defaultRoom }, staged: true,
    items: [
      placement('tall', 'pantry', -2220, -1710, { width: 690, height: 2310 }),
      placement('base', 'left-base', -2255, -342, { width: 680, rotation: 90 }),
      placement('drawer', 'left-drawers', -2255, 367, { width: 735, rotation: 90, finish: 'olive' }),
      placement('base', 'corner-base', -2250, -1100, { width: 820, rotation: 90 }),
      placement('base', 'prep', -1510, -1725, { width: 720 }),
      placement('oven', 'range', -766, -1724),
      placement('drawer', 'drawers', -34, -1725, { width: 690, finish: 'olive' }),
      placement('sink', 'sink', 766, -1725, { width: 900 }),
      placement('base', 'right-base', 1835, -1725, { width: 1225 }),
      placement('wall', 'upper', -1520, -1855, { width: 710, height: 710, finish: 'olive', elevation: 1600 }),
      placement('shelf', 'left-shelves', -2418, -288, { width: 1100, rotation: 90, elevation: 1460 }),
      placement('island', 'island', 259, 141, { width: 1970, depth: 950, decorated: true }),
      placement('stool', 'stool-a', -287, 906),
      placement('stool', 'stool-b', 597, 906),
    ],
  };
}

export function emptyProject(name) {
  return { id: crypto.randomUUID(), name, room: { ...defaultRoom }, items: [], staged: false };
}

export function cutParts(items) {
  return items.flatMap(item => {
    const model = catalogById[item.type];
    if (model.appliance || model.furniture) return [];
    const { width: w, height: h, depth: d, thickness: t } = item;
    const elevated = item.type === 'wall' || item.type === 'shelf';
    const base = model.countertop || item.type === 'console';
    const toe = base ? 90 : 0;
    const topSize = model.countertop ? 30 : 0;
    const bodyHeight = h - toe - topSize;
    const innerWidth = w - t * 2;
    const depth = d - t;
    const material = finishById[item.finish].name;
    const output = [];
    const part = (name, count, length, width, thickness = t, finish = material) => {
      if (length > 0 && width > 0) output.push({ id: item.id, cabinet: item.name, part: name, quantity: count, length, width, thickness, material: finish });
    };
    part('Side panel', 2, bodyHeight, depth);
    part('Top and bottom', 2, innerWidth, depth);
    part('Back panel', 1, bodyHeight, w, 6, 'Plywood');
    if (item.type === 'drawer') {
      part('Drawer front', 3, w - 4, Math.floor((bodyHeight - 8) / 3));
      const drawerBoxHeight = Math.min(110, Math.floor((bodyHeight - 8) / 3) - 18);
      part('Drawer box side', 6, depth - 45, drawerBoxHeight, 12, 'Plywood');
      part('Drawer box front / back', 6, innerWidth - 52, drawerBoxHeight, 12, 'Plywood');
      part('Drawer bottom', 3, innerWidth - 52, depth - 45, 6, 'Plywood');
    } else if (item.type !== 'shelf') {
      const doors = w > 620 ? 2 : 1;
      const sections = item.type === 'tall' ? 2 : 1;
      part('Door', doors * sections, Math.floor(w / doors) - 4, Math.floor(bodyHeight / sections) - 4);
    }
    if (item.type !== 'drawer' && item.type !== 'sink') {
      part('Shelf', item.type === 'tall' ? 4 : (elevated ? 2 : 1), innerWidth, depth - 15);
    }
    if (toe) part('Toe kick', 1, w, toe, t);
    if (model.countertop) part('Countertop', 1, w + (item.type === 'island' ? 110 : 4), d + (item.type === 'island' ? 100 : 20), topSize, 'Cream Quartz');
    return output;
  });
}

export function cutCsv(parts) {
  const escape = value => {
    const text = String(value);
    const safe = typeof value === 'string' && /^(?:\s*[=+\-@]|[\t\r\n])/.test(text) ? "'" + text : text;
    return '"' + safe.replaceAll('"', '""') + '"';
  };
  const rows = parts.map(p => [p.cabinet, p.part, p.quantity, p.length, p.width, p.thickness, p.material]);
  return [['Cabinet', 'Part', 'Quantity', 'Length (mm)', 'Width (mm)', 'Thickness (mm)', 'Material'], ...rows]
    .map(row => row.map(escape).join(',')).join('\r\n');
}
