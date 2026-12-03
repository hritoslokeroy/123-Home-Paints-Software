import { useState } from 'react';
import { ArrowLeft, Box, Layers3, Plus, RotateCcw, Search, Trash2, X } from 'lucide-react';
import { IconButton } from './EditorFields.jsx';
import { baseSections, modelCategories } from './model-library.js';

const categories = { All: { name: 'All' }, ...modelCategories };

export function ModelLibrary({ models, thumbnails, onChoose, onRemove, removed = [], onRestore, location, picker = false }) {
  const [category, setCategory] = useState(location?.category ?? 'All');
  const [baseSection, setBaseSection] = useState(location?.baseSection ?? 'SEMI');
  const [query, setQuery] = useState('');
  const [showRemoved, setShowRemoved] = useState(false);
  const searching = query.trim().toLowerCase();
  const filtered = models.filter(entry => (category === 'All' || entry.category === category)
    && (category !== 'Base' || (entry.baseSection ?? 'FULL') === baseSection) && entry.name.toLowerCase().includes(searching));
  const visibleCategories = Object.entries(categories).filter(([id]) => !picker || id === 'All' || models.some(entry => entry.category === id));

  return <aside className="catalog panel">
    <div className="panel-heading">
      <div className="panel-title"><Layers3 size={18} /> <h2>{showRemoved ? 'Removed models' : picker ? 'Cabinet templates' : 'Model library'}</h2></div>
      {showRemoved
        ? <IconButton icon={ArrowLeft} label="Back to model library" size={16} onClick={() => setShowRemoved(false)} />
        : removed.length > 0 && <IconButton icon={RotateCcw} label="Removed models" size={16} onClick={() => setShowRemoved(true)} />}
    </div>
    {showRemoved ? <div className="catalog-scroll">
      {removed.length ? <ul className="removed-models">
        {removed.map(entry => <li key={entry.id}>
          <span>{entry.name}<small>{modelCategories[entry.category].name}{entry.baseSection && ` · ${entry.baseSection}`}</small></span>
          <button type="button" className="button secondary" aria-label={`Restore ${entry.name}`} onClick={() => onRestore(entry)}>Restore</button>
        </li>)}
      </ul> : <p className="empty-library">All models restored.</p>}
    </div> : <>
      <div className="library-controls">
        <label className="search"><Search size={16} /><input aria-label={picker ? 'Search cabinet templates' : 'Search models'}
          placeholder={picker ? 'Search cabinets…' : 'Search models…'} value={query} onChange={event => setQuery(event.target.value)} />
          {query && <IconButton icon={X} label="Clear search" size={14} onClick={() => setQuery('')} />}</label>
        <div className="categories" aria-label="Model categories">
          {visibleCategories.map(([id, { name }]) => <button key={id} className={category === id ? 'active' : ''}
            aria-pressed={category === id} onClick={() => setCategory(id)}>{name}</button>)}
        </div>
        {category === 'Base' && <div className="base-sections" role="group" aria-label="Base cabinet sections">
          {Object.keys(baseSections).map(section => <button type="button" key={section} aria-pressed={baseSection === section}
            onClick={() => setBaseSection(section)}>{section}</button>)}
        </div>}
      </div>
      <div className="catalog-scroll">
        <div className="catalog-label"><span>{category === 'All' ? `All ${picker ? 'cabinets' : 'models'}` : categories[category].name}</span><span>{filtered.length} models</span></div>
        <div className="model-grid">
          {filtered.map(entry => {
            const section = category === 'All' ? entry.baseSection : undefined;
            const label = `${entry.name}${section ? ` (${section})` : ''}`;
            const faceHeight = entry.panelCutAxes?.[2] === 'depth' ? entry.size[1] : entry.size[2];
            return <div className="model-card-container" key={entry.id}>
              <button className={`model-card${entry.baseSection || entry.item || entry.panelCutAxes ? ' base-model' : ''}`} onClick={() => onChoose(entry)}
                aria-label={`${picker ? 'Use' : 'Add'} ${label}`}>
                <span className="model-image">{thumbnails[entry.id] ? <img src={thumbnails[entry.id]} alt="" /> : <Box size={29} strokeWidth={1} />}
                  <span className="model-add"><Plus size={13} /></span></span>
                <span className="model-name">{entry.name}</span>
                <span className="model-size">{entry.size[0]} × {faceHeight} mm{section && ` · ${section}`}</span>
              </button>
              {onRemove && <IconButton icon={Trash2} label={`Remove ${label} from library`} size={13}
                className="library-remove" onClick={() => onRemove(entry)} />}
            </div>;
          })}
        </div>
        {!filtered.length && <p className="empty-library">{searching ? 'No models match your search.' : 'This category is empty.'}</p>}
      </div>
      {!picker && <div className="library-foot"><Box size={14} /> Click a model to add it to your room</div>}
    </>}
  </aside>;
}
