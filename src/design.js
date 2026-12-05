import { cabinetParts, hasCabinetParts } from './cabinet-parts.js';
import { builtGraniteType, cabinetBelowSlab, fittedGranite, graniteOutline } from './granite-build.js';
import { laminateCollections } from './laminates.js';
import { graniteMaterials } from './surface-options.js';

// Existing projects and cabinet templates still refer to these finish IDs.
const templateFinishes = [
  { id: 'olive', name: 'Olive Green', color: '#656d55', kind: 'paint' },
  { id: 'oak', name: 'Natural Oak', color: '#ad7d56', kind: 'wood' },
  { id: 'ivory', name: 'Warm Ivory', color: '#e6ddca', kind: 'paint' },
  { id: 'walnut', name: 'Smoked Walnut', color: '#74523b', kind: 'wood' },
  { id: 'charcoal', name: 'Charcoal', color: '#3f4341', kind: 'paint' },
];

const fullBase = {
  category: 'Base', baseSection: 'FULL', minHeight: 280, finish: 'walnut', caseFinish: 'ivory',
  skirtingFinish: 'walnut', countertopOptional: true,
};

export const catalog = [
  { ...fullBase, id: 'full-double-door', name: 'Double Door Cabinet', size: [800, 870, 560], doorBays: [2] },
  { ...fullBase, id: 'full-single-door', name: 'Single Door Cabinet (L/R)', size: [450, 870, 560], doorBays: [1], reversibleHinge: true },
  { ...fullBase, id: 'full-four-door', name: 'Four Door Cabinet', size: [1600, 870, 560], doorBays: [2, 2] },
  { ...fullBase, id: 'full-three-door', name: 'Three Door Cabinet', size: [1200, 870, 560], doorBays: [1, 2] },
  { ...fullBase, id: 'full-three-drawer', name: '3 Drawer Base Cabinet (X:Y:Z)', size: [600, 870, 560], minHeight: 630, drawerRatios: [1, 1, 2] },
  { ...fullBase, id: 'full-two-drawer', name: '2 Drawer Base Cabinet (X:Y)', size: [600, 870, 560], minHeight: 510, drawerRatios: [1, 1] },
  { id: 'base', name: 'Base Cabinet', category: 'Base', size: [600, 900, 600], finish: 'olive', countertop: true },
  { id: 'drawer', name: 'Drawer Cabinet', category: 'Base', size: [600, 900, 600], finish: 'ivory', countertop: true },
  { id: 'wall', name: 'Wall Cabinet', category: 'Wall', size: [600, 700, 340], finish: 'oak', elevation: 1500 },
  { id: 'tall', name: 'Tall Pantry', category: 'Tall', size: [600, 2250, 620], finish: 'olive' },
  { id: 'sink', name: 'Sink Cabinet', category: 'Base', size: [800, 900, 600], finish: 'olive', countertop: true },
  { id: 'island', name: 'Kitchen Island', category: 'Base', size: [1800, 920, 900], finish: 'walnut', countertop: true },
  { id: 'semi-single-frame', name: 'Single Door Frame (L/R)', category: 'Base', baseSection: 'SEMI', size: [450, 850, 50], minDepth: 40,
    finish: 'walnut', caseFinish: 'ivory', frameDoors: 1, reversibleHinge: true },
  { id: 'semi-double-frame', name: 'Double Door Cabinet', category: 'Base', baseSection: 'SEMI', size: [800, 850, 50], minDepth: 40,
    finish: 'walnut', caseFinish: 'ivory', frameDoors: 2 },
  { id: 'semi-pullout', name: 'Narrow Pullout Cabinet', category: 'Base', baseSection: 'SEMI', size: [200, 850, 550],
    finish: 'walnut', caseFinish: 'ivory', pullout: true, countertopOptional: true },
  { id: 'semi-three-drawer', name: '3 Drawer Base Cabinet (X:Y:Z)', category: 'Base', baseSection: 'SEMI', size: [600, 850, 560], minHeight: 540,
    finish: 'walnut', caseFinish: 'ivory', drawerRatios: [1, 1, 2], countertopOptional: true },
  { id: 'semi-two-drawer', name: '2 Drawer Base Cabinet (X:Y)', category: 'Base', baseSection: 'SEMI', size: [600, 850, 560], minHeight: 420,
    finish: 'walnut', caseFinish: 'ivory', drawerRatios: [1, 1], countertopOptional: true },
  { id: 'oven', name: 'Range Cooker', category: 'Appliances', size: [760, 900, 640], finish: 'charcoal', appliance: true },
  { id: 'fridge', name: 'Refrigerator', category: 'Appliances', size: [800, 1950, 700], finish: 'charcoal', appliance: true },
  { id: 'stool', name: 'Counter Stool', category: 'Furniture', size: [420, 660, 420], finish: 'oak', furniture: true },
  { id: 'shelf', name: 'Open Shelving', category: 'Wall', size: [900, 550, 265], finish: 'oak', elevation: 1490 },
  { id: 'console', name: 'Sideboard', category: 'Furniture', size: [1200, 760, 440], finish: 'oak' },
  { id: 'horizontal-plywood-filler', name: 'Horizontal Plywood Filler', category: 'Filler', size: [600, 18, 100],
    finish: 'oak', panelCutAxes: ['width', 'depth', 'height'] },
  { id: 'vertical-plywood-filler', name: 'Vertical Plywood Filler', category: 'Filler', size: [100, 870, 18],
    finish: 'oak', panelCutAxes: ['height', 'width', 'depth'] },
  { id: 'vertical-granite-slab', name: 'Vertical Granite Slab', category: 'Granite', size: [600, 900, 30],
    finish: 'charcoal', panelCutAxes: ['height', 'width', 'depth'], granite: 'black-granite' },
];

const builtGraniteModel = { id: builtGraniteType, name: 'Granite countertop', category: 'Granite', size: [1200, 30, 650],
  finish: 'charcoal', panelCutAxes: ['width', 'depth', 'height'], granite: 'black-granite', built: true };

export const catalogById = Object.fromEntries([...catalog, builtGraniteModel].map(item => [item.id, item]));
export const finishById = Object.fromEntries([
  ...templateFinishes, ...laminateCollections.flatMap(collection => collection.finishes),
].map(item => [item.id, item]));
export const defaultRoom = { width: 5200, depth: 4100, height: 2670, flooring: 'oak' };

export function makeItem(type, overrides = {}) {
  const model = catalogById[type];
  const [width, height, depth] = model.size;
  return {
    id: crypto.randomUUID(), type, name: model.baseSection === 'FULL' ? `Full ${model.name}` : model.name, width, height, depth,
    x: 0, z: 0, elevation: model.elevation ?? 0, rotation: 0,
    finish: model.finish, thickness: 18, ...(model.granite && { granite: model.granite }), ...overrides,
  };
}

export function applyCabinetParameters(item, parameters) {
  const template = catalogById[item.type];
  const filler = template?.category === 'Filler';
  if (!parameters || (!filler && !hasCabinetParts(template))) return item;
  const { plyThickness, ...finishesAndFittings } = parameters;
  const options = { ...item.cabinetOptions };
  for (const [field, value] of Object.entries(finishesAndFittings)) {
    if (!filler || field === 'externalFinish' || field === 'exteriorEdgebanding') options[field] = value;
  }
  if (plyThickness !== undefined) options.ply = 'bwp';
  const thicknessAxis = filler ? template.panelCutAxes[2] : 'thickness';
  const thickness = plyThickness ?? item[thicknessAxis];
  if (thickness === item[thicknessAxis] && Object.entries(options).every(([key, value]) => item.cabinetOptions?.[key] === value)) return item;
  return { ...item, [thicknessAxis]: thickness, cabinetOptions: options };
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

export function emptyProject(name, clientName = '') {
  return { id: crypto.randomUUID(), name, room: { ...defaultRoom }, items: [], staged: false, ...(clientName && { clientName }) };
}

export function copyProject(project, projects) {
  const names = new Set(projects.map(entry => entry.name.toLocaleLowerCase()));
  let number = 1, name;
  do {
    const suffix = number === 1 ? ' (copy)' : ` (copy ${number})`;
    name = project.name.slice(0, 70 - suffix.length).replace(/[\uD800-\uDBFF]$/, '').trimEnd() + suffix;
    number++;
  } while (names.has(name.toLocaleLowerCase()));
  return { ...structuredClone(project), id: crypto.randomUUID(), name };
}

function cutSpecifications(item, exteriorFace, externalFinish = item.cabinetOptions?.externalFinish) {
  const { internalFinish, interiorEdgebanding, exteriorEdgebanding, ply } = item.cabinetOptions ?? {};
  const edgebanding = exteriorFace ? exteriorEdgebanding : interiorEdgebanding;
  return {
    ...(ply === 'bwp' && { core: 'BWP plywood' }),
    ...(exteriorFace && externalFinish && { externalFinish: finishById[externalFinish].name }),
    ...(exteriorFace !== 'all' && internalFinish && { internalFinish: finishById[internalFinish].name }),
    ...(edgebanding !== undefined && { edgebanding }),
  };
}

export function cutParts(items) {
  const { covers, holes } = fittedGranite(items, catalogById);
  return items.flatMap(item => {
    const template = catalogById[item.type];
    if (template?.built) {
      const shape = graniteOutline(item, holes.get(item.id));
      return shape.map((rings, index) => {
        const xs = rings[0].map(([x]) => x), zs = rings[0].map(([, z]) => z);
        return { id: item.id, cabinet: item.name, part: `Shaped granite slab${shape.length > 1 ? ` ${index + 1}` : ''}`,
          quantity: 1, length: Math.ceil(Math.max(...xs) - Math.min(...xs) - 0.00001), width: Math.ceil(Math.max(...zs) - Math.min(...zs) - 0.00001),
          thickness: item.height, material: graniteMaterials[item.granite].name,
          outline: rings.map(ring => ring.map(([x, z]) => `${Math.round(x)},${Math.round(z)}`).join(' / ')).join(' | ') };
      });
    }
    if (template?.panelCutAxes) {
      const [length, width, thickness] = template.panelCutAxes.map(axis => item[axis]);
      const material = template.granite ? graniteMaterials[item.granite ?? template.granite].name : 'Plywood';
      const specifications = template.granite ? {} : cutSpecifications(item, 'all');
      return [{ id: item.id, cabinet: item.name, part: template.name, quantity: 1, length, width, thickness, material, ...specifications }];
    }
    const rows = new Map();
    const slab = covers.get(item.id);
    for (const component of cabinetParts(cabinetBelowSlab(item, slab), template)) {
      if (!component.cut || (slab && component.style === 'countertop')) continue;
      const finish = component.style === 'slab' ? item.finish : component.material === 'skirting' ? template.skirtingFinish : template.caseFinish ?? item.finish;
      const override = component.style === 'slab' ? item.partEdits?.[component.id]?.externalFinish : undefined;
      const specifications = component.style === 'countertop' ? {} : cutSpecifications(item, component.exteriorFace, override);
      const [part, length, width, thickness, material = specifications.externalFinish ?? specifications.internalFinish ?? finishById[finish].name] = component.cut;
      const key = JSON.stringify([part, length, width, thickness, material, specifications]);
      const previous = rows.get(key);
      if (previous) previous.quantity += 1;
      else rows.set(key, { id: item.id, cabinet: item.name, part, quantity: 1, length, width, thickness, material, ...specifications });
    }
    return [...rows.values()];
  });
}

export function cutSpecificationColumns(parts) {
  const columns = [
    ['core', 'Core material'], ['externalFinish', 'External finish'], ['internalFinish', 'Internal finish'], ['edgebanding', 'Edgebanding (mm)'],
    ['outline', 'Outline X,Z (mm)'],
  ];
  return columns.filter(([key]) => parts.some(part => part[key] !== undefined));
}

export function cutCsv(parts) {
  const escape = value => {
    const text = String(value);
    const safe = typeof value === 'string' && /^(?:\s*[=+\-@]|[\t\r\n])/.test(text) ? "'" + text : text;
    return '"' + safe.replaceAll('"', '""') + '"';
  };
  const columns = cutSpecificationColumns(parts);
  const rows = parts.map(p => [p.cabinet, p.part, p.quantity, p.length, p.width, p.thickness, p.material, ...columns.map(([key]) => p[key] ?? '')]);
  return [['Cabinet', 'Part', 'Quantity', 'Length (mm)', 'Width (mm)', 'Thickness (mm)', 'Material', ...columns.map(([, label]) => label)], ...rows]
    .map(row => row.map(escape).join(',')).join('\r\n');
}
