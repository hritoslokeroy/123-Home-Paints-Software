import { useState } from 'react';
import { defaultCabinetParameters, fabricationFields, lowerHandleOptions, upperHandleOptions } from './cabinet-options.js';
import { FinishSelect, Modal } from './EditorFields.jsx';
import { LaminateSelect } from './LaminateSelect.jsx';

const choices = [
  ['upperHandle', 'Handle Upper', upperHandleOptions],
  ['lowerHandle', 'Handle Lower', lowerHandleOptions],
];

export function UniversalParameters({ current, onClose, onApply }) {
  const [draft, setDraft] = useState(current ?? defaultCabinetParameters);

  function change(field, value) {
    setDraft(previous => ({ ...previous, [field]: value }));
  }

  function apply(event) {
    event.preventDefault();
    onApply(Object.fromEntries(Object.entries(draft).filter(([, value]) => value !== '')));
  }

  return <Modal title="Universal Parameters" wide onClose={onClose}>
    <form className="modal-form universal-parameters" onSubmit={apply}>
      <p className="parameter-hint">Apply the selected values to cabinets and plywood fillers in this project. Blank fields keep their current settings.</p>
      <div className="parameter-grid parameter-finishes">
        <LaminateSelect label="External Finish" value={draft.externalFinish} clearLabel="Keep current"
          onChange={value => change('externalFinish', value)} />
        <LaminateSelect label="Internal Finish" value={draft.internalFinish} clearLabel="Keep current"
          onChange={value => change('internalFinish', value)} />
        {choices.map(([field, label, options]) => <FinishSelect key={field} label={label}
          options={{ '': { name: 'Keep current' }, ...options }} value={draft[field] ?? ''} onChange={value => change(field, value)} />)}
      </div>
      <div className="parameter-grid parameter-fabrication">
        {Object.entries(fabricationFields).map(([field, { label, min, max, step }]) => <label key={field}>
          <span>{label}</span>
          <span className="parameter-unit"><input type="number" aria-label={label} min={min} max={max} step={step}
            value={draft[field] ?? ''} onChange={event => change(field, event.target.value === '' ? '' : event.target.valueAsNumber)} /><span>mm</span></span>
        </label>)}
      </div>
      <div className="modal-actions">
        <button type="button" className="button secondary" onClick={onClose}>Cancel</button>
        <button type="submit" className="button primary">Apply to project</button>
      </div>
    </form>
  </Modal>;
}
