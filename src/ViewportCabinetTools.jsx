import { useMemo, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { Vector3 } from 'three';
import { upperHandleOptions } from './cabinet-options.js';
import { adjacentArrowPoints, adjacentSides, elevationSides, measuredGap, placementRelation } from './cabinet-placement.js';
import { finishById } from './design.js';
import { finishSwatchStyle } from './laminates.js';

function GapValue({ gap, onChange }) {
  const [editing, setEditing] = useState(false);
  const side = gap.side[0].toUpperCase() + gap.side.slice(1);
  const label = `${side} gap to ${gap.name}`;
  const displayed = measuredGap(gap.amount);
  const value = Number.isFinite(displayed) ? displayed : 0;
  if (!editing) return <button className="gap-value" type="button" aria-label={`${label}, ${value} mm`}
    title={`${label}. Click to edit.`} onClick={() => setEditing(true)}>{gap.showSide && <span>{side}</span>}{value} mm</button>;
  return <span className="gap-edit">
    <input type="number" min={gap.min ?? 0} max={gap.max} step="any" inputMode="decimal" defaultValue={value} aria-label={label} autoFocus
      onFocus={event => event.currentTarget.select()}
      onBlur={event => {
        const raw = event.currentTarget.value;
        if (raw.trim() !== '' && Number(raw) !== value) onChange(gap.side, Number(raw));
        setEditing(false);
      }} onKeyDown={event => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          event.currentTarget.value = '';
          event.currentTarget.blur();
        }
        if (event.key === 'Enter') {
          event.preventDefault();
          event.currentTarget.blur();
        }
      }} />
    <span>mm</span>
  </span>;
}

export function CabinetGapFields({ gaps, onChange }) {
  if (!gaps.length) return null;
  return <section className="inspect-section">
    <h3>Cabinet gaps <span>mm</span></h3>
    <div className="cabinet-gap-fields">{gaps.map(gap => <div key={`${gap.side}:${gap.name}`} data-axis={gap.axis}>
      <span title={gap.name}>{gap.side} · {gap.name}</span><GapValue gap={gap} onChange={onChange} />
    </div>)}</div>
  </section>;
}

export function ViewportCabinetTools({ overlay, gaps, target, onGapChange, onPlace }) {
  const arrows = useMemo(() => target && adjacentSides.map(side => ({ side, points: adjacentArrowPoints(target, side) })), [target]);
  return <div className="cabinet-overlay" ref={overlay}>
    <svg className="cabinet-gap-lines" aria-hidden="true">
      {gaps.map(gap => <path key={gap.side} data-axis={gap.axis} data-gap-line={gap.side} />)}
    </svg>
    {gaps.map(gap => <div className="cabinet-gap-label" key={`${gap.side}:${gap.name}`} data-gap-label={gap.side} data-axis={gap.axis}>
      <GapValue gap={gap} onChange={onGapChange} />
    </div>)}
    {arrows?.map(({ side, points }) => {
      const label = `Place ${placementRelation(side, target.name)}`;
      return <button className="cabinet-place-arrow" key={side} type="button" data-placement-side={side}
        data-points={points.flat().join(',')} title={label} aria-label={label}
        onClick={() => onPlace(target.id, side)}><ArrowRight size={19} strokeWidth={2.4} />{elevationSides.includes(side) && <span aria-hidden="true">Y</span>}</button>;
    })}
  </div>;
}

function BrushSwatch({ finish, label }) {
  return <span className="brush-preview-swatch" role="img" aria-label={`${label} ${finish.name}`} style={finishSwatchStyle(finish)} />;
}

function HandlePreview({ handle }) {
  return <svg className="brush-handle-preview" viewBox="0 0 76 29" role="img" aria-label={`${handle.name} preview`}>
    {handle.style === 'g-profile' ? <g stroke="#343028" strokeOpacity="0.45" strokeWidth="0.85" strokeLinejoin="round">
      <path fill={handle.color} d="M5 8h57l9 6v8H14l-9-6z" />
      <path fill="#fff" fillOpacity="0.22" d="M5 8h57l9 6H14z" />
      <path fill="#211f1c" fillOpacity="0.7" d="M15 15h55v3H15z" />
      <path fill={handle.color} d="M14 18h57v4H14l-9-6v-3z" />
    </g> : <g fill={handle.color} stroke="#563824" strokeWidth="0.85">
      <path d="M14 12h6v11h-6zm42 0h6v11h-6z" />
      <rect x="5" y="7" width="66" height="8" rx="3" />
      <path d="M8 9h58" stroke="#ffffff" strokeOpacity="0.35" strokeLinecap="round" />
    </g>}
  </svg>;
}

export function ViewportBrushPreview({ cursor, mode, surface, sample }) {
  const isFinish = mode === 'finish-brush';
  const current = isFinish && (finishById[surface] ?? (surface && { name: surface, color: surface }));
  const finish = isFinish && finishById[sample];
  const handle = mode === 'handle-brush' && upperHandleOptions[sample];
  return <div className="brush-cursor-preview" ref={cursor}>
    {(current || finish || handle) && <div className="brush-preview-box">
      {current && surface !== sample && <BrushSwatch finish={current} label="Hovered finish" />}
      {current && finish && surface !== sample && <ArrowRight size={12} aria-hidden="true" />}
      {finish && <BrushSwatch finish={finish} label="Sampled finish" />}
      {handle && <HandlePreview handle={handle} />}
    </div>}
  </div>;
}

const projection = new Vector3();
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

export function positionCabinetTools(overlay, camera, width, height, gaps, enabled) {
  if (!overlay) return;
  overlay.hidden = !enabled;
  if (!enabled || !width || !height) return;
  const occupied = [];

  function screen(point) {
    projection.set(point[0] / 1000, point[1] / 1000, point[2] / 1000).project(camera);
    if (projection.z < -1 || projection.z > 1 || !Number.isFinite(projection.x)) return null;
    return { x: (projection.x + 1) * width / 2, y: (1 - projection.y) * height / 2 };
  }

  for (const gap of gaps) {
    const label = overlay.querySelector(`[data-gap-label="${gap.side}"]`);
    const line = overlay.querySelector(`[data-gap-line="${gap.side}"]`);
    if (!label || !line) continue;
    const [from, to] = gap.points.map(screen);
    const shown = Boolean(from && to) && !(camera.isOrthographicCamera && gap.axis === 'y');
    label.style.visibility = shown ? 'visible' : 'hidden';
    line.style.visibility = shown ? 'visible' : 'hidden';
    if (!shown) continue;
    const dx = to.x - from.x, dy = to.y - from.y;
    const span = Math.hypot(dx, dy);
    const capX = span > 1 ? -4 * dy / span : 4, capY = span > 1 ? 4 * dx / span : 0;
    line.setAttribute('d', `M ${from.x} ${from.y} L ${to.x} ${to.y} M ${from.x - capX} ${from.y - capY} l ${2 * capX} ${2 * capY} M ${to.x - capX} ${to.y - capY} l ${2 * capX} ${2 * capY}`);
    const labelWidth = gap.showSide ? 96 : 65;
    const x = clamp((from.x + to.x) / 2, 61, width - Math.max(45, labelWidth / 2 + 6));
    const center = clamp((from.y + to.y) / 2 - 9, 58, height - 48);
    let y = center;
    for (const shift of [0, -29, 29, -58, 58, -87, 87]) {
      y = clamp(center + shift, 58, height - 48);
      if (occupied.every(point => Math.abs(x - point.x) >= (labelWidth + point.labelWidth) / 2 || Math.abs(y - point.y) >= 27)) break;
    }
    occupied.push({ x, y, labelWidth });
    label.style.left = `${x}px`;
    label.style.top = `${y}px`;
  }

  const arrowCenters = [];
  for (const arrow of overlay.querySelectorAll('[data-placement-side]')) {
    const side = arrow.dataset.placementSide;
    const vertical = elevationSides.includes(side);
    const points = arrow.dataset.points.split(',').map(Number);
    const edge = screen(points.slice(0, 3)), center = screen(points.slice(3));
    arrow.style.visibility = edge && center ? 'visible' : 'hidden';
    if (!edge || !center) continue;
    const fallback = { left: Math.PI, right: 0, back: -Math.PI / 2, front: Math.PI / 2, above: -Math.PI / 2, below: Math.PI / 2 };
    const dx = edge.x - center.x, dy = edge.y - center.y;
    const angle = !vertical && Math.hypot(dx, dy) > 1 ? Math.atan2(dy, dx) : fallback[side];
    let x = clamp(edge.x + (vertical ? 0 : 18 * Math.cos(angle)), 61, width - 22);
    let y = clamp(edge.y + (vertical ? 24 : 18) * Math.sin(angle), 56, height - 49);
    if (vertical && (camera.isOrthographicCamera || arrowCenters.some(point => Math.abs(point.x - x) < 38 && Math.abs(point.y - y) < 33))) {
      const right = Math.max(center.x, ...arrowCenters.map(point => point.x)) + 42;
      const left = Math.min(center.x, ...arrowCenters.map(point => point.x)) - 42;
      x = clamp(right <= width - 22 ? right : left, 61, width - 22);
      y = clamp(center.y + (side === 'above' ? -21 : 21), 56, height - 49);
    }
    if (!vertical) arrowCenters.push({ x, y });
    arrow.style.left = `${x}px`;
    arrow.style.top = `${y}px`;
    arrow.style.setProperty('--arrow-angle', `${angle}rad`);
  }
}
