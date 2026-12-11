import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownToLine, ArrowLeft, Check, ChevronLeft, ChevronRight, Eraser, ImagePlus, Lasso, LoaderCircle, MousePointer2,
  Paintbrush, Palette, ScanLine, Search, Undo2, Upload,
} from 'lucide-react';
import demoUrl from './demo-room.webp';
import workerEngine from './painting.worker.js?worker&url';
import { acceptedPhotos, maxPhotoBytes, wallReference } from './photo.js';
import { demoColour, paintPalettes } from './palette.js';
import { PhotoCanvas } from './PhotoCanvas.jsx';
import { coveredWalls, lassoWall } from './wall-regions.js';
import './painting.css';

const searchableText = value => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
const shadesPerPage = 120;
const newPainting = colour => ({ mask: null, walls: null, colours: [colour] });
const wallName = (wall, separated) => wall ? `Wall ${wall}` : separated ? 'Remaining walls' : 'Detected walls';

function ColourLibrary({ selected, activeWall, choose }) {
  const [palette, setPalette] = useState(paintPalettes[0]);
  const [group, setGroup] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const swatches = useRef(null);
  const matches = useMemo(() => {
    const sections = group ? palette.groups.filter(section => section.name === group) : palette.groups;
    const search = searchableText(query).trim();
    if (!search) return sections;
    const terms = search.split(/\s+/);
    return sections.map(section => ({
      ...section,
      shades: section.shades.filter(shade => {
        const label = searchableText(`${shade.name} ${shade.code} ${shade.code.replaceAll(' ', '')} ${shade.hex}`);
        return terms.every(term => label.includes(term));
      }),
    })).filter(section => section.shades.length);
  }, [palette, group, query]);
  const total = matches.reduce((count, section) => count + section.shades.length, 0);
  const first = page * shadesPerPage, last = Math.min(first + shadesPerPage, total);
  const visible = [];
  let offset = 0;
  for (const section of matches) {
    const end = offset + section.shades.length;
    if (end > first && offset < last) {
      visible.push({ ...section, shades: section.shades.slice(Math.max(0, first - offset), last - offset) });
    }
    offset = end;
  }

  useEffect(() => { swatches.current.scrollTop = 0; }, [palette, group, query, page]);

  return <aside className="paint-library" aria-label="Shade Code colour library">
    <div className="paint-library-head"><div className="paint-pencil"><Palette size={19} /></div>
      <div><h2>Shade Code</h2><p>{activeWall ? `Painting ${activeWall.toLowerCase()}` : 'Colour library'}</p></div>
    </div>
    <div className="paint-collections" role="group" aria-label="Shade cards">
      {paintPalettes.map(card => <button type="button" key={card.id} aria-pressed={palette.id === card.id}
        className={card.id === 'complete-shade-book' ? 'paint-shade-book-tab' : undefined}
        onClick={() => { setPalette(card); setGroup(''); setPage(0); }}>{card.name}</button>)}
    </div>
    <label className="paint-search"><Search size={16} /><input type="search" aria-label="Search paint colours" placeholder="Search shade name or code"
      value={query} onChange={event => { setQuery(event.target.value); setPage(0); }} /></label>
    <label className="paint-group"><select aria-label="Shade group" value={group} onChange={event => { setGroup(event.target.value); setPage(0); }}>
      <option value="">All shades</option>
      {palette.groups.map(section => <option key={section.name} value={section.name}>{section.name}</option>)}
    </select></label>
    <div className="paint-swatches" ref={swatches}>
      {visible.length ? visible.map(section => <section className="paint-shade-group" key={section.name}>
        {!group && <h3>{section.name}</h3>}
        <div className="paint-swatches-grid">{section.shades.map(shade => {
          const isSelected = selected?.id === shade.id;
          return <button type="button" key={shade.id} className="paint-swatch" aria-pressed={isSelected}
            title={`${shade.name} · ${shade.code} · ${shade.hex}`} onClick={() => choose(shade)}>
            <span className="paint-swatch-chip" style={{ background: shade.hex }}>
              {isSelected && <span className="paint-swatch-check"><Check size={14} /></span>}
            </span>
            <span className="paint-swatch-name">{shade.name}</span><span className="paint-swatch-code">{shade.code}</span>
          </button>;
        })}</div>
      </section>) : <p className="paint-no-colours">No shades match your search.</p>}
    </div>
    {total > shadesPerPage && <nav className="paint-shade-pages" aria-label="Shade pages">
      <button type="button" className="paint-button paint-secondary" aria-label="Previous shades" title="Previous shades"
        disabled={page === 0} onClick={() => setPage(page - 1)}><ChevronLeft size={16} /></button>
      <span aria-live="polite">{(first + 1).toLocaleString()}–{last.toLocaleString()} of {total.toLocaleString()}</span>
      <button type="button" className="paint-button paint-secondary" aria-label="Next shades" title="Next shades"
        disabled={last === total} onClick={() => setPage(page + 1)}><ChevronRight size={16} /></button>
    </nav>}
    <div className="paint-library-foot">
      {selected && <div className="paint-selected"><span className="paint-selected-chip" style={{ background: selected.hex }} />
        <div><strong>{selected.name}</strong><span>{selected.code ? `${selected.code} · ${selected.palette} · ` : ''}{selected.hex}</span></div></div>}
      <div className="paint-colour-actions">
        <label className="paint-custom"><input type="color" aria-label="Custom colour" value={selected?.hex ?? demoColour.hex}
          onChange={event => choose({ name: 'Custom colour', hex: event.target.value.toUpperCase() })} /><span>Custom colour</span></label>
        {selected && <button type="button" className="paint-button paint-secondary paint-clear" onClick={() => choose(null)}>Clear colour</button>}
      </div>
    </div>
  </aside>;
}

function savePng(blob, basename) {
  if (window.visualizerDesktop) {
    return blob.arrayBuffer().then(bytes => window.visualizerDesktop.saveFile('painted-photo', basename, new Uint8Array(bytes)));
  }
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `${basename}.png`;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  return Promise.resolve(true);
}

export default function PaintingStudio({ backLabel, onBack }) {
  const fileInput = useRef(null), worker = useRef(null), receiver = useRef(null), active = useRef(0);
  const filename = useRef('Room photo');
  const lastColour = useRef(null), redetecting = useRef(false);
  const [photo, setPhoto] = useState(null);
  const [painting, setPainting] = useState(() => newPainting(null));
  const [history, setHistory] = useState([]);
  const [selectedWall, setSelectedWall] = useState(0);
  const [mode, setMode] = useState('painted');
  const [showMask, setShowMask] = useState(false);
  const [tool, setTool] = useState(null);
  const [points, setPoints] = useState([]);
  const [brushSize, setBrushSize] = useState(32);
  const [status, setStatus] = useState('idle');
  const [message, setMessage] = useState('');
  const [dragging, setDragging] = useState(false);
  const loading = status === 'opening';
  const detecting = status === 'detecting';
  const exporting = status === 'exporting';
  const { mask, walls, colours } = painting;
  const selected = colours[selectedWall];
  const shades = useMemo(() => colours.map(colour => colour?.hex ?? null), [colours]);
  const covered = useMemo(() => coveredWalls(mask, walls), [mask, walls]);
  const hasWalls = covered.size > 0;
  const separated = Boolean(walls);
  const reference = useMemo(() => photo && mask ? wallReference(photo.pixels, mask) : 175, [photo, mask]);
  const previewReady = Boolean(photo && mask);
  const canPaint = previewReady && [...covered].some(wall => shades[wall]);

  useEffect(() => () => { worker.current?.terminate(); active.current++; }, []);

  function resetTool() {
    setTool(null);
    setPoints([]);
    setShowMask(false);
    setMode('painted');
  }

  receiver.current = async data => {
    if (data.id !== active.current) return;
    if (data.type === 'photo') {
      setPhoto({ ...data, name: filename.current });
      setPainting(current => ({ ...current, mask: new Uint8ClampedArray(data.previewWidth * data.previewHeight) }));
      setStatus('detecting');
    } else if (data.type === 'mask') {
      if (redetecting.current) changePainting({ ...painting, mask: data.mask }, 'wall detection');
      else setPainting(current => ({ ...current, mask: data.mask }));
      redetecting.current = false;
      setStatus('idle');
      setMessage(data.mask.some(value => value > 0) ? '' : 'No walls were detected. Use Add to mark a wall.');
    } else if (data.type === 'export') {
      const basename = filename.current.replace(/\.[^.]+$/, '').replace(/[^\p{L}\p{N} _-]+/gu, '') || 'room';
      try {
        const saved = await savePng(data.blob, `${basename}-painted`);
        if (data.id === active.current) setMessage(saved ? 'Painted photo exported.' : '');
      } catch {
        setMessage('The image could not be saved. Check the destination and try again.');
      } finally {
        if (data.id === active.current) setStatus('idle');
      }
    } else if (data.type === 'error') {
      redetecting.current = false;
      setStatus('idle');
      setMessage(data.stage === 'detect' ? 'Automatic detection failed. Use Detect walls to retry or Add to mark a wall.' : data.message);
    }
  };

  function request(data) {
    if (!worker.current) {
      const instance = new Worker(new URL(`${import.meta.env.BASE_URL}assets/paint-worker.js`, window.location.href));
      instance.onmessage = event => receiver.current(event.data);
      instance.onerror = () => {
        instance.terminate();
        worker.current = null;
        setStatus('idle');
        setMessage('The photo editor could not start. Open the photo again to retry.');
      };
      worker.current = instance;
      instance.postMessage({ engine: new URL(workerEngine, window.location.href).href });
    }
    worker.current.postMessage(data);
  }

  function openFile(file, demo = false) {
    if (!file || exporting) return;
    if (!/\.(jpe?g|png|webp)$/i.test(file.name) || file.size > maxPhotoBytes) {
      setMessage('Choose a JPG, PNG or WebP photo up to 40 MB.');
      return;
    }
    const id = ++active.current;
    filename.current = file.name;
    resetTool();
    redetecting.current = false;
    setPhoto(null);
    setHistory([]);
    setSelectedWall(0);
    if (demo && !lastColour.current) lastColour.current = demoColour;
    setPainting(newPainting(lastColour.current));
    setStatus('opening');
    setMessage('');
    request({ type: 'open', id, file });
  }

  async function tryDemo() {
    setStatus('opening');
    setMessage('');
    const session = active.current;
    try {
      const response = await fetch(demoUrl);
      if (!response.ok) throw new Error();
      const blob = await response.blob();
      if (active.current === session) openFile(new File([blob], 'Sample living room.webp', { type: 'image/webp' }), true);
    } catch {
      if (active.current !== session) return;
      setStatus('idle');
      setMessage('The demo photo could not be opened. Choose a room photo to get started.');
    }
  }

  function detect() {
    resetTool();
    redetecting.current = true;
    setMessage('');
    setStatus('detecting');
    request({ type: 'detect', id: active.current });
  }

  function changePainting(next, action, activeWall = selectedWall) {
    setPainting(next);
    setSelectedWall(activeWall);
    setHistory(entries => [...entries.slice(-11), { painting, selectedWall, action }]);
    setMessage('');
  }

  function editMask(nextMask, nextWalls) {
    changePainting({ ...painting, mask: nextMask, walls: nextWalls }, 'mask stroke');
  }

  function undo() {
    if (tool === 'lasso' && points.length) {
      setPoints(points.slice(0, -1));
      setMessage('');
      return;
    }
    if (!history.length) return;
    const previous = history.at(-1);
    setPainting(previous.painting);
    setSelectedWall(previous.selectedWall);
    setHistory(history.slice(0, -1));
    setMessage('');
  }

  function selectTool(next) {
    const selection = tool === next ? null : next;
    setTool(selection);
    setPoints([]);
    setShowMask(Boolean(selection));
    setMode('painted');
    setMessage('');
  }

  function finishLasso() {
    if (points.length < 3 || !mask) return;
    const id = colours.length;
    const split = lassoWall(mask, walls, photo.previewWidth, photo.previewHeight, points, id);
    if (!split) {
      setMessage('The outline missed the detected wall area. Adjust the points or use Add to mark the wall.');
      return;
    }
    changePainting({ ...painting, walls: split.walls, colours: [...colours, colours[split.source]] }, 'wall split', id);
    resetTool();
  }

  function pickWall(wall) {
    setSelectedWall(wall);
    setMessage('');
  }

  function choose(colour) {
    lastColour.current = colour;
    const next = { ...painting, colours: colours.map((shade, index) => index === selectedWall ? colour : shade) };
    if (!photo || !mask) setPainting(next);
    else if (colour?.id !== selected?.id || colour?.hex !== selected?.hex) changePainting(next, 'paint colour');
    if (tool !== 'lasso') resetTool();
    setMessage('');
  }

  function exportPhoto() {
    if (!canPaint || detecting || exporting) return;
    setStatus('exporting');
    setMessage('');
    request({ type: 'export', id: active.current, mask, walls, shades, reference });
  }

  function chooseView(next) {
    setMode(next);
    setTool(null);
    setPoints([]);
    setShowMask(false);
  }

  function shortcuts(event) {
    if (event.target.closest?.('input, textarea, select, [contenteditable="true"]') || detecting || exporting || event.isComposing) return;
    if (event.key === 'Escape' && tool) {
      event.preventDefault();
      resetTool();
      setMessage('');
    } else if (tool === 'lasso' && event.key === 'Enter' && !event.target.closest?.('button')) {
      event.preventDefault();
      finishLasso();
    } else if (((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') ||
      (tool === 'lasso' && event.key === 'Backspace' && points.length)) {
      event.preventDefault();
      undo();
    }
  }

  const detectionLabel = detecting ? 'Detecting walls…' : hasWalls ? 'Wall area ready' : 'No wall area';
  const lassoing = tool === 'lasso';
  const brushing = tool === 'add' || tool === 'erase';
  const undoLabel = lassoing && points.length ? 'Undo lasso point' : history.length ? `Undo ${history.at(-1).action}` : 'Undo edit';

  return <div className="paint-studio" onKeyDown={shortcuts}>
    <input ref={fileInput} aria-label="Room photo" type="file" accept={acceptedPhotos} hidden
      onChange={event => { openFile(event.currentTarget.files?.[0]); event.currentTarget.value = ''; }} />
    <header className="paint-header">
      <button type="button" className="paint-button paint-back" onClick={onBack}><ArrowLeft size={17} />{backLabel}</button>
      <div className="paint-brand"><span><Paintbrush size={21} /></span><div><h1>Painting</h1><small>123 Home Visualizer</small></div></div>
      <div className="paint-header-actions">
        {photo && <button type="button" className="paint-button paint-secondary" disabled={exporting} onClick={() => fileInput.current?.click()}>
          <Upload size={16} /><span>Change photo</span></button>}
        <button type="button" className="paint-button paint-primary" onClick={exportPhoto} disabled={!canPaint || detecting || exporting}>
          {exporting ? <LoaderCircle size={16} className="paint-spinner" /> : <ArrowDownToLine size={16} />}{exporting ? 'Exporting…' : 'Export PNG'}
        </button>
      </div>
    </header>
    <main className="paint-layout">
      <section className="paint-workbench" aria-label="Photo editor"
        onDragOver={event => { if (!event.dataTransfer.types.includes('Files')) return; event.preventDefault(); if (!exporting) setDragging(true); }}
        onDragLeave={event => { if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setDragging(false); }}
        onDrop={event => { event.preventDefault(); setDragging(false); openFile(event.dataTransfer.files[0]); }}>
        {photo ? <>
          <div className="paint-viewbar">
            <div className="paint-file"><strong title={photo.name}>{photo.name}</strong><span>{photo.width} × {photo.height} px</span></div>
            <div className="paint-modes" aria-label="Photo view">
              {[['original', 'Original'], ['painted', 'Painted'], ['compare', 'Compare']].map(([key, label]) => <button key={key}
                type="button" aria-pressed={mode === key && !showMask} onClick={() => chooseView(key)} disabled={key === 'compare' && !canPaint}>{label}</button>)}
            </div>
          </div>
          <div className="paint-walls">
            <span>Walls</span>
            <div className="paint-wall-list" role="group" aria-label="Paintable walls">
              {colours.map((colour, wall) => {
                if (!covered.has(wall) && wall !== selectedWall) return null;
                const label = wallName(wall, separated);
                return <button type="button" key={wall} className="paint-wall-chip" aria-pressed={selectedWall === wall}
                  title={colour ? `${label} · ${colour.name}` : `${label} · Original colour`}
                  disabled={detecting || exporting} onClick={() => pickWall(wall)}>
                  <span aria-hidden="true" className="paint-wall-chip-colour" style={colour ? { background: colour.hex } : undefined} />
                  {label}
                </button>;
              })}
            </div>
          </div>
          <div className="paint-stage">
            {previewReady && <PhotoCanvas key={photo.id} photo={photo} mask={mask} walls={walls} shades={shades} selectedWall={selectedWall}
              reference={reference} mode={mode} showMask={showMask} tool={detecting || exporting ? null : tool} brushSize={brushSize} onMask={editMask}
              points={points} onPoint={point => { setPoints(current => [...current, point]); setMessage(''); }}
              onFinishLasso={finishLasso} onPick={detecting || exporting || !hasWalls ? undefined : pickWall} />}
          </div>
          <div className="paint-toolbar">
            <button type="button" className="paint-button paint-secondary" onClick={detect} disabled={detecting || exporting}>
              {detecting ? <LoaderCircle size={16} className="paint-spinner" /> : <ScanLine size={16} />}Detect walls</button>
            <button type="button" className="paint-button paint-secondary" aria-pressed={showMask} disabled={detecting}
              onClick={() => { setShowMask(!showMask); setTool(null); setPoints([]); }}>Mask</button>
            <div className="paint-brushes" aria-label="Separate and select walls">
              <button type="button" className="paint-button paint-secondary" aria-pressed={!tool} disabled={detecting || exporting || !hasWalls}
                onClick={() => selectTool(null)}><MousePointer2 size={15} />Select wall</button>
              <button type="button" className="paint-button paint-secondary" aria-pressed={lassoing} disabled={detecting || exporting || !hasWalls}
                onClick={() => selectTool('lasso')}><Lasso size={15} />Polygon lasso</button>
            </div>
            <div className="paint-brushes" aria-label="Refine wall mask">
              <button type="button" className="paint-button paint-secondary" aria-pressed={tool === 'add'} disabled={detecting || exporting} onClick={() => selectTool('add')}><Paintbrush size={15} />Add</button>
              <button type="button" className="paint-button paint-secondary" aria-pressed={tool === 'erase'} disabled={detecting || exporting} onClick={() => selectTool('erase')}><Eraser size={15} />Erase</button>
              <button type="button" className="paint-button paint-secondary paint-undo" aria-label={undoLabel} title={undoLabel} onClick={undo}
                disabled={(!history.length && !points.length) || detecting || exporting}><Undo2 size={17} /></button>
            </div>
            {brushing && <label className="paint-brush-size"><span>Size</span><input type="range" min="8" max="100" value={brushSize} aria-label="Brush size"
              onChange={event => setBrushSize(Number(event.target.value))} /></label>}
            <span className="paint-detection" role="status">{hasWalls && !detecting && <Check size={15} />}{detectionLabel}</span>
          </div>
          {lassoing && <div className="paint-lasso-actions">
            <p>Click around one wall. Click the first point or press Enter to close the outline.</p>
            <button type="button" className="paint-button paint-secondary" onClick={() => selectTool(null)}>Cancel</button>
            <button type="button" className="paint-button paint-primary" disabled={points.length < 3} onClick={finishLasso}>Separate wall</button>
          </div>}
        </> : <div className="paint-welcome">
          <div className="paint-welcome-content">
            <div className="paint-upload-icon"><ImagePlus size={27} strokeWidth={1.6} /></div>
            <h2>Open a room photo</h2>
            <p>Drop a photo here to detect the walls and try a new paint colour.</p>
            <button type="button" className="paint-button paint-primary" onClick={() => fileInput.current?.click()} disabled={loading}>
              {loading ? <LoaderCircle className="paint-spinner" size={17} /> : <Upload size={17} />}{loading ? 'Opening photo…' : 'Open photo'}</button>
            <span className="paint-formats">JPG, PNG or WebP</span>
            <button type="button" className="paint-demo-button" onClick={tryDemo} disabled={loading}>Try a demo photo</button>
          </div>
          <div className="paint-welcome-image"><img src={demoUrl} alt="Living room with a plaster wall, sofa and wood coffee table" /></div>
        </div>}
        {dragging && <div className="paint-drop-state"><Upload size={25} />Drop your room photo</div>}
        {message && <p className="paint-notice" role="status">{message}</p>}
      </section>
      <ColourLibrary selected={selected} activeWall={photo && !detecting ? wallName(selectedWall, separated) : null} choose={choose} />
    </main>
  </div>;
}
