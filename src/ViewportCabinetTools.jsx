import { useMemo, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { Vector3 } from 'three';
import { adjacentArrowPoints, adjacentSides, measuredGap } from './cabinet-placement.js';

function GapValue({ gap, onChange }) {
  const [editing, setEditing] = useState(false);
  const label = `${gap.side[0].toUpperCase()}${gap.side.slice(1)} gap to ${gap.name}`;
  const displayed = measuredGap(gap.amount);
  const value = Number.isFinite(displayed) ? displayed : 0;
  if (!editing) return <button className="gap-value" type="button" aria-label={`${label}, ${value} mm`}
    title={`${label}. Click to edit.`} onClick={() => setEditing(true)}>{value} mm</button>;
  return <span className="gap-edit">
    <input type="number" min="0" step="any" inputMode="decimal" defaultValue={value} aria-label={label} autoFocus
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
    {arrows?.map(({ side, points }) => <button className="cabinet-place-arrow" key={side} type="button" data-placement-side={side}
      data-points={points.flat().join(',')} title={`Place ${side} of ${target.name}`} aria-label={`Place ${side} of ${target.name}`}
      onClick={() => onPlace(target.id, side)}><ArrowRight size={19} strokeWidth={2.4} /></button>)}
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
    const x = clamp((from.x + to.x) / 2, 61, width - 45);
    const center = clamp((from.y + to.y) / 2 - 9, 58, height - 48);
    let y = center;
    for (const shift of [0, -29, 29, -58, 58, -87, 87]) {
      y = clamp(center + shift, 58, height - 48);
      if (occupied.every(point => Math.abs(x - point.x) >= 65 || Math.abs(y - point.y) >= 27)) break;
    }
    occupied.push({ x, y });
    label.style.left = `${x}px`;
    label.style.top = `${y}px`;
  }

  for (const arrow of overlay.querySelectorAll('[data-placement-side]')) {
    const points = arrow.dataset.points.split(',').map(Number);
    const edge = screen(points.slice(0, 3)), center = screen(points.slice(3));
    arrow.style.visibility = edge && center ? 'visible' : 'hidden';
    if (!edge || !center) continue;
    const fallback = { left: Math.PI, right: 0, back: -Math.PI / 2, front: Math.PI / 2 };
    const dx = edge.x - center.x, dy = edge.y - center.y;
    const angle = Math.hypot(dx, dy) > 1 ? Math.atan2(dy, dx) : fallback[arrow.dataset.placementSide];
    arrow.style.left = `${clamp(edge.x + 18 * Math.cos(angle), 61, width - 18)}px`;
    arrow.style.top = `${clamp(edge.y + 18 * Math.sin(angle), 56, height - 49)}px`;
    arrow.style.setProperty('--arrow-angle', `${angle}rad`);
  }
}
