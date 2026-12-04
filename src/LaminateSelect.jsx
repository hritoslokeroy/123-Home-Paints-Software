import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronRight, Search } from 'lucide-react';
import { finishById } from './design.js';
import { Modal } from './EditorFields.jsx';
import { laminateAssetUrl, laminateCollections } from './laminates.js';

function swatchStyle(finish) {
  const style = { backgroundColor: finish?.color };
  if (finish?.preview) {
    const { file, columns, rows, column, row } = finish.preview;
    style.backgroundImage = `url("${laminateAssetUrl(file)}")`;
    style.backgroundSize = `${columns * 100}% ${rows * 100}%`;
    style.backgroundPosition = `${column * 100 / Math.max(1, columns - 1)}% ${row * 100 / Math.max(1, rows - 1)}%`;
  }
  return style;
}

const searchValue = text => text.toLowerCase().normalize('NFD').replace(/[^\p{L}\p{N}]/gu, '');

function LaminateLibrary({ label, value, choose, clearLabel, onClose }) {
  const [collection, setCollection] = useState(() => laminateCollections.find(entry => entry.id === finishById[value]?.collection)
    ?? laminateCollections[0]);
  const [query, setQuery] = useState('');
  const terms = query.trim().split(/\s+/).map(searchValue);
  const visible = collection.finishes.filter(finish => terms.every(term => searchValue(finish.name).includes(term)));

  return <Modal wide title={`Choose ${label.toLowerCase()}`} onClose={onClose}>
    <div className="laminate-library">
      <div className="laminate-tabs" role="group" aria-label="Laminate collections">
        {laminateCollections.map(entry => <button type="button" key={entry.id}
          aria-pressed={entry.id === collection.id} onClick={() => setCollection(entry)}>{entry.name}</button>)}
      </div>
      <label className="laminate-search"><Search size={16} />
        <input type="search" autoFocus aria-label="Search laminates" placeholder="Search laminate name or code"
          value={query} onChange={event => setQuery(event.target.value)} />
      </label>
      <div className="laminate-grid" key={`${collection.id}/${query}`}>
        {visible.map(finish => <button className="laminate-card" key={finish.id} type="button"
          aria-pressed={finish.id === value} title={finish.name} onClick={() => choose(finish.id)}>
          <span className="laminate-chip" style={swatchStyle(finish)} aria-hidden="true">
            {finish.id === value && <Check size={16} />}
          </span>
          <strong>{finish.title}</strong>
          {finish.title !== finish.code && finish.code && <small>{finish.code}</small>}
        </button>)}
        {!visible.length && <p className="laminate-empty">No laminates match your search.</p>}
      </div>
      {clearLabel && <div className="modal-actions">
        <button className="button secondary" type="button" onClick={() => choose('')}>{clearLabel}</button>
      </div>}
    </div>
  </Modal>;
}

export function LaminateSelect({ label, value, onChange, clearLabel }) {
  const [open, setOpen] = useState(false);
  const finish = finishById[value];
  return <div className="laminate-field">
    <span>{label}</span>
    <button type="button" className="laminate-trigger" aria-haspopup="dialog" aria-label={`Choose ${label.toLowerCase()}`}
      title={finish?.name} onClick={() => setOpen(true)}>
      {finish && <span className="laminate-icon" style={swatchStyle(finish)} aria-hidden="true" />}
      <span>{finish?.name ?? clearLabel ?? 'Cabinet default'}</span><ChevronRight size={15} />
    </button>
    {open && createPortal(<LaminateLibrary label={label} value={value} clearLabel={clearLabel}
      onClose={() => setOpen(false)} choose={id => { onChange(id); setOpen(false); }} />, document.body)}
  </div>;
}
