import { useEffect, useMemo, useRef } from 'react';
import { BoxSelect, DoorOpen, Maximize } from 'lucide-react';
import { cabinetParts } from './cabinet-parts.js';
import { catalogById, defaultRoom } from './design.js';
import { IconButton } from './EditorFields.jsx';
import { Viewport } from './Viewport.jsx';

const gapSides = [['left', 'right'], ['bottom', 'top'], ['back', 'front']];

function perspectiveGaps(panel) {
  if (!panel) return [];
  return panel.gaps.map(gap => {
    const axis = gapSides.findIndex(sides => sides.includes(gap.side));
    const lower = gap.side === gapSides[axis][0];
    const from = gapSides.map(([low, high]) => (panel[low] + panel[high]) / 2);
    if (axis < 2) from[2] = panel.front;
    if (axis > 0) from[0] = lower ? panel.left : panel.right;
    if (axis === 2) from[1] = panel.top;
    from[axis] = panel[gap.side];
    const to = [...from];
    to[axis] += (lower ? -1 : 1) * gap.value;
    return { ...gap, name: panel.stock ? 'opening' : 'compartment', amount: gap.value, axis: 'xyz'[axis], points: [from, to], showSide: true };
  });
}

export function CabinetInteriorPerspective({ item, panel, selectedFront, visibility, setVisibility, snap, onSelect, onGap }) {
  const viewport = useRef(null);
  const { highlight, fronts } = visibility;
  const parts = useMemo(() => cabinetParts(item, catalogById[item.type]), [item]);
  const { id, width, height, depth } = item;
  const room = useMemo(() => ({ ...defaultRoom, width: Math.max(1200, width + 240), height: Math.max(1200, height + 240),
    depth: Math.max(1200, depth + 240), structure: { floor: false, ceiling: false, perimeter: { back: false, left: false, right: false, front: false } },
  }), [width, height, depth]);
  const scene = useMemo(() => {
    const preview = { ...item, x: 0, z: 0, elevation: 0, rotation: 0, rotationX: 0, rotationZ: 0, decorated: false };
    if (!fronts) {
      preview.partEdits = { ...item.partEdits };
      for (const part of parts) {
        if (part.openable) preview.partEdits[part.id] = { deleted: true };
      }
    }
    return { id, room, staged: false, items: [preview] };
  }, [id, item, room, parts, fronts]);
  const gaps = useMemo(() => perspectiveGaps(panel), [panel]);
  const vertical = panel?.orientation === 'horizontal';
  const moveSide = vertical ? 'bottom' : 'left';
  const moveGap = panel?.gaps.find(gap => gap.side === moveSide);

  useEffect(() => { viewport.current?.frameSelection(); }, [id]);

  return <div className="interior-perspective" onKeyDown={event => {
    if (event.key === 'Escape') viewport.current?.cancelInteraction();
  }}>
    <Viewport ref={viewport} project={scene} selected={id} partMode selectedPart={panel?.partId ?? (fronts ? selectedFront : null)}
      view="3D" wireframe tool="interior" snap={snap} ariaLabel={`${item.name} interior 3D perspective viewport`}
      selectionHighlight={highlight}
      interiorDrag={moveGap && { axis: vertical ? 'y' : 'x', gap: moveGap }}
      onSelect={(itemId, partId, point) => {
        if (itemId !== id) return;
        const part = parts.find(entry => entry.id === partId);
        const face = part?.frontId ? parts.find(entry => entry.id === part.frontId) : part;
        const front = parts.find(entry => entry.openable && (entry.id === face?.id || entry.id === face?.parent));
        onSelect(partId, point && { x: point.x * 1000, y: point.y * 1000 }, front?.id);
      }}
      onPartTransform={(_id, _part, changes) => onGap(moveSide, changes[moveSide])}
      gaps={gaps} onGapChange={onGap} />
    <div className="view-modes interior-visibility" role="group" aria-label="Perspective visibility">
      <button type="button" className={highlight ? 'active' : ''} aria-pressed={highlight}
        onClick={() => setVisibility(value => ({ ...value, highlight: !value.highlight }))}>
        <BoxSelect size={15} /> Orange highlight
      </button>
      <button type="button" className={fronts ? 'active' : ''} aria-pressed={fronts}
        onClick={() => setVisibility(value => ({ ...value, fronts: !value.fronts }))}>
        <DoorOpen size={15} /> Doors &amp; drawers
      </button>
    </div>
    <IconButton icon={Maximize} className="drawing-fit" label="Fit cabinet to perspective" onClick={() => viewport.current?.frameSelection()} />
  </div>;
}
