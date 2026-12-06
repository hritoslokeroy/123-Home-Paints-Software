import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Hand, Maximize, Minus, MousePointer2, Move, Orbit, Plus, Redo2, RotateCw, Save, Scaling, Settings2, Undo2 } from 'lucide-react';
import { cabinetParts, changeCabinetPart } from './cabinet-parts.js';
import { applyCabinetParameters, catalogById, defaultRoom } from './design.js';
import { FinishSelect, IconButton, Modal, SnapModeSelect, ViewModes } from './EditorFields.jsx';
import { baseSections, createCabinetPreset, instantiateModel, modelCategories } from './model-library.js';
import { ModelLibrary } from './ModelLibrary.jsx';
import { ModelSettings } from './ModelSettings.jsx';
import { Viewport } from './Viewport.jsx';
import { nextTransformTool } from './viewport-interactions.js';
import { normalizeRotation } from './viewport-math.js';

const workbench = {
  ...defaultRoom, width: 2600, depth: 2200, height: 1800,
  structure: { floor: false, ceiling: false, perimeter: { back: false, left: false, right: false, front: false } },
};
const tools = [['select', MousePointer2, 'Select cabinet part (V)'], ['move', Move, 'Move cabinet part (M)'],
  ['rotate', RotateCw, 'Rotate cabinet or part'], ['scale', Scaling, 'Scale cabinet or part'], ['pan', Hand, 'Pan (H)'], ['orbit', Orbit, 'Orbit (R)']];

export function CabinetMaker({ initial, models, thumbnails, snap, onSnapChange, wireframe, onWireframe, parameters, onBack, onSave }) {
  const [history, setHistory] = useState(initial);
  const [partEdit, setPartEdit] = useState(null);
  const [view, setView] = useState('3D');
  const [tool, setTool] = useState('orbit');
  const [form, setForm] = useState(null);
  const [saveError, setSaveError] = useState('');
  const viewport = useRef(null);
  const draft = history.present;
  const item = draft?.item;
  const itemId = item?.id;
  const components = useMemo(() => item ? cabinetParts(item, catalogById[item.type]) : [], [item]);
  const scene = useMemo(() => ({ id: 'cabinet-draft', room: workbench, staged: false, items: item ? [item] : [] }), [item]);
  const editing = Boolean(item && partEdit?.itemId === itemId);
  const selected = editing ? components.find(part => part.id === partEdit.partId) : undefined;
  const activeTool = !editing && (tool === 'move' || tool === 'select') ? (view === '3D' ? 'orbit' : 'pan') : tool;
  const canSave = components.some(part => part.size || part.style);

  useEffect(() => {
    if (itemId) viewport.current?.frameSelection(true);
  }, [itemId, view]);

  function revise(transform) {
    setHistory(state => {
      const next = transform(state.present);
      return next === state.present ? state : { present: next, past: [...state.past.slice(-39), state.present], future: [] };
    });
  }

  function reviseItem(id, calculate) {
    revise(current => {
      if (current?.item.id !== id) return current;
      const changes = calculate(current.item);
      if (!changes || Object.entries(changes).every(([key, value]) => current.item[key] === value)) return current;
      return { ...current, item: { ...current.item, ...changes } };
    });
  }

  function updateItem(id, changes) {
    reviseItem(id, () => changes);
  }

  function updatePart(id, partId, changes) {
    reviseItem(id, current => changeCabinetPart(current, partId, changes));
  }

  function chooseTemplate(entry) {
    const model = applyCabinetParameters(instantiateModel(entry, { elevation: 0 }), parameters);
    revise(() => ({ item: model, category: entry.category, baseSection: entry.baseSection ?? 'FULL' }));
    setPartEdit(null);
    setTool(view === '3D' ? 'orbit' : 'pan');
  }

  function undo() {
    viewport.current?.cancelInteraction();
    setHistory(state => state.past.length ? { present: state.past.at(-1), past: state.past.slice(0, -1), future: [state.present, ...state.future] } : state);
  }

  function redo() {
    viewport.current?.cancelInteraction();
    setHistory(state => state.future.length ? { present: state.future[0], past: [...state.past, state.present], future: state.future.slice(1) } : state);
  }

  function chooseTool(next) {
    setTool(next);
    viewport.current?.focus();
  }

  function fitCabinet() {
    viewport.current?.frameSelection(true);
  }

  function chooseView(next) {
    setView(next);
    if (next === '2D' && tool === 'orbit') setTool('pan');
  }

  function selectPart(partId) {
    if (itemId) setPartEdit({ itemId, partId });
  }

  function toggleEditing() {
    if (editing) {
      setPartEdit(null);
      chooseTool(view === '3D' ? 'orbit' : 'pan');
    } else {
      selectPart(null);
      chooseTool('move');
    }
  }

  function deletePart() {
    if (!selected) return;
    updatePart(itemId, selected.id, { deleted: true });
    selectPart(null);
  }

  function openSave() {
    if (!canSave) return;
    setSaveError('');
    setForm({ name: '', category: draft.category, baseSection: draft.baseSection });
  }

  useEffect(() => {
    function shortcuts(event) {
      if (form || event.isComposing || event.target.closest?.('dialog, input, select, textarea, [contenteditable]:not([contenteditable="false"])')) return;
      const key = event.key.toLowerCase();
      if (event.metaKey || event.ctrlKey) {
        if (key === 'z') { event.preventDefault(); event.shiftKey ? redo() : undo(); }
        if (key === 'y') { event.preventDefault(); redo(); }
        if (key === 's') { event.preventDefault(); openSave(); }
        if (key === 'i' && item && !event.shiftKey && !event.altKey) {
          event.preventDefault();
          if (!event.repeat) updateItem(itemId, { open: !item.open });
        }
        return;
      }
      if (event.altKey) return;
      if (key === 'f') fitCabinet();
      if (key === 'h') chooseTool('pan');
      if (key === 'r' && view === '3D') chooseTool('orbit');
      if (key === 'v' && editing) chooseTool('select');
      if (key === 'm' && editing) chooseTool('move');
      if (key === 't' && !event.repeat && editing) chooseTool(nextTransformTool(tool));
      if (event.code === 'Space' && item && (!editing || selected) && !event.target.closest?.('button:focus-visible, a:focus-visible')) {
        event.preventDefault();
        if (!event.repeat) {
          if (selected) updatePart(itemId, selected.id, { rotation: normalizeRotation((item.partEdits?.[selected.id]?.rotation ?? 0) + 45) });
          else updateItem(itemId, { rotation: normalizeRotation(item.rotation + 45) });
        }
      }
      if ((key === 'delete' || key === 'backspace') && selected) { event.preventDefault(); deletePart(); }
      if (key === 'escape') {
        viewport.current?.cancelInteraction();
        if (editing) selectPart(null);
      }
    }
    window.addEventListener('keydown', shortcuts);
    return () => window.removeEventListener('keydown', shortcuts);
  });

  function save(event) {
    event.preventDefault();
    try {
      const preset = createCabinetPreset(item, form.name, form.category, form.baseSection);
      if (!onSave(preset)) setSaveError('The model library could not be saved on this computer.');
    } catch (error) {
      setSaveError(error.message);
    }
  }

  return <div className="app room-app cabinet-maker">
    <header className="topbar">
      <button type="button" className="button secondary" onClick={() => onBack(history)}><ArrowLeft size={17} /> Back to kitchen</button>
      <h1>Make a Cabinet</h1>
      <div className="header-actions">
        <div className="history-buttons"><IconButton icon={Undo2} label="Undo cabinet edit" disabled={!history.past.length} onClick={undo} />
          <IconButton icon={Redo2} label="Redo cabinet edit" disabled={!history.future.length} onClick={redo} /></div>
        <button type="button" className="button primary" disabled={!canSave} onClick={openSave}><Save size={17} /> Save to library</button>
      </div>
    </header>
    <main className="editor">
      <div className="design-layout">
        <ModelLibrary models={models} thumbnails={thumbnails} onChoose={chooseTemplate} picker />
        <section className="viewport" aria-label="Cabinet workbench">
          <Viewport ref={viewport} project={scene} selected={itemId} partMode={editing} selectedPart={selected?.id ?? null}
            view={view} wireframe={wireframe} tool={activeTool} snap={snap} roomSetup={false} onTransform={updateItem} onPartTransform={updatePart}
            keyboardNavigation={!form} onSelect={(_id, partId) => { if (editing) selectPart(partId); }} />
          <div className="viewport-top"><div className="view-tag"><span></span>{view === '3D' ? 'Perspective' : 'Top view'}</div>
            <IconButton icon={Maximize} label="Fit cabinet to viewport" className="fit-button" size={17} disabled={!item} onClick={fitCabinet} /></div>
          <div className="tool-dock" aria-label="Cabinet viewport tools">
            {tools.map(([key, Icon, label]) => <IconButton key={key} icon={Icon} label={label}
              className={activeTool === key ? 'active' : ''} aria-pressed={activeTool === key} disabled={key === 'orbit' ? view === '2D' : ['rotate', 'scale'].includes(key) ? !item : !editing && ['select', 'move'].includes(key)}
              onClick={() => chooseTool(key)} />)}
          </div>
          {!item && <p className="maker-empty">Choose a cabinet template to start.</p>}
          <div className="viewport-bottom">
            <ViewModes view={view} onView={chooseView} wireframe={wireframe} onWireframe={onWireframe} />
            <div className="zoom-controls"><IconButton icon={Minus} label="Zoom out" size={16} onClick={() => viewport.current?.zoom(1 / 1.15)} />
              <IconButton icon={Plus} label="Zoom in" size={16} onClick={() => viewport.current?.zoom(1.15)} /></div>
          </div>
        </section>
        <aside className="panel inspector">
          <div className="panel-heading"><div className="panel-title"><Settings2 size={18} /><h2>Cabinet settings</h2></div></div>
          <div className="inspect-scroll">
            {item && <ModelSettings item={item} thumbnails={thumbnails} updateItem={updateItem} remove={deletePart}
              focusSelection={fitCabinet} cabinet={{ editing, components, selected, select: selectPart,
                update: updatePart, toggleOpen: () => updateItem(itemId, { open: !item.open }), toggleEditing }} />}
          </div>
        </aside>
      </div>
    </main>
    <footer className="status-bar"><div><span className="status-mark"></span>{components.length} parts</div>
      <div><SnapModeSelect value={snap} onChange={onSnapChange} /><span className="status-divider"></span>Millimeters</div>
    </footer>
    {form && <Modal title="Save cabinet to library" onClose={() => setForm(null)}>
      <form className="modal-form" onSubmit={save}>
        <label>Cabinet name<input value={form.name} required maxLength={70} autoFocus onChange={event => setForm({ ...form, name: event.target.value })} /></label>
        <FinishSelect label="Category" options={modelCategories} value={form.category} onChange={category => setForm({ ...form, category })} />
        {form.category === 'Base' && <FinishSelect label="Base cabinet section" options={baseSections} value={form.baseSection}
          onChange={baseSection => setForm({ ...form, baseSection })} />}
        {saveError && <p className="render-error" role="alert">{saveError}</p>}
        <div className="modal-actions"><button type="button" className="button secondary" onClick={() => setForm(null)}>Cancel</button>
          <button type="submit" className="button primary" disabled={!form.name.trim()}>Save cabinet</button></div>
      </form>
    </Modal>}
  </div>;
}
