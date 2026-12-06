import { useEffect, useId, useRef } from 'react';
import { Box, BoxSelect, Crosshair, Layers3, X } from 'lucide-react';
import { normalizeRotation } from './viewport-math.js';

export const sizeFields = [['width', 'Width'], ['height', 'Height'], ['depth', 'Depth']];

export function IconButton({ icon: Icon, label, size = 18, className = '', ...props }) {
  return <button type="button" title={label} aria-label={label} className={`icon-button ${className}`} {...props}><Icon size={size} strokeWidth={1.8} /></button>;
}

export function ViewModes({ view, onView, wireframe, onWireframe }) {
  return <div className="view-modes" aria-label="View mode">
    {[['2D', Layers3], ['3D', Box]].map(([mode, Icon]) => <button key={mode} type="button"
      className={view === mode ? 'active' : ''} aria-pressed={view === mode} onClick={() => onView(mode)}><Icon size={15} />{mode}</button>)}
    {view === '3D' && onWireframe && <button type="button" className={`wireframe-toggle${wireframe ? ' active' : ''}`}
      aria-pressed={wireframe} title="Show model edges over shaded surfaces" onClick={onWireframe}><BoxSelect size={15} />Wireframe</button>}
  </div>;
}

export function SnapModeSelect({ value, onChange }) {
  return <label className="snap-control" title="Hard Snap always uses the grid. Soft Snap snaps near grid marks. Hold Shift to move or scale freely.">
    <Crosshair size={14} aria-hidden="true" />
    <select aria-label="Snap mode" value={value} onChange={event => onChange(event.target.value)}>
      <option value="hard">Hard Snap</option>
      <option value="soft">Soft Snap</option>
      <option value="off">Snap Off</option>
    </select>
  </label>;
}

export function Modal({ title, onClose, children, wide = false }) {
  const dialog = useRef(null);
  const titleId = useId();
  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);
  return <dialog ref={dialog} aria-labelledby={titleId} className={`modal ${wide ? 'modal-wide' : ''}`} onCancel={event => { event.preventDefault(); onClose(); }}
    onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="modal-inner"><div className="modal-title"><h2 id={titleId}>{title}</h2><IconButton icon={X} label="Close dialog" onClick={onClose} /></div>{children}</div>
  </dialog>;
}

export function NumberField({ label, value, onChange, min, max, unit = 'mm' }) {
  const angle = unit === '°';
  return <label className="number-field"><span>{label}</span><span className="number-input">
    <input type="number" min={angle ? undefined : min} max={angle ? undefined : max} key={value} defaultValue={value} onBlur={event => {
      const raw = event.currentTarget.value;
      const number = Number(raw);
      const next = raw === '' || !Number.isFinite(number) ? value
        : angle ? normalizeRotation(number) : Math.min(max, Math.max(min, Math.round(number)));
      event.currentTarget.value = next;
      if (next !== value && Number.isFinite(next)) onChange(next);
    }} onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }} />
    <span>{unit}</span>
  </span></label>;
}

export function FinishSelect({ label, options, value, onChange }) {
  return <label className="surface-field"><span>{label}</span>
    <select className="select-input" aria-label={label} value={value} onChange={event => onChange(event.target.value)}>
      {Object.entries(options).map(([id, option]) => <option key={id} value={id}>{option.name}</option>)}
    </select>
  </label>;
}

export function ColorField({ label, value, onChange }) {
  return <label className="surface-color"><span>{label}</span>
    <span><input type="color" aria-label={label} value={value} onChange={event => onChange(event.target.value)} />{value.toUpperCase()}</span>
  </label>;
}
