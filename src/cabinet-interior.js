import { partSizeLimit } from './model-dimensions.js';
import { countertopSettings, sinkEnabled } from './surface-options.js';

const axes = [ ['left', 'right'], ['bottom', 'top'], ['back', 'front'] ];
const splitAxes = { vertical: axes[0], horizontal: axes[1] };
const positionFields = ['x', 'y', 'z'];
const dimensionFields = ['width', 'height', 'depth'];
const minimumOpening = 30;
const maxDepth = 16;
const maxEdits = 64;
const maxGap = 5000;
const nodeId = new RegExp(`^c[0-9][0-9][ab]{0,${maxDepth}}$`);
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const isGap = value => Number.isFinite(value) && value >= 0 && value <= maxGap;
const isOrientation = value => Object.hasOwn(splitAxes, value);
const isFront = value => value === 'door' || value === 'drawer';
const span = (bounds, [low, high]) => bounds[high] - bounds[low];
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const childId = (id, index) => id + (index === 0 ? 'a' : 'b');

export function supportsCabinetInterior(template) {
  return Boolean(template && !template.appliance && !template.furniture && !template.panelCutAxes);
}

export function cabinetConstruction(item, template) {
  const { width, height, depth, thickness, type } = item;
  const toe = template.countertop || template.skirtingFinish || type === 'console' ? 90 : 0;
  const countertop = template.countertop || item.countertop ? countertopSettings(item) : null;
  const topThickness = countertop?.thickness ?? 0;
  const bodyHeight = height - toe - topThickness;
  const innerWidth = width - 2 * thickness;
  const bodyDepth = depth - thickness;
  const bodyZ = 6 - thickness / 2;
  const frontEdge = bodyZ + bodyDepth / 2;
  const sink = countertop && sinkEnabled(item);
  const sinkW = Math.min(width * 0.65, 550, innerWidth - 6);
  const bayHinges = template.doorBays?.flatMap(count => count === 2 ? [-1, 1] : [-1]);
  const dividers = [];
  let doors = 0;
  for (const bay of template.doorBays?.slice(0, -1) ?? []) {
    doors += bay;
    dividers.push(width * (doors / bayHinges.length - 0.5));
  }
  const shelfCount = template.frameDoors || template.pullout || template.drawerRatios || dividers.length ? 0
    : ({ drawer: 0, sink: 0, tall: 4, wall: 2, shelf: 2 }[type] ?? 1);
  const shelves = Array.from({ length: shelfCount }, (_, index) => ({
    id: `shelf-${index + 1}`, name: `Shelf ${index + 1}`,
    position: [0, toe + thickness + (index + 1) * (bodyHeight - 2 * thickness) / (shelfCount + 1), bodyZ - 7.5],
    size: [innerWidth, thickness, bodyDepth - 15],
  }));
  const dividerPanels = dividers.map((x, index) => {
    const headroom = sink && Math.abs(x) - thickness / 2 < sinkW / 2 ? Math.max(thickness, 120 - topThickness) : thickness;
    const height = bodyHeight - thickness - headroom;
    return { id: `divider-${index + 1}`, name: `Divider ${index + 1}`,
      position: [x, toe + thickness + height / 2, bodyZ], size: [thickness, height, bodyDepth] };
  });
  const stile = Math.min(52, Math.floor(width / 5));
  const rail = Math.min(55, Math.floor(bodyHeight / 5));
  return { toe, countertop, topThickness, bodyHeight, innerWidth, bodyDepth, bodyZ, frontEdge, sink, sinkW, bayHinges, dividers, dividerPanels, shelves, stile, rail };
}

function stockOpenings(item, template, construction) {
  const { width, depth, thickness } = item;
  const { toe, bodyHeight, frontEdge, dividerPanels, shelves, stile, rail } = construction;
  const caseInset = template.frameDoors ? stile : thickness;
  const verticalInset = template.frameDoors ? rail : thickness;
  const bounds = { left: -width / 2 + caseInset, right: width / 2 - caseInset,
    bottom: toe + verticalInset, top: toe + bodyHeight - verticalInset, back: -depth / 2 + 6, front: frontEdge };
  function partitions(boards, orientation) {
    const [low, high] = splitAxes[orientation];
    return boards.flatMap(({ id, name, position, size }, index) => {
      const edit = item.partEdits?.[id];
      if (edit?.deleted || edit?.rotation || edit?.rotationX || edit?.rotationZ) return [];
      const panel = { id, name, partId: id, orientation, index: index + 1, stock: true };
      axes.forEach(([start, end], dimension) => {
        const middle = position[dimension] + (edit?.[positionFields[dimension]] ?? 0);
        const half = clamp(edit?.[dimensionFields[dimension]] ?? size[dimension], 1, partSizeLimit) / 2;
        panel[start] = middle - half;
        panel[end] = middle + half;
      });
      return panel[low] > bounds[low] && panel[high] < bounds[high] ? [panel] : [];
    }).sort((first, second) => first[low] - second[low]);
  }
  const vertical = partitions(dividerPanels, 'vertical');
  const horizontal = partitions(shelves, 'horizontal');
  function segments(panels, [low, high]) {
    const openings = [];
    let start = bounds[low], index = 0;
    for (const panel of panels) {
      if (panel[low] > start) openings.push({ index, [low]: start, [high]: panel[low] });
      if (panel[high] > start) {
        start = panel[high];
        index = panel.index;
      }
    }
    if (bounds[high] > start) openings.push({ index, [low]: start, [high]: bounds[high] });
    return openings;
  }
  const roots = segments(vertical, axes[0]).flatMap(({ index: column, ...width }) =>
    segments(horizontal, axes[1]).map(({ index: row, ...height }) => ({ ...bounds, ...width, ...height, id: `c${column}${row}` })));
  return { bounds, roots, stock: [vertical, horizontal] };
}

function frontOptions(bounds) {
  const [width, height, depth] = axes.map(axis => span(bounds, axis));
  return { door: width >= 30 && height >= 30, drawer: width >= 80 && height >= 65 && depth >= 90 };
}

export function cabinetInteriorLayout(item, template, construction) {
  if (!supportsCabinetInterior(template)) return { bounds: null, compartments: [], panels: [] };
  const { bounds, roots, stock } = stockOpenings(item, template, construction ?? cabinetConstruction(item, template));
  const edits = item.cabinetInterior ?? {};
  const editCount = Object.keys(edits).length;
  const compartments = [];
  const thickness = item.thickness;

  function requiredSpan(id, axis) {
    const node = edits[id];
    if (node?.front === 'drawer') return axis === axes[0] ? 80 : 65;
    if (!isOrientation(node?.orientation) || id.length >= maxDepth + 3) return minimumOpening;
    const split = splitAxes[node.orientation];
    const first = requiredSpan(childId(id, 0), axis), second = requiredSpan(childId(id, 1), axis);
    return split === axis ? first + thickness + second : Math.max(first, second);
  }

  const panels = stock.flatMap(peers => peers.map((panel, index) => {
    const split = splitAxes[panel.orientation];
    const gaps = axes.flatMap(axis => {
      const [low, high] = axis;
      const size = span(panel, axis);
      if (axis !== split) {
        const before = panel[low] - bounds[low], after = bounds[high] - panel[high];
        return [[low, before], [high, after]].map(([side, value]) => ({ side, value,
          min: Math.min(value, Math.max(0, size + value - partSizeLimit)), max: size + value - 1 }));
      }
      const before = panel[low] - (peers[index - 1]?.[high] ?? bounds[low]);
      const after = (peers[index + 1]?.[low] ?? bounds[high]) - panel[high];
      const reserve = (edge, coordinate) => roots.reduce((minimum, region) => Math.abs(region[edge] - coordinate) < 0.0001
        ? Math.max(minimum, requiredSpan(region.id, axis)) : minimum, minimumOpening);
      const minBefore = Math.min(before, reserve(high, panel[low]));
      const minAfter = Math.min(after, reserve(low, panel[high]));
      return [{ side: low, value: before, min: minBefore, max: before + after - minAfter },
        { side: high, value: after, min: minAfter, max: before + after - minBefore }];
    });
    return { ...panel, gaps };
  }));

  function visit(region) {
    const { id } = region;
    const node = edits[id];
    const orientation = node?.orientation;
    const axis = isOrientation(orientation) && splitAxes[orientation];
    if (axis && id.length < maxDepth + 3) {
      const [low, high] = axis;
      const available = span(region, axis) - thickness;
      const minimumLow = requiredSpan(childId(id, 0), axis);
      const minimumHigh = requiredSpan(childId(id, 1), axis);
      if (available >= minimumLow + minimumHigh) {
        const offset = clamp(node.offset, minimumLow, available - minimumHigh);
        const start = region[low] + offset, end = start + thickness;
        const panel = { ...region, partId: `interior-${id}-panel`, orientation, [low]: start, [high]: end, gaps: [] };
        panel.gaps.push({ side: low, value: offset, min: minimumLow, max: available - minimumHigh },
          { side: high, value: available - offset, min: minimumHigh, max: available - minimumLow });
        for (const perpendicular of axes.filter(candidate => candidate !== axis)) {
          const [startSide, endSide] = perpendicular;
          const clearance = Math.max(0, span(region, perpendicular) - 1);
          const before = clamp(node.insets?.[startSide] ?? 0, 0, clearance);
          const after = clamp(node.insets?.[endSide] ?? 0, 0, clearance - before);
          panel[startSide] += before;
          panel[endSide] -= after;
          panel.gaps.push({ side: startSide, value: before, min: 0, max: clearance - after },
            { side: endSide, value: after, min: 0, max: clearance - before });
        }
        panels.push(panel);
        visit({ ...region, id: childId(id, 0), [high]: start });
        visit({ ...region, id: childId(id, 1), [low]: end });
        return;
      }
    }

    const frontFits = frontOptions(region);
    const frontType = isFront(node?.front) ? node.front : null;
    const canEditFront = !node?.orientation && (node || editCount < maxEdits);
    const canAddFront = { door: Boolean(canEditFront && frontFits.door), drawer: Boolean(canEditFront && frontFits.drawer) };
    const canSplit = Object.fromEntries(Object.entries(splitAxes).map(([mode, direction]) => [mode,
      !node && id.length < maxDepth + 3 && editCount < maxEdits && span(region, direction) >= 2 * minimumOpening + thickness]));
    compartments.push({ ...region, frontType, canSplit, canAddFront });
  }

  if (axes.every(axis => span(bounds, axis) > 0)) roots.forEach(visit);
  return { bounds, compartments, panels };
}

export function splitCabinetCompartment(item, template, id, orientation) {
  const compartment = cabinetInteriorLayout(item, template).compartments.find(entry => entry.id === id);
  if (!isOrientation(orientation) || !compartment?.canSplit[orientation]) return null;
  const offset = (span(compartment, splitAxes[orientation]) - item.thickness) / 2;
  return { cabinetInterior: { ...item.cabinetInterior, [id]: { orientation, offset } } };
}

export function setCabinetCompartmentFront(item, template, id, front) {
  const compartment = cabinetInteriorLayout(item, template).compartments.find(entry => entry.id === id);
  if (!compartment) return null;
  const cabinetInterior = { ...item.cabinetInterior };
  const previous = cabinetInterior[id];
  if (previous?.orientation || previous?.front === front) return null;
  if (front === null && previous) delete cabinetInterior[id];
  else if (isFront(front) && compartment.canAddFront[front] && (previous || Object.keys(cabinetInterior).length < maxEdits)) {
    cabinetInterior[id] = { front };
  } else return null;
  return { cabinetInterior, ...clearInteriorPartEdits(item, id) };
}

export function adjustCabinetPanelGap(item, template, id, side, value) {
  const panel = cabinetInteriorLayout(item, template).panels.find(entry => entry.id === id);
  const gap = panel?.gaps.find(entry => entry.side === side);
  if (!gap || !Number.isFinite(value)) return null;
  const adjusted = clamp(value, gap.min, gap.max);
  if (Math.abs(adjusted - gap.value) < 0.0001) return null;
  if (panel.stock) {
    const index = axes.findIndex(axis => axis.includes(side));
    const axis = axes[index];
    const translates = axis === splitAxes[panel.orientation];
    const field = positionFields[index];
    const edgeDelta = (adjusted - gap.value) * (side === axis[0] ? 1 : -1);
    const edit = { ...item.partEdits?.[panel.partId] };
    edit[field] = (edit[field] ?? 0) + edgeDelta * (translates ? 1 : 0.5);
    if (!translates) edit[dimensionFields[index]] = span(panel, axis) + gap.value - adjusted;
    return { partEdits: { ...item.partEdits, [panel.partId]: edit } };
  }
  const node = item.cabinetInterior[id];
  const [low, high] = splitAxes[node.orientation];
  const change = side === low || side === high
    ? { offset: panel.gaps.find(entry => entry.side === low).value + (adjusted - gap.value) * (side === low ? 1 : -1) }
    : { insets: { ...node.insets, [side]: adjusted } };
  return { cabinetInterior: { ...item.cabinetInterior, [id]: { ...node, ...change } } };
}

function clearInteriorPartEdits(item, compartment, subtree = false) {
  const previous = Object.entries(item.partEdits ?? {});
  const kept = previous.filter(([id]) => {
    const owner = /^interior-(c[0-9]{2}[ab]*)-/.exec(id)?.[1];
    return subtree ? !owner?.startsWith(compartment) : owner !== compartment;
  });
  return kept.length === previous.length ? {} : { partEdits: Object.fromEntries(kept) };
}

export function removeCabinetInteriorSubtree(item, compartment) {
  const cabinetInterior = Object.fromEntries(Object.entries(item.cabinetInterior ?? {}).filter(([id]) => !id.startsWith(compartment)));
  return { cabinetInterior, ...clearInteriorPartEdits(item, compartment, true) };
}

export function readCabinetInterior(value) {
  const invalid = () => new Error('The project contains an invalid cabinet interior layout.');
  if (!isRecord(value) || Object.keys(value).length > maxEdits) throw invalid();
  return Object.fromEntries(Object.entries(value).map(([id, node]) => {
    if (!nodeId.test(id) || !isRecord(node) || (id.length > 3 && !isOrientation(value[id.slice(0, -1)]?.orientation))) throw invalid();
    if (isFront(node.front) && node.orientation === undefined) return [id, { front: node.front }];
    if (!isOrientation(node.orientation) || !isGap(node.offset) || node.front !== undefined || id.length >= maxDepth + 3) throw invalid();
    const result = { orientation: node.orientation, offset: node.offset };
    if (node.insets !== undefined) {
      const allowed = axes.filter(axis => axis !== splitAxes[node.orientation]).flat();
      if (!isRecord(node.insets) || Object.entries(node.insets).some(([side, gap]) => !allowed.includes(side) || !isGap(gap))) throw invalid();
      result.insets = { ...node.insets };
    }
    return [id, result];
  }));
}
