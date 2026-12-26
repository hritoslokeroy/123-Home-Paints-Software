import React, { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ArrowDownToLine, ArrowLeftRight, Box, Camera, Check, ChevronDown, ChevronRight,
  CircleHelp, ClipboardList, Copy, Folder, GripHorizontal, Hand, Image, Layers3, LockKeyhole, Maximize, Minus,
  MousePointer2, Move, Orbit, Paintbrush, PanelsTopLeft, Plus, Redo2, RotateCw, Ruler, Scaling, Settings2, SlidersHorizontal, Trash2, Undo2,
} from 'lucide-react';
import '@fontsource-variable/dm-sans';
import '@fontsource-variable/manrope';
import { restoreBrowserSaves, stageBrowserSave } from './browser-project-saves';
import { cabinetParts, changeCabinetPart, changeFrontAppearance, hasCabinetParts } from './cabinet-parts';
import { supportsCabinetInterior } from './cabinet-interior';
import { upperHandleOptions } from './cabinet-options';
import { adjacentPlacement, cabinetGaps, findFloorPlacement, isCabinet, moveForGap, placementRelation } from './cabinet-placement';
import { applyCabinetParameters, catalogById, copyProject, cutCsv, cutParts, cutSpecificationColumns, emptyProject, finishById, makeItem, sampleProject } from './design';
import { createThumbnails, Viewport } from './Viewport';
import { CabinetGapFields } from './ViewportCabinetTools';
import { ColorField, FinishSelect, IconButton, Modal, NumberField, sizeFields, SnapModeSelect, ViewModes } from './EditorFields';
import { CabinetMaker } from './CabinetMaker';
import { CabinetInteriorEditor } from './CabinetInteriorEditor';
import { builtGraniteType, cabinetBelowSlab, fittedGranite } from './granite-build';
import { GraniteWorkspace } from './GraniteWorkspace';
import { copyCabinetForEditing, instantiateModel, isCabinetTemplate, libraryModels, loadModelLibrary, modelLibraryKey } from './model-library';
import { ModelLibrary } from './ModelLibrary';
import { ModelSettings } from './ModelSettings';
import { Projects } from './Projects';
import { ProjectSaveControls, RecoverFiles, RecoverFilesButton } from './ProjectSaveControls';
import { RoomStructureControls } from './RoomStructureControls';
import { RoomWindowControls } from './RoomWindowControls';
import { UniversalParameters } from './UniversalParameters';
import { WallWorkspace } from './WallWorkspace';
import { maxClientNameLength, maxProjectFileBytes, parseProjectFile, serializeProject } from './project-file';
import { applyProjectChanges, commitProjectChanges, loadProjectLibrary, ProjectSaveConflict, readProjectHistory } from './project-storage';
import { fittedWindow, isWallKind, perimeterRun, perimeterWalls, resizeFromWall, roomDimensionLimits, roomStructure, roomWindows, rotateRoomWindow, sameWallGeometry } from './room-structure';
import { prepareRenderCamera } from './render/camera';
import { renderDataUrl, renderOnCpu, renderOnCycles } from './render/job';
import { cyclesPresets, renderPresets, resolutions } from './render/settings';
import { deleteProjectRenders, deleteRender, loadRenders, storeRender } from './render-storage';
import { deleteRecoveryFiles, recoveryInterval, storeRecoveryFile } from './recovery-storage';
import {
  countertopSettings, defaultWallColor, floorMaterials, graniteMaterials, wallTileLayouts, wallTileSettings, wallTileTextures,
} from './surface-options';
import { normalizeRotation } from './viewport-math';
import { cabinetActionTools, nextTransformTool } from './viewport-interactions';
import './style.css';

const PaintingStudio = lazy(() => import('./painting/PaintingStudio.jsx'));
const storageKey = '123-home-visualizer:projects:v1';
const autoSaveKey = '123-home-visualizer:autosave';
const desktop = window.visualizerDesktop;
const storageUnavailable = desktop ? 'Local project storage is unavailable.' : 'Browser storage is unavailable.';
const projectSaveError = error => error instanceof ProjectSaveConflict ? error.message : storageUnavailable;
const outputTypes = {
  project: ['123hv', 'application/json'],
  csv: ['csv', 'text/csv;charset=utf-8'],
  png: ['png', 'image/png'],
};
const workspaceTabs = [['Design', 'Kitchen & Furniture', Box], ['Renders', 'Renders', Image], ['Cut list', 'Cut list', ClipboardList]];
const selectTool = ['select', MousePointer2, 'Select (V)'];
const rotateTool = ['rotate', RotateCw, 'Rotate selection'];
const scaleTool = ['scale', Scaling, 'Scale selection'];
const navigationTools = [['pan', Hand, 'Pan (H)'], ['orbit', Orbit, 'Orbit (R)']];
const roomTools = [selectTool, ['structure', Move, 'Move room elements (M)'], rotateTool, scaleTool, ...navigationTools];
const cabinetToolKeys = { o: 'place-adjacent', k: 'finish-brush', j: 'handle-brush' };
const designTools = [selectTool, ['move', Move, 'Move (M)'], rotateTool, scaleTool, ...navigationTools,
  ['place-adjacent', ArrowLeftRight, 'Place beside cabinet (O)'], ['finish-brush', Paintbrush, 'Copy front finish (K)'], ['handle-brush', GripHorizontal, 'Copy handle (J)']];
const noGaps = [];
const noHistory = { past: [], future: [] };
const wallsLockedMessage = 'Wall geometry is locked here. Open Room setup to edit walls.';
const fileSlug = name => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'project';

function loadLegacyProjects() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (Array.isArray(saved?.projects)) return saved;
  } catch { /* A fresh project is available if storage is unavailable. */ }
  const initial = sampleProject();
  return { active: initial.id, projects: [initial] };
}

function loadAutoSave() {
  try { return localStorage.getItem(autoSaveKey) !== 'off'; }
  catch { return true; }
}

const activeProject = library => library.projects.find(entry => entry.id === library.active) ?? library.projects[0];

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

function RoomDimensions({ room, updateRoom, wallsLocked }) {
  const area = (room.width * room.depth / 1e6).toFixed(1);
  return <>
    <div className="room-info"><strong>{area} m²</strong><span>Floor area</span></div>
    <section className="inspect-section">
      <h3>Room dimensions <span>mm</span></h3>
      <fieldset className="dimension-grid room-wall-fields" disabled={wallsLocked}>{sizeFields.map(([field, label]) =>
        <NumberField key={field} label={label} value={room[field]} min={roomDimensionLimits[field][0]}
          max={roomDimensionLimits[field][1]} onChange={value => updateRoom({ [field]: value })} />)}</fieldset>
    </section>
  </>;
}

function RoomComponents({ project, updateRoom, selection, onSelect, onTransform, onRotate, onRemove, onWallEditor, wallsLocked }) {
  const { room, staged } = project;
  const structure = roomStructure(room);
  const windows = roomWindows(room, staged);
  const elements = [
    ...Object.entries(perimeterWalls).filter(([id]) => structure.perimeter[id]).map(([id, { name }]) => ({ kind: 'perimeter', id, name })),
    ...Object.keys(windows).map(id => ({ kind: 'windows', id, name: `Window · ${perimeterWalls[id].name}` })),
    ...[['partitions', 'Partition wall'], ['beams', 'Beam'], ['pillars', 'Pillar']].flatMap(([kind, name]) =>
      (structure[kind] ?? []).map(({ id }, index) => ({ kind, id, name: `${name} ${index + 1}` }))),
    ...[['floor', 'Floor'], ['ceiling', 'Ceiling']].filter(([kind]) => structure[kind]).map(([kind, name]) => ({ kind, id: kind, name })),
  ];
  const key = element => `${element.kind}:${element.id}`;
  const active = elements.find(element => element.kind === selection?.kind && element.id === selection.id);
  const wall = isWallKind(active?.kind);
  const canTransform = active && !(wallsLocked && wall);
  const turns = active?.kind === 'windows' ? 90 : 45;
  const slab = active && ['floor', 'ceiling'].includes(active.kind);

  return <>
    <section className="inspect-section">
      <h3>Room elements <span>{elements.length}</span></h3>
      <select className="select-input" aria-label="Select room element" value={active ? key(active) : ''} onChange={event => {
        const element = elements.find(entry => key(entry) === event.target.value);
        onSelect(element ? { kind: element.kind, id: element.id } : null);
      }}>
        <option value="">Select an element</option>
        {elements.map(element => <option key={key(element)} value={key(element)}>{element.name}</option>)}
      </select>
      {wallsLocked && <p className="structure-hint room-wall-lock"><LockKeyhole size={13} /> {wallsLockedMessage}</p>}
      {active && <div className="room-element-actions">
        {canTransform && <button className="button secondary" type="button" title={`Rotate ${turns}° (Space)`} aria-keyshortcuts="Space" onClick={onRotate}><RotateCw size={14} /> Rotate {turns}°</button>}
        {wall && <button className="button secondary" type="button" onClick={onWallEditor}><PanelsTopLeft size={14} /> Edit wall</button>}
        {canTransform && <IconButton icon={Trash2} label="Delete selected room element" className="delete-button" onClick={onRemove} />}
      </div>}
      {slab && <div className="wall-end-fields"><NumberField label={`${active.name} angle`} value={structure[`${active.kind}Angle`] ?? 0}
        unit="°" onChange={angle => onTransform(active, { angle })} /></div>}
    </section>
    <RoomDimensions room={room} updateRoom={updateRoom} wallsLocked={wallsLocked} />
    <RoomStructureControls room={room} updateRoom={updateRoom} selection={selection} onSelect={onSelect} onTransform={onTransform} wallsLocked={wallsLocked} />
    <RoomWindowControls key={project.id} room={room} staged={staged} updateRoom={updateRoom} selection={selection} onSelect={onSelect} />
    <RoomFinishes room={room} staged={staged} updateRoom={updateRoom} />
  </>;
}

function RoomSetup({ project, updateRoom, roomControls }) {
  return <aside className="inspector panel room-setup-panel">
    <div className="panel-heading"><div className="panel-title"><Layers3 size={19} /><h2>Room setup</h2></div></div>
    <div className="inspect-scroll">
      <RoomComponents project={project} updateRoom={updateRoom} {...roomControls} />
    </div>
  </aside>;
}

function Inspector({ project, item, select, updateItem, updateRoom, toggleStaging, rotateSelection, focusSelection, duplicate, remove, thumbnails, mode, setMode, cabinet, onAddVerticalSlab, roomControls, onBuild, gaps, onGapChange, onEditInterior }) {
  const room = project.room;
  return <aside className="inspector panel">
    <div className="panel-heading"><div className="panel-title"><Settings2 size={18} /><h2>Inspector</h2></div></div>
    <div className="inspect-tabs">
      {['Object', 'Room'].map(tab => <button className={mode === tab ? 'active' : ''} key={tab} aria-pressed={mode === tab} onClick={() => setMode(tab)}>{tab}</button>)}
    </div>
    <div className="inspect-scroll">
      {mode === 'Object' && item && <ModelSettings item={item} thumbnails={thumbnails} focusSelection={focusSelection}
        updateItem={updateItem} cabinet={cabinet} remove={remove} onAddVerticalSlab={onAddVerticalSlab} onBuild={onBuild}>
          {supportsCabinetInterior(catalogById[item.type]) && <div className="cabinet-actions">
            <button type="button" className="button secondary" onClick={() => onEditInterior(item.id)}><PanelsTopLeft size={15} /> Edit cabinet interior</button>
          </div>}
          <CabinetGapFields key={item.id} gaps={gaps} onChange={onGapChange} />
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
          </section>
          <div className="inspect-actions"><button className="button secondary" title="Duplicate (Ctrl+C)" aria-keyshortcuts="Control+C Meta+C" onClick={duplicate}><Copy size={15} /> Duplicate</button><IconButton icon={Trash2} label="Delete selected object" className="delete-button" onClick={remove} /></div>
      </ModelSettings>}
      {mode === 'Object' && !item && <div className="inspector-empty"><Box size={25} /><h3>No object selected</h3><p>Choose a model in the viewport or from the objects below.</p></div>}
      {mode === 'Object' && <section className="inspect-section object-list">
        <h3>Scene objects <span>{project.items.length}</span></h3>
        {project.items.map(object => <button className={item?.id === object.id ? 'active' : ''} key={object.id} onClick={() => select(object.id)}><Box size={13} /> {object.name}<ChevronRight size={13} /></button>)}
      </section>}
      {mode === 'Room' && <>
        <RoomComponents project={project} updateRoom={updateRoom} {...roomControls} />
        {project.staged !== undefined && <section className="inspect-section">
          <h3>Room styling</h3>
          <label className="toggle-field"><input type="checkbox" checked={project.staged} onChange={event => toggleStaging(event.target.checked)} /> Architectural accents</label>
        </section>}
      </>}
    </div>
  </aside>;
}

function App({ initialLibrary, storageFailed }) {
  const [library, setLibrary] = useState(initialLibrary);
  const libraryRef = useRef(library);
  const [savedLibrary, setSavedLibrary] = useState(library);
  const savedLibraryRef = useRef(savedLibrary);
  const saveQueue = useRef(Promise.resolve());
  const savedHistories = useRef(new Map());
  const savingProjects = useRef([]);
  const openRequest = useRef(0);
  const deletingProject = useRef(null);
  const project = activeProject(library);
  const projectRef = useRef(project);
  const [autoSave, setAutoSave] = useState(loadAutoSave);
  const autoSaveRef = useRef(autoSave);
  const recoveryTimers = useRef(new Map());
  const [recoveryTarget, setRecoveryTarget] = useState(undefined);
  const [recoveryRevision, setRecoveryRevision] = useState(0);
  const [selected, setSelected] = useState(() => project?.items.find(item => item.type === 'island')?.id ?? null);
  const [partEdit, setPartEdit] = useState(null);
  const [roomSelection, setRoomSelection] = useState(null);
  const [inspectorMode, setInspectorMode] = useState('Object');
  const [view, setView] = useState('3D');
  const [wireframe, setWireframe] = useState(true);
  const [tool, setTool] = useState('select');
  const [brushSample, setBrushSample] = useState(null);
  const [snap, setSnap] = useState('hard');
  const [zoom, setZoom] = useState(100);
  const [section, setSection] = useState('Projects');
  const [interiorEditor, setInteriorEditor] = useState(null);
  const [interiorPrompt, setInteriorPrompt] = useState(null);
  const interiorHit = useRef(null);
  const interiorPopup = useRef(null);
  const interiorTimer = useRef(null);
  const [wallReturn, setWallReturn] = useState('Room');
  const [paintingOpen, setPaintingOpen] = useState(null);
  const histories = useRef(new Map());
  const [dialog, setDialog] = useState(null);
  const [projectDeletion, setProjectDeletion] = useState(null);
  const [name, setName] = useState('');
  const [clientName, setClientName] = useState('');
  const [thumbnails, setThumbnails] = useState({});
  const [renders, setRenders] = useState([]);
  const [shownRender, setShownRender] = useState(null);
  const [device, setDevice] = useState('cpu');
  const [devices, setDevices] = useState(null);
  const [quality, setQuality] = useState('balanced');
  const [resolution, setResolution] = useState(renderPresets.balanced.resolution);
  const [lighting, setLighting] = useState('Architectural');
  const [angle, setAngle] = useState('Current view');
  const [renderProgress, setRenderProgress] = useState(null);
  const [renderError, setRenderError] = useState('');
  const [notice, setNotice] = useState(storageFailed ? storageUnavailable : '');
  const [cutFilter, setCutFilter] = useState('all');
  const [modelLibrary, setModelLibrary] = useState(loadModelLibrary);
  const modelLibraryRef = useRef(modelLibrary);
  const [catalogLocation, setCatalogLocation] = useState(null);
  const [maker, setMaker] = useState(null);
  const makerDraft = useRef(null);
  const viewport = useRef(null);
  const activeRender = useRef(null);
  const projectFileInput = useRef(null);
  const noticeTimer = useRef(null);
  const projectsPage = section === 'Projects';
  const history = histories.current.get(project?.id) ?? noHistory;
  const savedProjects = useMemo(() => new Map(savedLibrary.projects.map(entry => [entry.id, entry])), [savedLibrary.projects]);
  const dirty = savedProjects.get(project?.id) !== project
    || (histories.current.has(project?.id) && history.version !== savedLibrary.historyVersions.get(project.id));
  const roomSetup = section === 'Room';
  const drawingOpen = section === 'Wall' || section === 'Build' || section === 'Interior';
  const kitchen = !projectsPage && !roomSetup;
  const items = project?.items;
  const item = items?.find(entry => entry.id === selected);
  const slab = useMemo(() => item && fittedGranite(items, catalogById).covers.get(item.id), [item, items]);
  const components = useMemo(() => item ? cabinetParts(cabinetBelowSlab(item, slab), catalogById[item.type])
    .filter(part => !slab || part.id !== 'countertop') : [], [item, slab]);
  const editingParts = Boolean(item && partEdit?.itemId === item.id);
  const selectedComponent = editingParts ? components.find(part => part.id === partEdit.partId) : undefined;
  const cabinetAction = cabinetActionTools.includes(tool);
  const gaps = useMemo(() => section === 'Design' && item && !editingParts ? cabinetGaps(item, project) : noGaps, [item, project, section, editingParts]);
  const parts = useMemo(() => cutParts(items ?? []), [items]);
  const visibleParts = cutFilter === 'all' ? parts : parts.filter(part => part.id === cutFilter);
  const fabricationColumns = cutSpecificationColumns(visibleParts);
  const projectRenders = renders.filter(render => render.project === project?.id);
  const currentRender = projectRenders.find(render => render.id === shownRender) ?? projectRenders[0];
  const slug = fileSlug(project?.name ?? '');
  const { availableModels, removedModels } = useMemo(() => {
    const removed = new Set(modelLibrary.removed);
    const all = libraryModels(modelLibrary);
    return { availableModels: all.filter(entry => !removed.has(entry.id)), removedModels: all.filter(entry => removed.has(entry.id)) };
  }, [modelLibrary]);

  useEffect(() => {
    if (!kitchen) return;
    const missing = availableModels.filter(entry => !thumbnails[entry.id]);
    if (!missing.length) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const previews = await createThumbnails(missing);
        if (!cancelled) setThumbnails(existing => ({ ...existing, ...previews }));
      }
      catch { /* The catalog keeps its icons when WebGL is unavailable. */ }
    }, 100);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [kitchen, availableModels, thumbnails]);
  useEffect(() => () => activeRender.current?.abort(), []);
  useEffect(() => {
    if (!desktop || dialog !== 'render') return;
    let active = true;
    setDevices(null);
    desktop.cyclesDevices().then(info => {
      if (active) {
        setDevices(info);
        if (!info.gpu) setDevice('cpu');
      }
    }, () => {
      // A broken display driver can prevent probing even if CPU rendering works.
      if (active) {
        setDevices({ unavailable: true });
        setDevice('cpu');
      }
    });
    return () => { active = false; };
  }, [dialog]);
  useEffect(() => {
    interiorHit.current = null;
    setInteriorPrompt(null);
    return keepInteriorPrompt;
  }, [section, view, tool, project?.id, items]);
  useEffect(() => {
    if (section === 'Interior' && (!item || item.id !== interiorEditor?.id)) {
      setInteriorEditor(null);
      setSection('Design');
    }
  }, [section, item, interiorEditor]);

  useEffect(() => {
    if (cabinetAction && (section !== 'Design' || (tool === 'place-adjacent' && !isCabinet(item)))) {
      setTool('select');
      setBrushSample(null);
    }
  }, [cabinetAction, section, tool, item]);

  useEffect(() => {
    function flushAutosave() {
      return autoSaveProjects().catch(error => { notify(projectSaveError(error)); throw error; });
    }
    function saveBeforeHide(event) {
      if (!desktop && autoSaveRef.current && !storageFailed && event.type === 'pagehide') preserveBrowserSaves();
      if (event.type === 'pagehide' || document.hidden) flushAutosave().catch(() => {});
    }
    const unregisterClose = desktop?.onBeforeClose?.(flushAutosave);
    document.addEventListener('visibilitychange', saveBeforeHide);
    window.addEventListener('pagehide', saveBeforeHide);
    let active = true;
    loadRenders().then(images => {
      if (active) setRenders(existing => {
        const projectIds = new Set(libraryRef.current.projects.map(entry => entry.id));
        return [...existing, ...images.filter(image => projectIds.has(image.project) && !existing.some(entry => entry.id === image.id))];
      });
    }).catch(() => {});
    return () => {
      active = false;
      unregisterClose?.();
      document.removeEventListener('visibilitychange', saveBeforeHide);
      window.removeEventListener('pagehide', saveBeforeHide);
      for (const pending of recoveryTimers.current.values()) clearInterval(pending.timer);
      recoveryTimers.current.clear();
    };
  }, []);

  useEffect(() => {
    if (cutFilter !== 'all' && !items?.some(entry => entry.id === cutFilter)) setCutFilter('all');
  }, [cutFilter, items]);

  useEffect(() => {
    const changed = library.active !== savedLibrary.active
      || library.projects.some(entry => projectChanged(entry, savedProjects, savedLibrary.historyVersions));
    if (!autoSave || !changed) return;
    const persist = () => autoSaveProjects().catch(error => notify(projectSaveError(error)));
    const timeout = setTimeout(persist, 850);
    return () => clearTimeout(timeout);
  }, [library, savedLibrary, savedProjects, autoSave]);

  function notify(message) {
    clearTimeout(noticeTimer.current);
    setNotice(message);
    noticeTimer.current = setTimeout(() => setNotice(''), 2600);
  }

  function persistLibrary(next) {
    try { localStorage.setItem(modelLibraryKey, JSON.stringify(next)); }
    catch { return false; }
    modelLibraryRef.current = next;
    setModelLibrary(next);
    return true;
  }

  function setModelRemoved(entry, removed) {
    const state = modelLibraryRef.current;
    const ids = new Set(state.removed);
    if (removed) ids.add(entry.id);
    else ids.delete(entry.id);
    if (persistLibrary({ ...state, removed: [...ids] })) notify(`${entry.name} ${removed ? 'removed from' : 'restored to'} the model library.`);
    else notify('The model library could not be saved on this computer.');
  }

  function makeCabinet() {
    const source = catalogById[item?.type];
    const present = hasCabinetParts(source)
      ? { item: copyCabinetForEditing(item), category: source.category, baseSection: source.baseSection ?? 'FULL' }
      : null;
    setMaker(makerDraft.current ?? { present, past: [], future: [] });
  }

  function saveCabinet(preset) {
    const state = modelLibraryRef.current;
    if (!persistLibrary({ ...state, custom: [preset, ...state.custom] })) return false;
    setCatalogLocation({ category: preset.category, baseSection: preset.baseSection });
    makerDraft.current = null;
    setMaker(null);
    notify(`${preset.item.name} saved to the model library.`);
    return true;
  }

  function updateLibrary(next) {
    libraryRef.current = next;
    projectRef.current = activeProject(next);
    setLibrary(next);
  }

  function enqueueSave(operation) {
    const job = saveQueue.current.then(operation);
    saveQueue.current = job.catch(() => {});
    return job;
  }

  async function persistProjects(changeSet) {
    if (storageFailed) throw new Error(storageUnavailable);
    const saved = savedLibraryRef.current;
    const ids = changeSet.remove ? [changeSet.remove] : (changeSet.changes ?? []).map(({ project }) => project.id);
    const savedIds = new Set(saved.projects.map(project => project.id));
    const expected = ids.map(id => ({ id, exists: savedIds.has(id), version: saved.historyVersions.get(id) }));
    if (!desktop) savingProjects.current = changeSet.changes ?? [];
    try { await commitProjectChanges(changeSet, expected); }
    finally { savingProjects.current = []; }
    const next = applyProjectChanges(saved, changeSet);
    if (!desktop) {
      for (const { project, history } of changeSet.changes ?? []) savedHistories.current.set(project.id, history);
      if (changeSet.remove) savedHistories.current.delete(changeSet.remove);
    }
    savedLibraryRef.current = next;
    setSavedLibrary(next);
  }

  function projectChanged(entry, savedProjects, versions) {
    const history = histories.current.get(entry.id);
    return savedProjects.get(entry.id) !== entry || (history && history.version !== versions.get(entry.id));
  }

  function captureProject(project) {
    const { past, future, version } = histories.current.get(project.id) ?? noHistory;
    return { project, history: { past: [...past], future: [...future], version } };
  }

  function preserveBrowserSaves() {
    const current = libraryRef.current, saved = savedLibraryRef.current;
    const projectsById = new Map(saved.projects.map(project => [project.id, project]));
    for (const project of current.projects) {
      if (project.id === deletingProject.current) continue;
      if (!projectChanged(project, projectsById, saved.historyVersions)) continue;
      const previous = projectsById.get(project.id);
      const bases = [previous && { project: previous, history: savedHistories.current.get(project.id) ?? noHistory }];
      const writing = savingProjects.current.find(record => record.project.id === project.id);
      if (writing) bases.push(writing);
      try { stageBrowserSave(captureProject(project), bases, current.active === project.id); }
      catch { /* The browser may run out of space while closing. */ }
    }
  }

  function autoSaveProjects() {
    return enqueueSave(async () => {
      if (!autoSaveRef.current) return;
      const current = libraryRef.current, saved = savedLibraryRef.current;
      const projectsById = new Map(saved.projects.map(project => [project.id, project]));
      const changes = current.projects.filter(project => projectChanged(project, projectsById, saved.historyVersions)).map(captureProject);
      if (changes.length || current.active !== saved.active) {
        await persistProjects({ active: current.active, changes });
      }
    });
  }

  function toggleAutoSave() {
    const enabled = !autoSaveRef.current;
    autoSaveRef.current = enabled;
    setAutoSave(enabled);
    try { localStorage.setItem(autoSaveKey, enabled ? 'on' : 'off'); }
    catch { notify('AutoSave changed for this session. The preference could not be saved.'); }
  }

  function startRecovery(projectId) {
    if (recoveryTimers.current.has(projectId)) return;
    const slot = { written: null, pending: null };
    slot.timer = setInterval(() => {
      const { active, projects } = libraryRef.current;
      const current = projects.find(entry => entry.id === projectId);
      if (!current || slot.pending || (active !== projectId && current === slot.written)) return;
      slot.pending = storeRecoveryFile(current).then(() => {
        slot.written = current;
        setRecoveryRevision(value => value + 1);
      }).catch(() => notify('The recovery file could not be saved.')).finally(() => { slot.pending = null; });
    }, recoveryInterval);
    recoveryTimers.current.set(projectId, slot);
  }

  async function removeProjectRecovery(projectId) {
    const slot = recoveryTimers.current.get(projectId);
    if (slot) {
      clearInterval(slot.timer);
      recoveryTimers.current.delete(projectId);
      await slot.pending;
    }
    await deleteRecoveryFiles(projectId);
    setRecoveryRevision(value => value + 1);
  }

  async function duplicateProject(project) {
    try {
      return await enqueueSave(async () => {
        const copy = copyProject(project, libraryRef.current.projects);
        await persistProjects({ changes: [captureProject(copy)] });
        const current = libraryRef.current;
        updateLibrary({ ...current, projects: [...current.projects, copy] });
        notify(`Created ${copy.name}.`);
        return copy;
      });
    }
    catch (error) {
      notify(projectSaveError(error));
      return null;
    }
  }

  async function deleteProject() {
    const { id, name } = projectDeletion;
    if (deletingProject.current) return;
    deletingProject.current = id;
    setProjectDeletion({ id, name, busy: true });
    try {
      await enqueueSave(async () => {
        await persistProjects({ remove: id });
        const current = libraryRef.current;
        const projects = current.projects.filter(entry => entry.id !== id);
        updateLibrary({ active: current.active === id ? projects[0]?.id ?? null : current.active, projects });
        histories.current.delete(id);
        if (current.active === id) setShownRender(null);
      });
    }
    catch (error) {
      setProjectDeletion({ id, name, error: projectSaveError(error) });
      return;
    } finally {
      deletingProject.current = null;
    }
    setProjectDeletion(null);
    setRenders(entries => entries.filter(image => image.project !== id));
    notify(`Deleted ${name}.`);
    deleteProjectRenders(id).catch(() => notify('Project deleted. Its saved renders could not be removed.'));
    removeProjectRecovery(id).catch(() => notify('Project deleted. Its recovery files could not be removed.'));
  }

  function replaceWorkingProject(next) {
    const current = libraryRef.current;
    updateLibrary({ ...current, projects: current.projects.map(entry => entry.id === next.id ? next : entry) });
  }

  function updateProject(next) {
    const current = projectRef.current;
    if (!roomSetup && !sameWallGeometry(current.room, next.room)) {
      notify(wallsLockedMessage);
      return false;
    }
    const stack = histories.current.get(current.id) ?? { past: [], future: [] };
    stack.past.push(current);
    stack.future.length = 0;
    stack.version = crypto.randomUUID();
    histories.current.set(current.id, stack);
    replaceWorkingProject(next);
    return true;
  }

  function applyUniversalParameters(parameters) {
    const current = projectRef.current;
    viewport.current?.cancelInteraction();
    updateProject({ ...current, cabinetParameters: parameters, items: current.items.map(item => applyCabinetParameters(item, parameters)) });
    setDialog(null);
    notify('Universal parameters applied.');
  }

  function moveInHistory(from, to) {
    const current = projectRef.current;
    const stack = histories.current.get(current?.id);
    const next = stack?.[from].at(-1);
    if (!next) return;
    viewport.current?.cancelInteraction();
    if (!roomSetup && !sameWallGeometry(current.room, next.room)) {
      setRoomSelection(null);
      showRoomSetup();
    }
    stack[from].pop();
    stack[to].push(current);
    stack.version = crypto.randomUUID();
    replaceWorkingProject(next);
  }

  const undo = () => moveInHistory('past', 'future');
  const redo = () => moveInHistory('future', 'past');

  async function save() {
    const current = projectRef.current;
    if (!current) return;
    const record = captureProject(current);
    try {
      await enqueueSave(() => persistProjects({ active: current.id, changes: [record] }));
      notify(desktop ? 'Project saved on this computer.' : 'Project saved to this browser.');
    } catch (error) {
      notify(projectSaveError(error));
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
    setRoomSelection(null);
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

  function toggleCabinetDoors() {
    const current = projectRef.current;
    if (roomSelection) return;
    const targets = current.items.filter(entry => (!selected || entry.id === selected) && isCabinet(entry));
    if (!targets.length) return;
    const ids = new Set(targets.map(entry => entry.id));
    const open = targets.some(entry => !entry.open);
    viewport.current?.cancelInteraction();
    updateProject({ ...current, items: current.items.map(entry => ids.has(entry.id) && Boolean(entry.open) !== open ? { ...entry, open } : entry) });
  }

  function keepInteriorPrompt() {
    clearTimeout(interiorTimer.current);
    interiorTimer.current = null;
  }

  function expireInteriorPrompt() {
    if (!interiorHit.current || interiorTimer.current !== null || interiorPopup.current?.matches(':hover, :focus-visible')) return;
    interiorTimer.current = setTimeout(() => {
      interiorTimer.current = null;
      interiorHit.current = null;
      setInteriorPrompt(null);
    }, 350);
  }

  function hoverCabinetInterior(id, point, event) {
    const cabinet = projectRef.current.items.find(entry => entry.id === id);
    if (!event || !supportsCabinetInterior(catalogById[cabinet?.type])) {
      expireInteriorPrompt();
      return;
    }
    keepInteriorPrompt();
    const previous = interiorHit.current;
    interiorHit.current = { id, point };
    if (previous?.id === id) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const left = Math.max(8, Math.min(bounds.width - 202, event.clientX - bounds.left + 12));
    const top = Math.max(8, Math.min(bounds.height - 45, event.clientY - bounds.top + 12));
    setInteriorPrompt({ id, left, top });
  }

  function openCabinetInterior(id, point) {
    const cabinet = projectRef.current.items.find(entry => entry.id === id);
    if (!supportsCabinetInterior(catalogById[cabinet?.type])) return;
    viewport.current?.cancelInteraction();
    select(id);
    setTool('select');
    setInteriorEditor({ id, point, partId: !point && selected === id ? selectedComponent?.id : undefined });
    setSection('Interior');
  }

  function chooseTool(nextTool) {
    if (nextTool === 'place-adjacent' && !isCabinet(item)) {
      notify('Select the cabinet you want to place.');
      return;
    }
    const nextCabinetAction = cabinetActionTools.includes(nextTool);
    if (cabinetAction || nextCabinetAction) setBrushSample(null);
    if (nextCabinetAction) {
      if (nextTool === 'place-adjacent') setPartEdit(null);
      if (tool === nextTool) nextTool = 'select';
    }
    setTool(nextTool);
    viewport.current?.focus();
  }

  function add(entry, overrides = {}) {
    const model = applyCabinetParameters(instantiateModel(entry, overrides), projectRef.current.cabinetParameters);
    addToFloor(model);
  }

  function addToFloor(model) {
    const current = projectRef.current;
    const position = findFloorPlacement(model, current);
    if (!position) {
      notify(`No clear floor space fits ${model.name}.`);
      return;
    }
    const placed = { ...model, ...position };
    updateProject({ ...current, items: [...current.items, placed] });
    select(placed.id);
    setTool('move');
    notify(`${placed.name} added. Drag to position it.`);
  }

  function addVerticalSlab(cabinet) {
    const slab = catalogById['vertical-granite-slab'];
    const { material } = countertopSettings(cabinet);
    add(slab, { granite: Object.hasOwn(graniteMaterials, material) ? material : slab.granite });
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
    const update = changeCabinetPart(original, partId, changes);
    if (update) updateItem(itemId, update);
  }

  function editCabinetGap(side, value) {
    if (!Number.isFinite(value) || value < 0) {
      notify('Enter a gap of 0 mm or more.');
      return;
    }
    const current = projectRef.current;
    const source = current.items.find(entry => entry.id === selected);
    if (!isCabinet(source)) return;
    const changes = moveForGap(source, cabinetGaps(source, current), side, value);
    if (changes) updateItem(source.id, changes);
    else notify('This gap would move the cabinet through a nearby surface or beyond its placement range.');
  }

  function placeCabinetBeside(targetId, side) {
    const { items } = projectRef.current;
    const source = items.find(entry => entry.id === selected);
    const target = items.find(entry => entry.id === targetId);
    const changes = adjacentPlacement(source, target, side);
    if (!changes) {
      notify(side === 'below' ? 'There isn’t enough space below this cabinet.' : 'That position is outside the cabinet placement range.');
      return;
    }
    updateItem(source.id, changes);
    chooseTool('select');
    notify(`Cabinet placed ${placementRelation(side, target.name)}.`);
  }

  function applyFrontBrush(id, frontId) {
    const item = projectRef.current.items.find(entry => entry.id === id);
    if (!isCabinet(item)) return;
    const front = cabinetParts(item, catalogById[item.type]).find(part => part.id === frontId && part.style === 'slab');
    if (!front) return;
    const field = tool === 'finish-brush' ? 'externalFinish' : 'handle';
    if (!brushSample) {
      if (front[field]) setBrushSample(front[field]);
      else notify('Choose a front with a handle to copy.');
      return;
    }
    const changes = changeFrontAppearance(item, front, field, brushSample);
    if (changes) updateItem(id, changes);
  }

  function rotateSelection() {
    const { room, staged } = projectRef.current;
    if (roomSelection) {
      const { kind, id } = roomSelection;
      if (kind === 'windows') {
        const opening = roomWindows(room, staged)[id];
        if (opening) {
          const rotated = rotateRoomWindow(room, id, opening);
          if (rotated !== opening) moveRoomElement(roomSelection, rotated);
        }
        return;
      }
      const structure = roomStructure(room);
      const angle = kind === 'perimeter' ? perimeterRun(room, id).angle : structure[`${kind}Angle`]
        ?? structure[kind]?.find?.(entry => entry.id === id)?.angle ?? 0;
      moveRoomElement(roomSelection, { angle: normalizeRotation(angle + 45) });
      return;
    }
    if (roomSetup) return;
    const model = projectRef.current.items.find(entry => entry.id === selected);
    if (editingParts) {
      if (selectedComponent) updateCabinetPart(model.id, selectedComponent.id, { rotation: normalizeRotation((model.partEdits?.[selectedComponent.id]?.rotation ?? 0) + 45) });
    } else if (model) updateItem(model.id, { rotation: normalizeRotation(model.rotation + 45) });
  }

  function updateRoom(changes) {
    const current = projectRef.current;
    updateProject({ ...current, room: { ...current.room, ...changes } });
  }

  function moveRoomElement({ kind, id }, changes) {
    if (!roomSetup && isWallKind(kind)) {
      notify(wallsLockedMessage);
      return;
    }
    const current = projectRef.current;
    const { room, staged } = current;
    const structure = roomStructure(room);
    if (kind === 'perimeter') {
      if (!structure.perimeter[id]) return;
      if (changes.dimension) {
        updateProject(resizeFromWall(current, changes));
        return;
      }
      const wall = structure.wallRuns?.[id] ?? {};
      const pivot = changes.angle !== undefined ? { pivot: wall.pivot ?? perimeterRun(room, id).center } : {};
      updateRoom({ structure: { ...structure, wallRuns: { ...structure.wallRuns, [id]: { ...wall, ...pivot, ...changes } } } });
      return;
    }
    if (kind === 'windows') {
      const windows = roomWindows(room, staged);
      if (!windows[id]) return;
      const opening = fittedWindow(room, id, { ...windows[id], ...changes });
      updateRoom({ structure: { ...structure, windows: { ...windows, [id]: opening } } });
      return;
    }
    if (kind === 'floor' || kind === 'ceiling') {
      if (structure[kind]) updateRoom({ structure: { ...structure, [`${kind}Angle`]: changes.angle } });
      return;
    }
    const list = structure[kind];
    if (!list?.some(element => element.id === id)) return;
    updateRoom({ structure: { ...structure, [kind]: list.map(element => element.id === id ? { ...element, ...changes } : element) } });
  }

  function selectRoomElement(selection) {
    setRoomSelection(selection);
    if (selection) {
      setSelected(null);
      setPartEdit(null);
      setInspectorMode('Room');
    }
  }

  function duplicate() {
    const original = projectRef.current.items.find(entry => entry.id === selected);
    if (original) addToFloor({ ...original, id: crypto.randomUUID() });
  }

  function focusSelection() {
    viewport.current?.frameSelection();
  }

  function remove() {
    if (roomSelection) {
      const { kind, id } = roomSelection;
      if (!roomSetup && isWallKind(kind)) {
        notify(wallsLockedMessage);
        return;
      }
      const { room, staged } = projectRef.current;
      const structure = roomStructure(room);
      const changes = { structure };
      if (kind === 'perimeter') structure.perimeter[id] = false;
      else if (kind === 'floor' || kind === 'ceiling') structure[kind] = false;
      else if (kind === 'windows') {
        structure.windows = { ...roomWindows(room, staged) };
        delete structure.windows[id];
      } else {
        structure[kind] = structure[kind].filter(entry => entry.id !== id);
        if (kind === 'partitions' && room.wallFinishes?.[id]) {
          changes.wallFinishes = { ...room.wallFinishes };
          delete changes.wallFinishes[id];
        }
      }
      updateRoom(changes);
      setRoomSelection(null);
      return;
    }
    if (roomSetup) return;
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

  async function openProject(entry, create = false) {
    const request = ++openRequest.current;
    const version = savedLibraryRef.current.historyVersions.get(entry.id);
    if (!create && version && !histories.current.has(entry.id)) {
      try {
        const history = await readProjectHistory(entry.id, version);
        if (request !== openRequest.current) return;
        histories.current.set(entry.id, history);
        if (!desktop) savedHistories.current.set(entry.id, captureProject(entry).history);
      } catch (error) {
        if (request === openRequest.current) notify(error.message);
        return;
      }
    }
    const current = libraryRef.current;
    if (!create && !current.projects.some(project => project.id === entry.id)) return;
    updateLibrary({ active: entry.id, projects: create ? [...current.projects, entry] : current.projects });
    startRecovery(entry.id);
    setSelected(entry.items.find(entry => entry.type === 'island')?.id ?? null);
    setPartEdit(null);
    setRoomSelection(null);
    setInspectorMode('Object');
    setView('3D');
    setTool('select');
    setCutFilter('all');
    setSection('Room');
    setDialog(null);
  }

  function showRoomSetup() {
    setPartEdit(null);
    setTool('select');
    setSection('Room');
  }

  function enterKitchen() {
    viewport.current?.cancelInteraction();
    setView('3D');
    setTool('select');
    setInspectorMode(roomSelection ? 'Room' : 'Object');
    setSection('Design');
  }

  function openWallEditor() {
    setWallReturn(section);
    setSection('Wall');
  }

  function applyWallFinish(id, finish) {
    const { room } = projectRef.current;
    updateRoom({ wallFinishes: { ...room.wallFinishes, [id]: finish } });
    selectRoomElement({ kind: Object.hasOwn(perimeterWalls, id) ? 'perimeter' : 'partitions', id });
    setSection(wallReturn);
    notify('Wall tiles updated.');
  }

  function generateGranite(pieces) {
    const current = projectRef.current;
    const slabs = pieces.map(piece => makeItem(builtGraniteType, piece));
    updateProject({ ...current, items: [...current.items.filter(model => model.type !== builtGraniteType), ...slabs] });
    select(slabs[0].id);
    setView('3D');
    setTool('select');
    setSection('Design');
    notify(slabs.length === 1 ? 'Granite slab generated.' : `${slabs.length} granite slabs generated.`);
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
      const { samples, bounces } = (desktop ? cyclesPresets : renderPresets)[quality];
      const settings = { width, height, samples, bounces, lighting };
      const requested = devices?.gpu ? device : 'cpu';
      const result = desktop
        ? await renderOnCycles(desktop, project, camera, settings, requested, controller.signal, setRenderProgress)
        : { png: await renderOnCpu(project, camera, settings, controller.signal, setRenderProgress) };
      const engine = desktop ? (result.mode === 'hybrid' ? 'Cycles CPU + GPU' : 'Cycles CPU') : undefined;
      const url = await renderDataUrl(result.png);
      if (controller.signal.aborted) return;
      const image = { url, width, height, engine, project: project.id, id: crypto.randomUUID(), lighting, angle, quality, created: Date.now() };
      setRenders(entries => [image, ...entries]);
      storeRender(image).catch(() => notify('This render is available to download for this session.'));
      setShownRender(image.id);
      setDialog(null);
      setSection('Renders');
      if (requested === 'hybrid' && result.mode === 'cpu') {
        notify('The GPU was unavailable. Cycles finished this render on the CPU.');
        setDevice('cpu');
      }
    } catch (error) {
      if (!controller.signal.aborted) setRenderError(error.message || 'The render could not finish.');
    } finally {
      activeRender.current = null;
      setRenderProgress(null);
    }
  }

  useEffect(() => {
    function shortcuts(event) {
      if (paintingOpen || maker || projectsPage || dialog || recoveryTarget !== undefined || event.isComposing || event.target.closest?.('dialog')) return;
      const key = event.key.toLowerCase();
      const command = event.metaKey || event.ctrlKey;
      if (command && key === 's') {
        event.preventDefault();
        if (event.target.matches?.('input[type="number"]')) event.target.blur();
        save();
        return;
      }
      if ((drawingOpen && section !== 'Interior') || event.target.closest?.('input, select, textarea, [contenteditable]:not([contenteditable="false"])')) return;
      if (command && key === 'z') { event.preventDefault(); if (event.shiftKey) redo(); else undo(); return; }
      if (command && key === 'y') { event.preventDefault(); redo(); return; }
      if ((!roomSetup && section !== 'Design') || event.altKey) return;
      if (command && key === 'i' && !event.shiftKey && section === 'Design') {
        event.preventDefault();
        if (!event.repeat) toggleCabinetDoors();
        return;
      }
      if (command && key === 'c' && !event.shiftKey && !roomSetup && item && !editingParts && window.getSelection()?.isCollapsed !== false) {
        event.preventDefault();
        if (!event.repeat) duplicate();
        return;
      }
      if (command) return;
      if (key === 't') {
        if (!event.repeat) chooseTool(nextTransformTool(tool, roomSetup ? 'structure' : 'move'));
        return;
      }
      if (section === 'Design' && Object.hasOwn(cabinetToolKeys, key)) {
        if (!event.repeat) chooseTool(cabinetToolKeys[key]);
        return;
      }
      if (event.code === 'Space' && (roomSelection || (!roomSetup && (editingParts ? selectedComponent : item)))) {
        if (event.target.closest?.('button:focus-visible, a:focus-visible')) return;
        event.preventDefault();
        if (!event.repeat) rotateSelection();
        return;
      }
      if (key === 'delete' || key === 'backspace') { event.preventDefault(); remove(); }
      if (key === 'v') chooseTool('select');
      if (key === 'm') chooseTool(roomSetup ? 'structure' : 'move');
      if (key === 'h') chooseTool('pan');
      if (key === 'r' && view === '3D') chooseTool('orbit');
      if (key === 'f' && !event.repeat) {
        if (roomSetup && !roomSelection) viewport.current?.reset();
        else focusSelection();
      }
      if (key === 'escape') {
        viewport.current?.cancelInteraction();
        if (cabinetAction) chooseTool('select');
        else if (roomSetup) setRoomSelection(null);
        else if (editingParts) setPartEdit(null);
        else select(null);
      }
    }
    window.addEventListener('keydown', shortcuts);
    return () => window.removeEventListener('keydown', shortcuts);
  });

  function toggleWireframe() {
    setWireframe(enabled => !enabled);
  }

  if (maker) return <CabinetMaker initial={maker} models={availableModels.filter(isCabinetTemplate)} thumbnails={thumbnails} snap={snap}
    onSnapChange={setSnap} wireframe={wireframe} onWireframe={toggleWireframe} parameters={project.cabinetParameters}
    onBack={draft => { makerDraft.current = draft; setMaker(null); }} onSave={saveCabinet} />;

  const saveControls = <ProjectSaveControls dirty={dirty} autoSave={autoSave} onSave={save} onToggle={toggleAutoSave}
    onRecover={() => setRecoveryTarget(project.id)} />;
  const paintingButton = <button type="button" className="button secondary paint-entry" aria-label="Painting" onClick={() => setPaintingOpen(true)}>
    <Paintbrush size={16} /><span>Painting</span>
  </button>;
  const wallEditorButton = <button type="button" className="button secondary wall-editor-button" aria-label="Wall editor"
    onClick={openWallEditor}><PanelsTopLeft size={15} /><span>Wall editor</span></button>;
  const openBuild = () => setSection('Build');
  const brushName = tool === 'finish-brush' ? finishById[brushSample]?.name : upperHandleOptions[brushSample]?.name;
  const cabinetHint = tool === 'place-adjacent' ? 'Point to another cabinet and choose a side.'
    : brushName ? `${brushName} · Click fronts to apply.` : tool === 'finish-brush' ? 'Click a front to copy its finish.' : 'Click a front or handle to copy the handle.';
  const roomControls = { selection: roomSelection, wallsLocked: !roomSetup, onSelect: selectRoomElement, onTransform: moveRoomElement,
    onRotate: rotateSelection, onRemove: remove, onWallEditor: openWallEditor };

  return <>
  {!paintingOpen && section === 'Wall' && <WallWorkspace project={project} selection={roomSelection}
    saveControls={saveControls} backLabel={wallReturn === 'Room' ? 'Back to room setup' : 'Back to kitchen'}
    onBack={() => setSection(wallReturn)} onApply={applyWallFinish} />}
  {!paintingOpen && section === 'Build' && <GraniteWorkspace project={project} item={item} snap={snap}
    saveControls={saveControls} onBack={() => setSection('Design')} onGenerate={generateGranite} />}
  {!paintingOpen && section === 'Interior' && item && item.id === interiorEditor?.id && <CabinetInteriorEditor key={item.id}
    item={cabinetBelowSlab(item, slab)} snap={snap} saveControls={saveControls}
    initialPoint={interiorEditor.point} initialPartId={interiorEditor.partId}
    onBack={() => { setInteriorEditor(null); setSection('Design'); }} onUpdate={changes => updateItem(item.id, changes)}
    onUndo={undo} onRedo={redo} canUndo={history.past.length > 0} canRedo={history.future.length > 0} />}
  {!paintingOpen && !drawingOpen && <div className={`app${projectsPage ? ' projects-app' : roomSetup ? ' room-app' : section === 'Design' ? ' design-app' : ''}`}>
    <header className="topbar">
      <button className="brand" onClick={() => setSection('Projects')} title="My projects">
        <span className="brand-symbol"><Box size={22} strokeWidth={1.75} /></span><span><strong>123 Home</strong><small>VISUALIZER</small></span>
      </button>
      {projectsPage && <div className="header-actions">{paintingButton}<RecoverFilesButton onClick={() => setRecoveryTarget(null)} /></div>}
      {!projectsPage && <>
        <div className="project-crumb">
          <button className="project-folder" aria-label="My projects" title="My projects" onClick={() => setSection('Projects')}><Folder size={16} /></button>
          <ChevronRight size={13} />
          <button className="project-name" title="Edit project details" onClick={() => showProjectForm(false)}><span>{project.name}</span><ChevronDown size={13} /></button>
          {project.clientName && <span className="project-client" title={project.clientName}>{project.clientName}</span>}
        </div>
        <div className="header-actions">
          <div className="history-buttons"><IconButton icon={Undo2} label="Undo" disabled={!history.past.length} onClick={undo} /><IconButton icon={Redo2} label="Redo" disabled={!history.future.length} onClick={redo} /></div>
          {paintingButton}
          {section === 'Design' && <button type="button" className="button secondary make-cabinet-button" aria-label="Make a Cabinet"
            onClick={makeCabinet}><Plus size={17} /><span>Make a Cabinet</span></button>}
          {roomSetup && wallEditorButton}
          {roomSetup
            ? <button className="button primary kitchen-entry" onClick={enterKitchen}><Box size={17} /> Kitchen &amp; Furniture <ChevronRight size={16} /></button>
            : <button className="button primary" onClick={openRenderDialog}><Camera size={17} /> Render</button>}
        </div>
        {saveControls}
      </>}
    </header>
    {projectsPage ? <Projects projects={library.projects} savedProjects={savedProjects} open={openProject} create={() => showProjectForm(true)} duplicate={duplicateProject} importFile={openProjectFile}
      confirmDelete={entry => setProjectDeletion({ id: entry.id, name: entry.name })}
      exportFile={entry => saveOutput('project', `${fileSlug(entry.name)}-project`, serializeProject(entry))} /> : <>
    {kitchen && <nav className="workspace-nav" aria-label="Workspace">
      <button className="room-link" onClick={showRoomSetup}><Layers3 size={16} /> Room setup</button>
      <div className="workspace-tabs">
        {workspaceTabs.map(([key, label, Icon]) => <button key={key} className={section === key ? 'active' : ''} aria-current={section === key ? 'page' : undefined} onClick={() => setSection(key)}><Icon size={16} /><span>{label}</span></button>)}
      </div>
      <button className="help-link" onClick={() => setDialog('help')}><CircleHelp size={16} /><span>Shortcuts</span></button>
    </nav>}
    {section === 'Design' && <div className="parameters-bar">
      <button type="button" className="button secondary" aria-haspopup="dialog" onClick={() => setDialog('parameters')}>
        <SlidersHorizontal size={15} /> Universal Parameters <ChevronDown size={13} />
      </button>
      <button type="button" className="button secondary build-button" onClick={openBuild}><Layers3 size={15} /> Build</button>
      {wallEditorButton}
    </div>}
    <main className={roomSetup || section === 'Design' ? 'editor' : 'workspace-page'}>
      <div className={roomSetup ? 'design-layout room-layout' : section === 'Design' ? 'design-layout' : 'design-layout hidden-layout'}>
        {kitchen && <ModelLibrary models={availableModels} thumbnails={thumbnails} location={catalogLocation} onChoose={add}
          removed={removedModels} onRemove={entry => setModelRemoved(entry, true)} onRestore={entry => setModelRemoved(entry, false)} />}
        <section className="viewport">
          <Viewport ref={viewport} project={project} selected={selected} partMode={editingParts} selectedPart={selectedComponent?.id ?? null}
            view={view} wireframe={wireframe} tool={tool} snap={snap} roomSetup={roomSetup} wallsLocked={!roomSetup} roomSelection={roomSelection} onRoomSelect={selectRoomElement} onRoomTransform={moveRoomElement}
            onSelect={selectInViewport} onTransform={updateItem} onPartTransform={updateCabinetPart} onZoom={setZoom}
            keyboardNavigation={!dialog && (roomSetup || section === 'Design')} gaps={cabinetAction ? noGaps : gaps}
            onGapChange={editCabinetGap} onPlace={placeCabinetBeside} onApplyFront={applyFrontBrush} brushSample={brushSample}
            onInteriorHover={section === 'Design' && view === '3D' && !cabinetAction ? hoverCabinetInterior : undefined} />
          {section === 'Design' && interiorPrompt && <button ref={interiorPopup} type="button" className="button cabinet-interior-popup"
            style={{ left: interiorPrompt.left, top: interiorPrompt.top }} onPointerEnter={keepInteriorPrompt}
            onPointerLeave={expireInteriorPrompt} onFocus={keepInteriorPrompt} onBlur={expireInteriorPrompt}
            onClick={() => openCabinetInterior(interiorPrompt.id, interiorHit.current?.point)}><PanelsTopLeft size={16} /> Cabinet Internal Editor</button>}
          <div className="viewport-top">
            <div className="view-tag"><span></span>{view === '3D' ? 'Perspective' : 'Floor plan'}</div>
            {section === 'Design' && cabinetAction && <div className="cabinet-tool-hint" role="status">{cabinetHint} <kbd>Esc</kbd></div>}
            {roomSetup && tool === 'structure' && <div className="room-drag-hint">Select an element, then drag to move it. Drag a selected wall’s ends to resize.</div>}
            {tool === 'scale' && <div className="room-drag-hint">{roomSetup ? 'Select a partition, beam, or pillar to resize.' : 'Select a model or cabinet part, then drag a square handle.'}</div>}
            <IconButton icon={Maximize} label="Fit room to viewport" className="fit-button" size={17} onClick={() => viewport.current?.reset()} />
          </div>
          <div className="tool-dock" aria-label="Viewport tools">
            {(roomSetup ? roomTools : designTools).map(([value, Icon, label]) => <IconButton key={value} icon={Icon} label={label} className={tool === value ? 'active' : ''} aria-pressed={tool === value} disabled={view === '2D' && value === 'orbit'} onClick={() => chooseTool(value)} />)}
          </div>
          {view === '3D' && <button className="view-cube" onClick={() => viewport.current?.reset()} title="Reset perspective" aria-label="Reset perspective"><span className="cube-top">TOP</span><span className="cube-left">FRONT</span><span className="cube-right">RIGHT</span></button>}
          <div className="viewport-bottom">
            <ViewModes view={view} wireframe={wireframe} onWireframe={roomSetup ? undefined : toggleWireframe} onView={value => {
              setView(value);
              if (value === '2D' && tool === 'orbit') setTool('select');
            }} />
            <div className="zoom-controls"><IconButton icon={Minus} label="Zoom out" size={16} onClick={() => viewport.current?.zoom(1 / 1.15)} /><span>{zoom}%</span><IconButton icon={Plus} label="Zoom in" size={16} onClick={() => viewport.current?.zoom(1.15)} /></div>
          </div>
        </section>
        {roomSetup ? <RoomSetup project={project} updateRoom={updateRoom} roomControls={roomControls} /> : <Inspector project={project} item={item} select={select} updateItem={updateItem} updateRoom={updateRoom} toggleStaging={staged => updateProject({ ...project, staged })} rotateSelection={rotateSelection} focusSelection={focusSelection} duplicate={duplicate} remove={remove} thumbnails={thumbnails} mode={inspectorMode} setMode={setInspectorMode} roomControls={roomControls} onBuild={openBuild} gaps={gaps} onGapChange={editCabinetGap} onEditInterior={openCabinetInterior} onAddVerticalSlab={modelLibrary.removed.includes('vertical-granite-slab') ? undefined : addVerticalSlab} cabinet={{
          editing: editingParts, components, slab, selected: selectedComponent, select: selectPart, update: updateCabinetPart, toggleOpen: toggleCabinet,
          editInterior: () => item && openCabinetInterior(item.id),
          toggleEditing: () => editingParts ? setPartEdit(null) : startEditingParts(),
        }} />}
      </div>
      {section === 'Renders' && <article className="output">
        <div className="output-heading"><div><h1>Renders</h1><p>{project.name}</p></div><button className="button primary" onClick={openRenderDialog}><Camera size={17} /> New render</button></div>
        {currentRender ? <div className="render-gallery">
          <div className="render-choices">{projectRenders.map((render, index) => <button key={render.id} className={currentRender.id === render.id ? 'active' : ''} onClick={() => setShownRender(render.id)}><img src={render.url} alt="" /><span>Render {projectRenders.length - index}</span></button>)}</div>
          <div className="render-preview"><img src={currentRender.url} alt={`Rendered ${project.name}`} /><div>
            <span>{currentRender.width} × {currentRender.height}{currentRender.quality && ` · ${renderPresets[currentRender.quality]?.label}`} · {currentRender.lighting} · {currentRender.angle}{currentRender.engine && ` · ${currentRender.engine}`}</span>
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
        <div className="cut-summary"><div><strong>{new Set(visibleParts.map(part => part.id)).size}</strong><span>Models</span></div><div><strong>{visibleParts.reduce((sum, part) => sum + part.quantity, 0)}</strong><span>Cut pieces</span></div><div><strong>{new Set(visibleParts.map(part => part.material)).size}</strong><span>Materials</span></div></div>
        <div className="cut-table"><div className="cut-filters"><span>Panel schedule</span><select className="select-input" aria-label="Filter cut list by module" value={cutFilter} onChange={event => setCutFilter(event.target.value)}><option value="all">All modules</option>{project.items.filter(entry => parts.some(part => part.id === entry.id)).map((entry, index) => <option key={entry.id} value={entry.id}>{index + 1}. {entry.name}</option>)}</select></div>
          <div className="table-scroll"><table><thead><tr>{['Module', 'Part', 'Qty', 'Length (mm)', 'Width (mm)', 'Thickness (mm)', 'Material', ...fabricationColumns.map(([, label]) => label)].map(label => <th key={label}>{label}</th>)}</tr></thead><tbody>
            {visibleParts.map(part => {
              const details = fabricationColumns.map(([key]) => part[key] ?? '');
              return <tr key={JSON.stringify([part.id, part.part, part.length, part.width, part.thickness, part.material, details])}>
                <td>{part.cabinet}</td><td>{part.part}</td><td>{part.quantity}</td><td>{part.length}</td><td>{part.width}</td><td>{part.thickness}</td><td>{part.material}</td>
                {fabricationColumns.map(([key], index) => <td key={key}>{details[index]}</td>)}
              </tr>;
            })}
            {!visibleParts.length && <tr><td colSpan={7}>Add a cabinet or panel in Kitchen &amp; Furniture to generate its cut dimensions.</td></tr>}
          </tbody></table></div>
        </div>
        <p className="cut-note"><Ruler size={15} /> Verify panel estimates against your joinery, edge banding, hardware, cutouts, and site measurements before fabrication.</p>
      </article>}
    </main>
    <footer className="status-bar">
      <div><span className="status-mark"></span>{kitchen && <>{project.items.length} objects <span className="status-divider"></span></>}{project.room.width} × {project.room.depth} mm</div>
      <div><SnapModeSelect value={snap} onChange={setSnap} /><span className="status-divider"></span><Ruler size={14} /> Millimeters</div>
    </footer>
    </>}
    {!desktop && <input type="file" accept=".123hv" ref={projectFileInput} onChange={readProjectFile} hidden />}
    {projectDeletion && <Modal title="Delete project" onClose={() => setProjectDeletion(null)}>
      <div className="modal-form">
        <p>Permanently delete <strong>{projectDeletion.name}</strong>, its saved renders, and its recovery files?</p>
        {projectDeletion.error && <p className="render-error" role="alert">{projectDeletion.error}</p>}
        <div className="modal-actions">
          <button type="button" className="button secondary" autoFocus disabled={projectDeletion.busy} onClick={() => setProjectDeletion(null)}>Cancel</button>
          <button type="button" className="button primary" disabled={projectDeletion.busy} onClick={deleteProject}><Trash2 size={16} /> Delete project</button>
        </div>
      </div>
    </Modal>}
    {dialog === 'parameters' && <UniversalParameters current={project.cabinetParameters}
      onClose={() => setDialog(null)} onApply={applyUniversalParameters} />}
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
        {desktop ? <>
          <label>Cycles render device<select value={devices?.gpu ? device : 'cpu'} onChange={event => setDevice(event.target.value)}>
            <option value="cpu">CPU</option>
            <option value="hybrid" disabled={!devices?.gpu}>CPU + GPU</option>
          </select></label>
          <p className="render-hint" role="status">{!devices ? 'Checking for a compatible GPU…'
            : devices.gpu ? `${devices.cpu} · ${devices.gpu} (${devices.backend})`
            : devices.unavailable ? 'GPU detection failed. You can still try rendering on the CPU.'
            : 'No compatible GPU detected. CPU + GPU requires an NVIDIA CUDA graphics card and a current driver.'}</p>
        </> : <p className="render-hint">{lighting === 'Architectural'
          ? 'Architectural lighting adds warm ceiling fixtures. Upper cabinets light the backsplash in every 3D lighting mode.'
          : 'Draft is quickest on older PCs. CPU rendering uses up to two workers.'}</p>}
        {renderError && <p role="alert" className="render-error">{renderError}</p>}
        <div className="modal-actions"><button className="button secondary" onClick={closeRenderDialog}>Cancel</button><button className="button primary" onClick={renderImage}><Camera size={17} /> Create render</button></div>
      </div>}
    </Modal>}
    {dialog === 'help' && <Modal title="Viewport shortcuts" onClose={() => setDialog(null)}>
      <div className="shortcuts">{[
        ['Camera forward / backward', 'W / S'], ['Camera left / right', 'A / D'], ['Raise / lower camera', 'Q / E'],
        ['Select → Move → Rotate', 'T'], ['Select', 'V'], ['Move selection', 'M'], ['Quick rotate', 'Space'], ['Pan tool', 'H'], ['Orbit tool', 'R'], ['Focus selection', 'F'],
        ['Place beside cabinet', 'O'], ['Copy front finish', 'K'], ['Copy handle', 'J'], ['Exit placement or brush', 'Esc'],
        ['Open or close cabinets', 'Ctrl / ⌘ + I'], ['Duplicate selected model', 'Ctrl / ⌘ + C'], ['Delete selection', 'Delete'], ['Undo', 'Ctrl / ⌘ + Z'], ['Save project', 'Ctrl / ⌘ + S'],
      ].map(([label, key]) => <div key={label}><span>{label}</span><kbd>{key}</kbd></div>)}</div>
      <p className="modal-hint">Hold the camera keys to move in 3D. Left-drag to orbit, right-drag to pan, and scroll to zoom. In Move or Rotate mode, drag the selected element or a handle to edit it.</p>
    </Modal>}
  </div>}
  {notice && <div className="toast" role="status"><Check size={16} /> {notice}</div>}
  {recoveryTarget !== undefined && <RecoverFiles projectId={recoveryTarget} revision={recoveryRevision} onClose={() => setRecoveryTarget(undefined)}
    onOpen={content => {
      const entry = parseProjectFile(content);
      openProject(copyProject(entry, libraryRef.current.projects), true);
      setRecoveryTarget(undefined);
      notify('Recovery file opened as a project copy.');
    }}
    onExport={(file, content) => saveOutput('project', `${fileSlug(file.name)}-recovery-${file.savedAt}`, content)} />}
  {paintingOpen !== null && <div hidden={!paintingOpen}>
    <Suspense fallback={<div className="paint-loading" role="status">Opening Painting…</div>}>
      <PaintingStudio backLabel={projectsPage ? 'My projects' : 'Back to project'} onBack={() => setPaintingOpen(false)} />
    </Suspense>
  </div>}
  </>;
}

const root = createRoot(document.getElementById('root'));
root.render(<div className="project-loading" role="status">Opening projects…</div>);
loadProjectLibrary(loadLegacyProjects).then(
  async library => root.render(<App initialLibrary={desktop ? library : await restoreBrowserSaves(library)} />),
  () => root.render(<App initialLibrary={{ ...loadLegacyProjects(), historyVersions: new Map() }} storageFailed />),
);
