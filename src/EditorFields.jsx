import { normalizeRotation } from './viewport-math.js';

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
