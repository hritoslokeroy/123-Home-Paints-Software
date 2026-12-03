import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ArrowDownToLine, Box, Camera, Check, ChevronDown, ChevronRight,
  CircleHelp, ClipboardList, Copy, Crosshair, DoorClosed, DoorOpen, Folder, Hand, Image, Layers3, Maximize, Minus,
  MousePointer2, Move, Orbit, Plus, Redo2, RotateCw, Ruler, Search, Settings2, Trash2, Undo2, X,
} from 'lucide-react';
import '@fontsource-variable/dm-sans';
import '@fontsource-variable/manrope';
import { cabinetParts, drawerRatioLimit, hasCabinetParts, partOffset, partOffsetLimit } from './cabinet-parts';
import { catalog, catalogById, cutCsv, cutParts, emptyProject, finishById, finishes, makeItem, sampleProject } from './design';
import { createThumbnails, Viewport } from './Viewport';
import { ColorField, FinishSelect, NumberField } from './EditorFields';
import { Projects } from './Projects';
import { RoomStructureControls } from './RoomStructureControls';
import { RoomWindowControls } from './RoomWindowControls';
import { maxClientNameLength, maxProjectFileBytes, parseProjectFile, serializeProject } from './project-file';
import { fittedWindow, resizeFromWall, roomDimensionLimits, roomStructure, roomWindows } from './room-structure';
import { prepareRenderCamera } from './render/camera';
import { renderDataUrl, renderOnCpu } from './render/job';
import { renderPresets, resolutions } from './render/settings';
import { deleteRender, loadRenders, storeRender } from './render-storage';
import {
  canFitCountertop, countertopMaterials, countertopOverhangLimit, countertopSettings, defaultWallColor,
  floorMaterials, maxCountertopThickness, sinkEnabled, wallTileLayouts, wallTileSettings, wallTileTextures,
} from './surface-options';
import { normalizeRotation } from './viewport-math';
import './style.css';

const storageKey = '123-home-visualizer:projects:v1';
const desktop = window.visualizerDesktop;
const storageUnavailable = desktop ? 'Local project storage is unavailable.' : 'Browser storage is unavailable.';
const outputTypes = {
  project: ['123hv', 'application/json'],
  csv: ['csv', 'text/csv;charset=utf-8'],
  png: ['png', 'image/png'],
};
const categories = ['All', 'Base', 'Wall', 'Tall', 'Appliances', 'Furniture'];
const sizeFields = [['width', 'Width'], ['height', 'Height'], ['depth', 'Depth']];
const workspaceTabs = [['Design', 'Kitchen & Furniture', Box], ['Renders', 'Renders', Image], ['Cut list', 'Cut list', ClipboardList]];
const navigationTools = [['pan', Hand, 'Pan (H)'], ['orbit', Orbit, 'Orbit (R)']];
const roomTools = [['structure', Move, 'Move room elements (M)'], ...navigationTools];
const designTools = [['select', MousePointer2, 'Select (V)'], ['move', Move, 'Move (M)'], ['rotate', RotateCw, 'Rotate model'], ...navigationTools];
const fileSlug = name => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'project';

function loadProjects() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (saved?.projects?.length) return saved;
  } catch { /* A fresh project is available if storage is unavailable. */ }
  const initial = sampleProject();
  return { active: initial.id, projects: [initial] };
}

function IconButton({ icon: Icon, label, size = 18, className = '', ...props }) {
  return <button type="button" title={label} aria-label={label} className={`icon-button ${className}`} {...props}><Icon size={size} strokeWidth={1.8} /></button>;
}

function download(url, filename) {
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
}

function downloadOutput(kind, basename, content) {
  const [extension, type] = outputTypes[kind];
  const file = basename + '.' + extension;
  if (kind === 'png') {
    download(content, file);
    return;
  }
  const url = URL.createObjectURL(new Blob([content], { type }));
  download(url, file);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function Catalog({ onAdd, thumbnails }) {
  const [category, setCategory] = useState('All');
  const [baseSection, setBaseSection] = useState('SEMI');
  const [query, setQuery] = useState('');
  const search = query.trim().toLowerCase();
  const filtered = catalog.filter(item => (category === 'All' || item.category === category)
    && (category !== 'Base' || (item.baseSection ?? 'FULL') === baseSection) && item.name.toLowerCase().includes(search));
  return <aside className="catalog panel">
    <div className="panel-heading"><div className="panel-title"><Layers3 size={18} /> <h2>Model library</h2></div></div>
    <div className="library-controls">
      <label className="search"><Search size={16} /><input aria-label="Search models" placeholder="Search models…" value={query} onChange={event => setQuery(event.target.value)} />{query && <IconButton icon={X} label="Clear search" size={14} onClick={() => setQuery('')} />}</label>
      <div className="categories" aria-label="Model categories">{categories.map(label => <button key={label} className={category === label ? 'active' : ''} aria-pressed={category === label} onClick={() => setCategory(label)}>{label === 'Base' ? 'Base cabinets' : label}</button>)}</div>
      {category === 'Base' && <div className="base-sections" role="group" aria-label="Base cabinet sections">
        {['SEMI', 'FULL'].map(section => <button type="button" key={section} aria-pressed={baseSection === section} onClick={() => setBaseSection(section)}>{section}</button>)}
      </div>}
    </div>
    <div className="catalog-scroll">
      <div className="catalog-label"><span>{category === 'All' ? 'All models' : category === 'Base' ? 'Base cabinets' : category}</span><span>{filtered.length} models</span></div>
      <div className="model-grid">
        {filtered.map(item => {
          const section = category === 'All' ? item.baseSection : undefined;
          return <button key={item.id} className={`model-card${item.baseSection ? ' base-model' : ''}`} onClick={() => onAdd(item.id)}
            aria-label={`Add ${item.name}${section ? ` (${section})` : ''}`}>
            <span className="model-image">{thumbnails[item.id] ? <img src={thumbnails[item.id]} alt="" /> : <Box size={29} strokeWidth={1} />}<span className="model-add"><Plus size={13} /></span></span>
            <span className="model-name">{item.name}</span>
            <span className="model-size">{item.size[0]} × {item.size[2]} mm{section && ` · ${section}`}</span>
          </button>;
        })}
      </div>
      {!filtered.length && <p className="empty-library">No models match your search.</p>}
    </div>
    <div className="library-foot"><Box size={14} /> Click a model to add it to your room</div>
  </aside>;
}

function CabinetPartEditor({ item, components, selected, select, update, remove }) {
  const offset = selected && partOffset(item, selected.id);
  return <section className="inspect-section part-editor">
    <h3>Cabinet parts</h3>
    <select className="select-input" aria-label="Cabinet part" value={selected?.id ?? ''} onChange={event => select(event.target.value || null)}>
      <option value="">{components.length ? 'Select a part' : 'All parts deleted'}</option>
      {components.map(part => <option key={part.id} value={part.id}>{part.name}</option>)}
    </select>
    {selected ? <div className="part-placement" key={selected.id}>
      <p>Offsets from the part’s default position, along its parent’s axes.</p>
      <div className="dimension-grid">{['x', 'y', 'z'].map(axis => <NumberField key={axis} label={`${axis.toUpperCase()} offset`} value={offset[axis]}
        min={-partOffsetLimit} max={partOffsetLimit} onChange={value => update(item.id, selected.id, { [axis]: value })} />)}</div>
      <button className="button secondary" type="button" onClick={remove}><Trash2 size={15} /> Delete part</button>
    </div> : components.length > 0 && <p>Click a part in the viewport or choose it here.</p>}
  </section>;
}

function restoreCabinetParts(item, ids) {
  const deleted = ids.filter(id => item.partEdits?.[id]?.deleted);
  if (!deleted.length) return {};
  const partEdits = { ...item.partEdits };
  for (const id of deleted) {
    const { deleted: _, ...offset } = partEdits[id];
    if (Object.keys(offset).length) partEdits[id] = offset;
    else delete partEdits[id];
  }
  return { partEdits };
}

function CountertopControls({ item, components, updateItem }) {
  const countertop = countertopSettings(item);
  const hasTop = components.some(part => part.id === 'countertop');
  const withSink = hasTop && sinkEnabled(item);
  const updateTop = changes => updateItem(item.id, { countertop: { ...countertop, ...changes } });

  function addGranite() {
    const material = countertop.material === 'quartz' ? 'black-granite' : countertop.material;
    updateItem(item.id, { countertop: { ...countertop, material }, ...restoreCabinetParts(item, ['countertop']) });
  }

  function toggleSink() {
    if (withSink) {
      updateItem(item.id, { sink: false });
    } else {
      const top = hasTop ? {} : { countertop };
      updateItem(item.id, { ...top, sink: true, ...restoreCabinetParts(item, ['countertop', 'sink-bowl', 'faucet']) });
    }
  }

  return <section className="inspect-section">
    <h3>Countertop and sink</h3>
    <div className="surface-actions">
      {(!hasTop || countertop.material === 'quartz') && <button className="button secondary" type="button" onClick={addGranite}><Plus size={14} /> Add granite</button>}
      <button className="button secondary" type="button" onClick={toggleSink}>{withSink ? 'Remove sink' : 'Add sink'}</button>
    </div>
    {hasTop && <>
      <FinishSelect label="Countertop material" options={countertopMaterials} value={countertop.material} onChange={material => updateTop({ material })} />
      <div className="dimension-grid placement">
        <NumberField label="Left overhang" value={countertop.left} min={0} max={countertopOverhangLimit} onChange={left => updateTop({ left })} />
        <NumberField label="Right overhang" value={countertop.right} min={0} max={countertopOverhangLimit} onChange={right => updateTop({ right })} />
        <NumberField label="Slab thickness" value={countertop.thickness} min={12} max={maxCountertopThickness(item)} onChange={thickness => updateTop({ thickness })} />
      </div>
    </>}
  </section>;
}

function RoomFinishes({ room, staged, updateRoom }) {
  const tiles = wallTileSettings(room, staged);
  const floor = floorMaterials[room.flooring];
  const updateTiles = changes => updateRoom({ wallTiles: { ...tiles, ...changes } });
  return <>
    <section className="inspect-section">
      <h3>Wall finishes</h3>
      <ColorField label="Wall color" value={room.wallColor ?? defaultWallColor} onChange={wallColor => updateRoom({ wallColor })} />
      <FinishSelect label="Wall tiles" options={wallTileLayouts} value={tiles.layout} onChange={layout => updateTiles({ layout })} />
      {tiles.layout !== 'none' && <>
        <FinishSelect label="Tile texture" options={wallTileTextures} value={tiles.texture} onChange={texture => updateTiles({ texture })} />
        <ColorField label="Tile color" value={tiles.color} onChange={color => updateTiles({ color })} />
      </>}
    </section>
    <section className="inspect-section">
      <h3>Floor finishes</h3>
      <FinishSelect label="Floor material" options={floorMaterials} value={room.flooring} onChange={flooring => updateRoom({ flooring, floorColor: undefined })} />
      <ColorField label="Floor color" value={room.floorColor ?? floor.color} onChange={floorColor => updateRoom({ floorColor })} />
    </section>
  </>;
}

function RoomDimensions({ room, updateRoom }) {
  const area = (room.width * room.depth / 1e6).toFixed(1);
  return <>
    <div className="room-info"><strong>{area} m²</strong><span>Floor area</span></div>
    <section className="inspect-section">
      <h3>Room dimensions <span>mm</span></h3>
      <div className="dimension-grid">{sizeFields.map(([field, label]) =>
        <NumberField key={field} label={label} value={room[field]} min={roomDimensionLimits[field][0]}
          max={roomDimensionLimits[field][1]} onChange={value => updateRoom({ [field]: value })} />)}</div>
    </section>
  </>;
}

function RoomSetup({ project, updateRoom, selection, onSelect }) {
  return <aside className="inspector panel room-setup-panel">
    <div className="panel-heading"><div className="panel-title"><Layers3 size={19} /><h2>Room setup</h2></div></div>
    <div className="inspect-scroll">
      <RoomDimensions room={project.room} updateRoom={updateRoom} />
      <RoomStructureControls room={project.room} updateRoom={updateRoom} selection={selection} onSelect={onSelect} />
      <RoomWindowControls key={project.id} room={project.room} staged={project.staged} updateRoom={updateRoom} selection={selection} onSelect={onSelect} />
      <RoomFinishes room={project.room} staged={project.staged} updateRoom={updateRoom} />
    </div>
  </aside>;
}

function Inspector({ project, item, select, updateItem, updateRoom, toggleStaging, rotateSelection, focusSelection, duplicate, remove, thumbnails, mode, setMode, cabinet }) {
  const room = project.room;
  const template = catalogById[item?.type];
  const ratios = item?.drawerRatios ?? template?.drawerRatios;
  const focusLabel = hasCabinetParts(template) ? 'Focus cabinet' : 'Focus selected object';
  return <aside className="inspector panel">
    <div className="panel-heading"><div className="panel-title"><Settings2 size={18} /><h2>Inspector</h2></div></div>
    <div className="inspect-tabs">
      {['Object', 'Room'].map(tab => <button className={mode === tab ? 'active' : ''} key={tab} aria-pressed={mode === tab} onClick={() => setMode(tab)}>{tab}</button>)}
    </div>
    <div className="inspect-scroll">
      {mode === 'Object' && item && <>
        <div className="selected-object">
          <div className="selected-image">{thumbnails[item.type] ? <img src={thumbnails[item.type]} alt="" /> : <Box size={22} />}</div>
          <div><strong>{item.name}</strong><span>{template.appliance ? 'Appliance' : template.furniture ? 'Furniture' : 'Cabinet module'}</span></div>
          <IconButton icon={Crosshair} label={focusLabel} title={focusLabel + ' (F)'} aria-keyshortcuts="F" size={15}
            onClick={focusSelection} className="selected-indicator" />
        </div>
        {hasCabinetParts(template) && <div className="cabinet-actions">
          {(item.open || cabinet.components.some(part => part.openable)) && <button className="button secondary" type="button" aria-pressed={Boolean(item.open)} onClick={cabinet.toggleOpen}>
            {item.open ? <DoorClosed size={16} /> : <DoorOpen size={16} />}{item.open ? 'Close cabinet' : 'Open cabinet'}
          </button>}
          <button className={`button ${cabinet.editing ? 'primary' : 'secondary'}`} type="button" onClick={cabinet.toggleEditing}>
            <Layers3 size={15} /> {cabinet.editing ? 'Done editing' : 'Edit parts'}
          </button>
        </div>}
        {canFitCountertop(template) && (!cabinet.editing || cabinet.selected?.id === 'countertop')
          && <CountertopControls item={item} components={cabinet.components} updateItem={updateItem} />}
        {cabinet.editing ? <CabinetPartEditor item={item} components={cabinet.components} selected={cabinet.selected}
          select={cabinet.select} update={cabinet.update} remove={remove} /> : <>
          <section className="inspect-section">
            <h3>Dimensions <span>mm</span></h3>
            <div className="dimension-grid">{sizeFields.map(([field, label]) => <NumberField key={field} label={label} value={item[field]}
              min={field === 'height' ? (template.minHeight ?? (item.type === 'drawer' ? 450 : 220)) : field === 'depth' ? (template.minDepth ?? 180) : 180}
              max={field === 'height' ? 3500 : 5000} onChange={value => updateItem(item.id, { [field]: value })} />)}</div>
          </section>
          {template.reversibleHinge && <section className="inspect-section">
            <FinishSelect label="Door hinge" options={{ left: { name: 'Left' }, right: { name: 'Right' } }}
              value={item.hingeSide ?? 'left'} onChange={hingeSide => updateItem(item.id, { hingeSide })} />
          </section>}
          {ratios && <section className="inspect-section">
            <h3>Drawer front proportions</h3>
            <div className="dimension-grid">
              {ratios.map((ratio, index) => <NumberField key={index} label={`${index === 0 ? 'Top' : index === ratios.length - 1 ? 'Bottom' : 'Middle'} (${'XYZ'[index]})`}
                value={ratio} min={1} max={drawerRatioLimit} unit="" onChange={value => updateItem(item.id, {
                  drawerRatios: ratios.map((entry, position) => position === index ? value : entry),
                })} />)}
            </div>
          </section>}
          <section className="inspect-section finish-section">
            <h3>Finish</h3>
            <p className="finish-name">{finishById[item.finish].name}</p>
            <div className="swatches">{finishes.map(finish => <button key={finish.id} aria-label={finish.name} aria-pressed={item.finish === finish.id} title={finish.name} className={`swatch ${finish.kind} ${item.finish === finish.id ? 'active' : ''}`} style={{ '--swatch': finish.color }} onClick={() => updateItem(item.id, { finish: finish.id })}>{item.finish === finish.id && <Check size={15} />}</button>)}</div>
          </section>
          <section className="inspect-section">
            <h3>Placement <button type="button" className="quick-rotate" aria-label="Rotate selected model 45°" aria-keyshortcuts="Space" title="Rotate 45° (Space)" onClick={rotateSelection}><RotateCw size={13} /> 45°</button></h3>
            <div className="dimension-grid placement">
              <NumberField label="X position" value={item.x} min={-room.width / 2} max={room.width / 2} onChange={value => updateItem(item.id, { x: value })} />
              <NumberField label="Z position" value={item.z} min={-room.depth / 2} max={room.depth / 2} onChange={value => updateItem(item.id, { z: value })} />
              <NumberField label="Elevation" value={item.elevation} min={0} max={room.height} onChange={value => updateItem(item.id, { elevation: value })} />
            </div>
            <div className="dimension-grid rotation-fields">
              {[['rotationX', 'X rotation'], ['rotation', 'Y rotation'], ['rotationZ', 'Z rotation']].map(([field, label]) =>
                <NumberField key={field} label={label} value={item[field] ?? 0} unit="°" onChange={value => updateItem(item.id, { [field]: value })} />)}
            </div>
            {!template.appliance && !template.furniture && <div className="board-field"><NumberField label="Board thickness" value={item.thickness} min={9} max={30} onChange={value => updateItem(item.id, { thickness: value })} /></div>}
          </section>
          <div className="inspect-actions"><button className="button secondary" title="Duplicate (Ctrl+C)" aria-keyshortcuts="Control+C Meta+C" onClick={duplicate}><Copy size={15} /> Duplicate</button><IconButton icon={Trash2} label="Delete selected object" className="delete-button" onClick={remove} /></div>
        </>}
      </>}
      {mode === 'Object' && !item && <div className="inspector-empty"><Box size={25} /><h3>No object selected</h3><p>Choose a model in the viewport or from the objects below.</p></div>}
      {mode === 'Object' && <section className="inspect-section object-list">
        <h3>Scene objects <span>{project.items.length}</span></h3>
        {project.items.map(object => <button className={item?.id === object.id ? 'active' : ''} key={object.id} onClick={() => select(object.id)}><Box size={13} /> {object.name}<ChevronRight size={13} /></button>)}
      </section>}
      {mode === 'Room' && <>
        <RoomDimensions room={room} updateRoom={updateRoom} />
        <RoomFinishes room={room} staged={project.staged} updateRoom={updateRoom} />
        {project.staged !== undefined && <section className="inspect-section">
          <h3>Room styling</h3>
          <label className="toggle-field"><input type="checkbox" checked={project.staged} onChange={event => toggleStaging(event.target.checked)} /> Architectural accents</label>
        </section>}
      </>}
    </div>
  </aside>;
}

function Modal({ title, onClose, children, wide = false }) {
  const dialog = useRef(null);
  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);
  return <dialog ref={dialog} className={`modal ${wide ? 'modal-wide' : ''}`} onCancel={event => { event.preventDefault(); onClose(); }} onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="modal-inner"><div className="modal-title"><h2>{title}</h2><IconButton icon={X} label="Close dialog" onClick={onClose} /></div>{children}</div>
  </dialog>;
}

function App() {
  const [library, setLibrary] = useState(loadProjects);
  const libraryRef = useRef(library);
  libraryRef.current = library;
  const project = library.projects.find(entry => entry.id === library.active) ?? library.projects[0];
  const projectRef = useRef(project);
  projectRef.current = project;
  const [selected, setSelected] = useState(project.items.find(item => item.type === 'island')?.id ?? null);
  const [partEdit, setPartEdit] = useState(null);
  const [roomSelection, setRoomSelection] = useState(null);
  const [inspectorMode, setInspectorMode] = useState('Object');
  const [view, setView] = useState('3D');
  const [tool, setTool] = useState('select');
  const [snap, setSnap] = useState(true);
  const [zoom, setZoom] = useState(100);
  const [section, setSection] = useState('Projects');
  const [dirty, setDirty] = useState(false);
  const [history, setHistory] = useState({ past: [], future: [] });
  const [dialog, setDialog] = useState(null);
  const [name, setName] = useState('');
  const [clientName, setClientName] = useState('');
  const [thumbnails, setThumbnails] = useState({});
  const [renders, setRenders] = useState([]);
  const [shownRender, setShownRender] = useState(null);
  const [quality, setQuality] = useState('balanced');
  const [resolution, setResolution] = useState(renderPresets.balanced.resolution);
  const [lighting, setLighting] = useState('Architectural');
  const [angle, setAngle] = useState('Current view');
  const [renderProgress, setRenderProgress] = useState(null);
  const [renderError, setRenderError] = useState('');
  const [notice, setNotice] = useState('');
  const [cutFilter, setCutFilter] = useState('all');
  const viewport = useRef(null);
  const activeRender = useRef(null);
  const projectFileInput = useRef(null);
  const noticeTimer = useRef(null);
  const projectsPage = section === 'Projects';
  const roomSetup = section === 'Room';
  const kitchen = !projectsPage && !roomSetup;
  const item = project.items.find(entry => entry.id === selected);
  const components = useMemo(() => item ? cabinetParts(item, catalogById[item.type]) : [], [item]);
  const editingParts = Boolean(item && partEdit?.itemId === item.id);
  const selectedComponent = editingParts ? components.find(part => part.id === partEdit.partId) : undefined;
  const parts = useMemo(() => cutParts(project.items), [project.items]);
  const visibleParts = cutFilter === 'all' ? parts : parts.filter(part => part.id === cutFilter);
  const projectRenders = renders.filter(render => render.project === project.id);
  const currentRender = projectRenders.find(render => render.id === shownRender) ?? projectRenders[0];
  const slug = fileSlug(project.name);

  useEffect(() => {
    if (!kitchen || Object.keys(thumbnails).length) return;
    const timer = setTimeout(() => {
      try { setThumbnails(createThumbnails()); }
      catch { /* The catalog keeps its icons when WebGL is unavailable. */ }
    }, 100);
    return () => clearTimeout(timer);
  }, [kitchen, thumbnails]);
  useEffect(() => () => activeRender.current?.abort(), []);

  useEffect(() => {
    try {
      if (!localStorage.getItem(storageKey)) localStorage.setItem(storageKey, JSON.stringify(library));
    } catch { /* The current project is still available in memory. */ }
    function saveOnClose() {
      try { localStorage.setItem(storageKey, JSON.stringify(libraryRef.current)); }
      catch { /* Explicit and automatic saves report storage failures. */ }
    }
    window.addEventListener('pagehide', saveOnClose);
    let active = true;
    loadRenders().then(images => {
      if (active) setRenders(existing => [...existing, ...images.filter(image => !existing.some(entry => entry.id === image.id))]);
    }).catch(() => {});
    return () => { active = false; window.removeEventListener('pagehide', saveOnClose); };
  }, []);

  useEffect(() => {
    if (cutFilter !== 'all' && !project.items.some(entry => entry.id === cutFilter)) setCutFilter('all');
  }, [cutFilter, project.items]);

  useEffect(() => {
    if (!dirty) return;
    const timeout = setTimeout(() => {
      try { localStorage.setItem(storageKey, JSON.stringify(library)); setDirty(false); }
      catch { notify(storageUnavailable); }
    }, 850);
    return () => clearTimeout(timeout);
  }, [library, dirty]);

  function notify(message) {
    clearTimeout(noticeTimer.current);
    setNotice(message);
    noticeTimer.current = setTimeout(() => setNotice(''), 2600);
  }

  function updateProject(next, track = true) {
    const current = projectRef.current;
    if (track) setHistory(state => ({ past: [...state.past.slice(-39), current], future: [] }));
    projectRef.current = next;
    setLibrary(state => ({ ...state, projects: state.projects.map(entry => entry.id === next.id ? next : entry) }));
    setDirty(true);
  }

  function undo() {
    if (!history.past.length) return;
    const current = projectRef.current;
    updateProject(history.past.at(-1), false);
    setHistory({ past: history.past.slice(0, -1), future: [current, ...history.future] });
  }

  function redo() {
    if (!history.future.length) return;
    const current = projectRef.current;
    updateProject(history.future[0], false);
    setHistory({ past: [...history.past, current], future: history.future.slice(1) });
  }

  function save() {
    try {
      localStorage.setItem(storageKey, JSON.stringify(library));
      setDirty(false);
      notify(desktop ? 'Project saved on this computer.' : 'Project saved to this browser.');
    } catch {
      notify(storageUnavailable);
    }
  }

  async function saveOutput(kind, basename, content) {
    try {
      if (!desktop) downloadOutput(kind, basename, content);
      else if (await desktop.saveFile(kind, basename, content)) notify('File saved.');
    } catch {
      notify('The file could not be saved. Check the destination and try again.');
    }
  }

  function importProject(text) {
    try {
      const entry = parseProjectFile(text);
      if (libraryRef.current.projects.some(project => project.id === entry.id)) {
        entry.id = crypto.randomUUID();
        entry.name = entry.name.slice(0, 63) + ' (copy)';
      }
      openProject(entry, true);
      notify('Project file opened.');
    } catch (error) {
      notify(error.message);
    }
  }

  async function openProjectFile() {
    if (!desktop) {
      projectFileInput.current?.click();
      return;
    }
    try {
      const text = await desktop.openProject();
      if (text !== null) importProject(text);
    } catch {
      notify('The project file could not be opened. Choose a .123hv file under 8 MB.');
    }
  }

  async function readProjectFile(event) {
    const [file] = event.currentTarget.files;
    event.currentTarget.value = '';
    if (!file) return;
    if (file.size > maxProjectFileBytes) {
      notify('Choose a project file under 8 MB.');
      return;
    }
    try { importProject(await file.text()); }
    catch { notify('The project file could not be read.'); }
  }

  function select(id) {
    setSelected(id);
    setPartEdit(null);
    if (id) {
      setInspectorMode('Object');
      viewport.current?.focus();
    }
  }

  function selectPart(partId) {
    setPartEdit(current => current?.partId === partId ? current : { itemId: selected, partId });
    setInspectorMode('Object');
  }

  function selectInViewport(id, partId) {
    if (editingParts && (id === selected || !id)) selectPart(partId);
    else select(id);
  }

  function startEditingParts() {
    setPartEdit({ itemId: selected, partId: null });
    setTool('move');
    setInspectorMode('Object');
    viewport.current?.focus();
  }

  function toggleCabinet() {
    const original = projectRef.current.items.find(entry => entry.id === selected);
    if (!original) return;
    const open = !original.open;
    updateItem(original.id, { open });
    if (open) {
      setView('3D');
      if (!editingParts) startEditingParts();
    }
  }

  function chooseTool(nextTool) {
    setTool(nextTool);
    viewport.current?.focus();
  }

  function add(type) {
    const current = projectRef.current;
    const model = catalogById[type];
    const across = type === 'island' ? 0 : Math.min(current.room.width / 2 - model.size[0] / 2, 1650);
    const modelItem = makeItem(type, { x: Math.round(across), z: Math.round(Math.min(current.room.depth / 2 - model.size[2] / 2, 1180)) });
    updateProject({ ...current, items: [...current.items, modelItem] });
    select(modelItem.id);
    setTool('move');
    notify(`${modelItem.name} added. Drag to position it.`);
  }

  function updateItem(id, changes) {
    const current = projectRef.current;
    const original = current.items.find(entry => entry.id === id);
    if (!original || Object.entries(changes).every(([key, value]) => original[key] === value)) return;
    updateProject({ ...current, items: current.items.map(entry => entry.id === id ? { ...entry, ...changes } : entry) });
  }

  function updateCabinetPart(itemId, partId, changes) {
    const original = projectRef.current.items.find(entry => entry.id === itemId);
    if (!original) return;
    const previous = original.partEdits?.[partId];
    const values = { ...partOffset(original, partId), deleted: Boolean(previous?.deleted) };
    if (values.deleted || Object.entries(changes).every(([field, value]) => values[field] === value)) return;
    updateItem(itemId, { partEdits: { ...original.partEdits, [partId]: { ...previous, ...changes } } });
  }

  function rotateSelection() {
    const model = projectRef.current.items.find(entry => entry.id === selected);
    if (model) updateItem(model.id, { rotation: normalizeRotation(model.rotation + 45) });
  }

  function updateRoom(changes) {
    const current = projectRef.current;
    updateProject({ ...current, room: { ...current.room, ...changes } });
  }

  function moveRoomElement({ kind, id }, changes) {
    const current = projectRef.current;
    if (kind === 'perimeter') {
      updateProject(resizeFromWall(current, changes));
      return;
    }
    if (kind === 'windows') {
      const { room, staged } = current;
      const windows = roomWindows(room, staged);
      if (!windows[id]) return;
      const opening = fittedWindow(room, id, { ...windows[id], ...changes });
      updateRoom({ structure: { ...roomStructure(room), windows: { ...windows, [id]: opening } } });
      return;
    }
    const structure = current.room.structure;
    const list = structure?.[kind];
    if (!list?.some(element => element.id === id)) return;
    updateRoom({ structure: { ...structure, [kind]: list.map(element => element.id === id ? { ...element, ...changes } : element) } });
  }

  function selectRoomElement(selection) {
    setRoomSelection(selection);
    if (selection) setTool('structure');
  }

  function duplicate() {
    const current = projectRef.current;
    const original = current.items.find(entry => entry.id === selected);
    if (!original) return;
    const next = makeItem(original.type, {
      ...original, id: crypto.randomUUID(),
      x: Math.min(original.x + 250, current.room.width / 2),
      z: Math.min(original.z + 250, current.room.depth / 2),
    });
    updateProject({ ...current, items: [...current.items, next] });
    select(next.id);
    setTool('move');
  }

  function focusSelection() {
    viewport.current?.frameSelection();
  }

  function remove() {
    if (!item) return;
    if (editingParts) {
      if (selectedComponent) {
        updateCabinetPart(item.id, selectedComponent.id, { deleted: true });
        selectPart(null);
      }
      return;
    }
    updateProject({ ...project, items: project.items.filter(entry => entry.id !== selected) });
    select(null);
  }

  function openProject(entry, create = false) {
    setLibrary(state => ({ active: entry.id, projects: create ? [...state.projects, entry] : state.projects }));
    setHistory({ past: [], future: [] });
    setSelected(entry.items.find(entry => entry.type === 'island')?.id ?? null);
    setPartEdit(null);
    setRoomSelection(null);
    setInspectorMode('Object');
    setView('3D');
    setTool('structure');
    setCutFilter('all');
    setSection('Room');
    setDialog(null);
    setDirty(true);
  }

  function showRoomSetup() {
    setPartEdit(null);
    setTool('structure');
    setSection('Room');
  }

  function enterKitchen() {
    setView('3D');
    setTool('select');
    setSection('Design');
  }

  function showProjectForm(create) {
    setName(create ? '' : project.name);
    setClientName(create ? '' : project.clientName ?? '');
    setDialog(create ? 'create' : 'details');
  }

  function saveProjectDetails(event) {
    event.preventDefault();
    const projectName = name.trim(), client = clientName.trim();
    if (!projectName) return;
    if (dialog === 'create') {
      openProject(emptyProject(projectName, client), true);
    } else {
      const { clientName: previousClient, ...current } = projectRef.current;
      if (projectName !== current.name || client !== (previousClient ?? '')) {
        updateProject({ ...current, name: projectName, ...(client && { clientName: client }) });
      }
      setDialog(null);
    }
  }

  function openRenderDialog() {
    setRenderError('');
    setSection('Design');
    setDialog('render');
  }

  function closeRenderDialog() {
    activeRender.current?.abort();
    setDialog(null);
  }

  async function renderImage() {
    if (activeRender.current) return;
    const controller = new AbortController();
    activeRender.current = controller;
    const [width, height] = resolution.split(' × ').map(Number);
    setRenderError('');
    setRenderProgress({ phase: 'Preparing scene', fraction: 0 });
    try {
      const camera = prepareRenderCamera(project.room, width, height, angle, view, viewport.current?.getCamera());
      const { samples, bounces } = renderPresets[quality];
      const png = await renderOnCpu(project, camera, { width, height, samples, bounces, lighting }, controller.signal, setRenderProgress);
      const url = await renderDataUrl(png);
      if (controller.signal.aborted) return;
      const image = { url, width, height, project: project.id, id: crypto.randomUUID(), lighting, angle, quality, created: Date.now() };
      setRenders(entries => [image, ...entries]);
      storeRender(image).catch(() => notify('This render is available to download for this session.'));
      setShownRender(image.id);
      setDialog(null);
      setSection('Renders');
    } catch (error) {
      if (!controller.signal.aborted) setRenderError(error.message || 'The render could not finish.');
    } finally {
      activeRender.current = null;
      setRenderProgress(null);
    }
  }

  useEffect(() => {
    function shortcuts(event) {
      if (projectsPage || dialog || event.isComposing || event.target.closest?.('input, select, textarea, [contenteditable]:not([contenteditable="false"])')) return;
      const key = event.key.toLowerCase();
      const command = event.metaKey || event.ctrlKey;
      if (command && key === 's') { event.preventDefault(); save(); return; }
      if (command && key === 'z') { event.preventDefault(); if (event.shiftKey) redo(); else undo(); return; }
      if (command && key === 'y') { event.preventDefault(); redo(); return; }
      if (roomSetup && !command && !event.altKey) {
        if (key === 'f') viewport.current?.reset();
        if (key === 'm') chooseTool('structure');
        if (key === 'h') chooseTool('pan');
        if (key === 'r' && view === '3D') chooseTool('orbit');
        if (key === 'escape') {
          viewport.current?.cancelInteraction();
          setRoomSelection(null);
        }
      }
      if (section !== 'Design' || event.altKey) return;
      if (command && key === 'c' && !event.shiftKey && item && !editingParts && window.getSelection()?.isCollapsed !== false) {
        event.preventDefault();
        if (!event.repeat) duplicate();
        return;
      }
      if (command) return;
      if (event.code === 'Space' && item && !editingParts) {
        if (event.target.closest?.('button:focus-visible, a:focus-visible')) return;
        event.preventDefault();
        if (!event.repeat) rotateSelection();
        return;
      }
      if (key === 'delete' || key === 'backspace') { event.preventDefault(); remove(); }
      if (key === 'v') chooseTool('select');
      if (key === 'm') chooseTool('move');
      if (key === 'h') chooseTool('pan');
      if (key === 'r' && view === '3D') chooseTool('orbit');
      if (key === 'f' && !event.repeat) focusSelection();
      if (key === 'escape') {
        if (editingParts) setPartEdit(null);
        else select(null);
      }
    }
    window.addEventListener('keydown', shortcuts);
    return () => window.removeEventListener('keydown', shortcuts);
  });

  return <div className={`app${projectsPage ? ' projects-app' : roomSetup ? ' room-app' : ''}`}>
    <header className="topbar">
      <button className="brand" onClick={() => setSection('Projects')} title="My projects">
        <span className="brand-symbol"><Box size={22} strokeWidth={1.75} /></span><span><strong>123 Home</strong><small>VISUALIZER</small></span>
      </button>
      {!projectsPage && <>
        <div className="project-crumb">
          <button className="project-folder" aria-label="My projects" title="My projects" onClick={() => setSection('Projects')}><Folder size={16} /></button>
          <ChevronRight size={13} />
          <button className="project-name" title="Edit project details" onClick={() => showProjectForm(false)}><span>{project.name}</span><ChevronDown size={13} /></button>
          {project.clientName && <span className="project-client" title={project.clientName}>{project.clientName}</span>}
        </div>
        <div className="header-actions">
          <div className="history-buttons"><IconButton icon={Undo2} label="Undo" disabled={!history.past.length} onClick={undo} /><IconButton icon={Redo2} label="Redo" disabled={!history.future.length} onClick={redo} /></div>
          <button className="button save-button" onClick={save}><Check size={16} />{dirty ? 'Save project' : 'Saved'}</button>
          {roomSetup
            ? <button className="button primary kitchen-entry" onClick={enterKitchen}><Box size={17} /> Kitchen &amp; Furniture <ChevronRight size={16} /></button>
            : <button className="button primary" onClick={openRenderDialog}><Camera size={17} /> Render</button>}
        </div>
      </>}
    </header>
    {projectsPage ? <Projects projects={library.projects} open={openProject} create={() => showProjectForm(true)} importFile={openProjectFile}
      exportFile={entry => saveOutput('project', `${fileSlug(entry.name)}-project`, serializeProject(entry))} /> : <>
    {kitchen && <nav className="workspace-nav" aria-label="Workspace">
      <button className="room-link" onClick={showRoomSetup}><Layers3 size={16} /> Room setup</button>
      <div className="workspace-tabs">
        {workspaceTabs.map(([key, label, Icon]) => <button key={key} className={section === key ? 'active' : ''} aria-current={section === key ? 'page' : undefined} onClick={() => setSection(key)}><Icon size={16} /><span>{label}</span></button>)}
      </div>
      <button className="help-link" onClick={() => setDialog('help')}><CircleHelp size={16} /><span>Shortcuts</span></button>
    </nav>}
    <main className={roomSetup || section === 'Design' ? 'editor' : 'workspace-page'}>
      <div className={roomSetup ? 'design-layout room-layout' : section === 'Design' ? 'design-layout' : 'design-layout hidden-layout'}>
        {kitchen && <Catalog onAdd={add} thumbnails={thumbnails} />}
        <section className="viewport">
          <Viewport ref={viewport} project={project} selected={selected} partMode={editingParts} selectedPart={selectedComponent?.id ?? null}
            view={view} tool={tool} snap={snap} roomSetup={roomSetup} roomSelection={roomSelection} onRoomSelect={setRoomSelection} onRoomTransform={moveRoomElement}
            onSelect={selectInViewport} onTransform={updateItem} onPartTransform={updateCabinetPart} onZoom={setZoom} />
          <div className="viewport-top">
            <div className="view-tag"><span></span>{view === '3D' ? 'Perspective' : 'Floor plan'}</div>
            {roomSetup && tool === 'structure' && <div className="room-drag-hint">Drag a wall, window, beam, or pillar</div>}
            <IconButton icon={Maximize} label="Fit room to viewport" className="fit-button" size={17} onClick={() => viewport.current?.reset()} />
          </div>
          <div className="tool-dock" aria-label="Viewport tools">
            {(roomSetup ? roomTools : designTools).map(([value, Icon, label]) => <IconButton key={value} icon={Icon} label={label} className={tool === value ? 'active' : ''} aria-pressed={tool === value} disabled={(view === '2D' && value === 'orbit') || (editingParts && value === 'rotate')} onClick={() => chooseTool(value)} />)}
          </div>
          {view === '3D' && <button className="view-cube" onClick={() => viewport.current?.reset()} title="Reset perspective" aria-label="Reset perspective"><span className="cube-top">TOP</span><span className="cube-left">FRONT</span><span className="cube-right">RIGHT</span></button>}
          <div className="viewport-bottom">
            <div className="view-modes" aria-label="View mode">{['2D', '3D'].map(value => <button key={value} className={view === value ? 'active' : ''} aria-pressed={view === value} onClick={() => {
              setView(value);
              if (roomSetup) setTool('structure');
              else if (value === '2D' && tool === 'orbit') setTool('select');
            }}>{value === '2D' ? <Layers3 size={15} /> : <Box size={15} />}{value}</button>)}</div>
            <div className="zoom-controls"><IconButton icon={Minus} label="Zoom out" size={16} onClick={() => viewport.current?.zoom(1 / 1.15)} /><span>{zoom}%</span><IconButton icon={Plus} label="Zoom in" size={16} onClick={() => viewport.current?.zoom(1.15)} /></div>
          </div>
        </section>
        {roomSetup ? <RoomSetup project={project} updateRoom={updateRoom} selection={roomSelection} onSelect={selectRoomElement} /> : <Inspector project={project} item={item} select={select} updateItem={updateItem} updateRoom={updateRoom} toggleStaging={staged => updateProject({ ...project, staged })} rotateSelection={rotateSelection} focusSelection={focusSelection} duplicate={duplicate} remove={remove} thumbnails={thumbnails} mode={inspectorMode} setMode={setInspectorMode} cabinet={{
          editing: editingParts, components, selected: selectedComponent, select: selectPart, update: updateCabinetPart, toggleOpen: toggleCabinet,
          toggleEditing: () => editingParts ? setPartEdit(null) : startEditingParts(),
        }} />}
      </div>
      {section === 'Renders' && <article className="output">
        <div className="output-heading"><div><h1>Renders</h1><p>{project.name}</p></div><button className="button primary" onClick={openRenderDialog}><Camera size={17} /> New render</button></div>
        {currentRender ? <div className="render-gallery">
          <div className="render-choices">{projectRenders.map((render, index) => <button key={render.id} className={currentRender.id === render.id ? 'active' : ''} onClick={() => setShownRender(render.id)}><img src={render.url} alt="" /><span>Render {projectRenders.length - index}</span></button>)}</div>
          <div className="render-preview"><img src={currentRender.url} alt={`Rendered ${project.name}`} /><div>
            <span>{currentRender.width} × {currentRender.height}{currentRender.quality && ` · ${renderPresets[currentRender.quality]?.label}`} · {currentRender.lighting} · {currentRender.angle}</span>
            <span className="render-actions"><button className="button secondary" onClick={() => saveOutput('png', `${slug}-render`, currentRender.url)}><ArrowDownToLine size={16} /> {desktop ? 'Save PNG' : 'Download PNG'}</button><IconButton icon={Trash2} label="Delete render" className="delete-button" onClick={async () => {
              try { await deleteRender(currentRender.id); setRenders(entries => entries.filter(image => image.id !== currentRender.id)); }
              catch { notify('The browser could not delete this render.'); }
            }} /></span>
          </div></div>
        </div>
          : <div className="output-empty"><Image size={34} /><h2>No renders yet</h2><p>Render your design to a PNG.</p><button className="button secondary" onClick={openRenderDialog}><Camera size={16} /> Create a render</button></div>}
      </article>}
      {section === 'Cut list' && <article className="output">
        <div className="output-heading"><div><h1>Furniture cut list</h1><p>{project.name}</p></div><button className="button primary" disabled={!visibleParts.length} onClick={() => saveOutput('csv', `${slug}-cut-list`, '\uFEFF' + cutCsv(visibleParts))}><ArrowDownToLine size={17} /> Export CSV</button></div>
        <div className="cut-summary"><div><strong>{new Set(visibleParts.map(part => part.id)).size}</strong><span>Cabinet modules</span></div><div><strong>{visibleParts.reduce((sum, part) => sum + part.quantity, 0)}</strong><span>Cut pieces</span></div><div><strong>{new Set(visibleParts.map(part => part.material)).size}</strong><span>Materials</span></div></div>
        <div className="cut-table"><div className="cut-filters"><span>Panel schedule</span><select className="select-input" aria-label="Filter cut list by module" value={cutFilter} onChange={event => setCutFilter(event.target.value)}><option value="all">All modules</option>{project.items.filter(entry => parts.some(part => part.id === entry.id)).map((entry, index) => <option key={entry.id} value={entry.id}>{index + 1}. {entry.name}</option>)}</select></div>
          <div className="table-scroll"><table><thead><tr>{['Module', 'Part', 'Qty', 'Length (mm)', 'Width (mm)', 'Thickness (mm)', 'Material'].map(label => <th key={label}>{label}</th>)}</tr></thead><tbody>
            {visibleParts.map(part => <tr key={JSON.stringify([part.id, part.part, part.length, part.width, part.thickness, part.material])}><td>{part.cabinet}</td><td>{part.part}</td><td>{part.quantity}</td><td>{part.length}</td><td>{part.width}</td><td>{part.thickness}</td><td>{part.material}</td></tr>)}
            {!visibleParts.length && <tr><td colSpan={7}>Add a cabinet in Kitchen &amp; Furniture to generate its panel dimensions.</td></tr>}
          </tbody></table></div>
        </div>
        <p className="cut-note"><Ruler size={15} /> Verify panel estimates against your joinery, edge banding, hardware, cutouts, and site measurements before fabrication.</p>
      </article>}
    </main>
    <footer className="status-bar">
      <div><span className="status-mark"></span>{kitchen && <>{project.items.length} objects <span className="status-divider"></span></>}{project.room.width} × {project.room.depth} mm</div>
      <div><button className={snap ? 'snap-on' : ''} aria-pressed={snap} onClick={() => setSnap(value => !value)}><Crosshair size={14} /> Snap {snap ? 'on' : 'off'}</button><span className="status-divider"></span><Ruler size={14} /> Millimeters</div>
    </footer>
    </>}
    {!desktop && <input type="file" accept=".123hv" ref={projectFileInput} onChange={readProjectFile} hidden />}
    {notice && <div className="toast" role="status"><Check size={16} /> {notice}</div>}
    {(dialog === 'create' || dialog === 'details') && <Modal title={dialog === 'create' ? 'New project' : 'Project details'} onClose={() => setDialog(null)}>
      <form className="modal-form" onSubmit={saveProjectDetails}>
        <label>Project name<input value={name} required maxLength={70} autoFocus onChange={event => setName(event.target.value)} /></label>
        <label><span>Client name <span className="field-optional">Optional</span></span><input value={clientName} maxLength={maxClientNameLength} onChange={event => setClientName(event.target.value)} /></label>
        <div className="modal-actions">
          <button type="button" className="button secondary" onClick={() => setDialog(null)}>Cancel</button>
          <button type="submit" className="button primary">{dialog === 'create' ? 'Create project' : 'Save details'}</button>
        </div>
      </form>
    </Modal>}
    {dialog === 'render' && <Modal title={renderProgress ? 'Rendering image' : 'Render scene'} onClose={closeRenderDialog}>
      {renderProgress ? <div className="render-progress">
        <div role="status"><span>{renderProgress.phase}</span><strong>{Math.floor(renderProgress.fraction * 100)}%</strong></div>
        <progress aria-label="Render progress" value={renderProgress.fraction} max={1} />
        <div className="modal-actions"><button className="button secondary" onClick={() => activeRender.current?.abort()}>Cancel render</button></div>
      </div> : <div className="modal-form">
        <label>Camera angle<select value={angle} onChange={event => setAngle(event.target.value)}><option>Current view</option><option>Interior</option></select></label>
        <label>Quality preset<select value={quality} onChange={event => {
          const preset = event.target.value;
          setQuality(preset);
          setResolution(renderPresets[preset].resolution);
        }}>{Object.entries(renderPresets).map(([id, preset]) => <option key={id} value={id}>{preset.label}</option>)}</select></label>
        <label>Image resolution<select value={resolution} onChange={event => setResolution(event.target.value)}>{resolutions.map(value => <option key={value}>{value}</option>)}</select></label>
        <label>Lighting<select value={lighting} onChange={event => setLighting(event.target.value)}><option>Architectural</option><option>Daylight</option><option>Soft evening</option></select></label>
        <p className="render-hint">{lighting === 'Architectural'
          ? 'Architectural lighting adds warm ceiling fixtures. Upper cabinets light the backsplash in every 3D lighting mode.'
          : 'Draft is quickest on older PCs. CPU rendering uses up to two workers.'}</p>
        {renderError && <p role="alert" className="render-error">{renderError}</p>}
        <div className="modal-actions"><button className="button secondary" onClick={closeRenderDialog}>Cancel</button><button className="button primary" onClick={renderImage}><Camera size={17} /> Create render</button></div>
      </div>}
    </Modal>}
    {dialog === 'help' && <Modal title="Viewport shortcuts" onClose={() => setDialog(null)}>
      <div className="shortcuts">{[['Select', 'V'], ['Move selected model', 'M'], ['Rotate selected model 45°', 'Space'], ['Pan', 'H'], ['Orbit', 'R'], ['Focus selection', 'F'], ['Duplicate selected model', 'Ctrl / ⌘ + C'], ['Delete selected model', 'Delete'], ['Undo', 'Ctrl / ⌘ + Z'], ['Save project', 'Ctrl / ⌘ + S']].map(([label, key]) => <div key={label}><span>{label}</span><kbd>{key}</kbd></div>)}</div><p className="modal-hint">Right-drag to orbit and scroll to zoom.</p>
    </Modal>}
  </div>;
}

createRoot(document.getElementById('root')).render(<App />);
