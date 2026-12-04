import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownToLine, ArrowLeft, Check, Eraser, ImagePlus, LoaderCircle, Paintbrush, Palette, ScanLine, Search, Undo2, Upload,
} from 'lucide-react';
import demoUrl from './demo-room.webp';
import workerEngine from './painting.worker.js?worker&url';
import { acceptedPhotos, maxPhotoBytes, wallReference } from './photo.js';
import { demoColour, paintPalettes } from './palette.js';
import { PhotoCanvas } from './PhotoCanvas.jsx';
import './painting.css';

const searchableText = value => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

function ColourLibrary({ selected, choose }) {
  const [palette, setPalette] = useState(paintPalettes[0]);
  const [group, setGroup] = useState('');
  const [query, setQuery] = useState('');
  const terms = searchableText(query).trim().split(/\s+/);
  const visible = palette.groups.filter(section => !group || section.name === group).map(section => ({
    ...section,
    shades: section.shades.filter(shade => {
      const label = searchableText(`${shade.name} ${shade.code} ${shade.code.replaceAll(' ', '')} ${shade.hex}`);
      return terms.every(term => label.includes(term));
    }),
  })).filter(section => section.shades.length);

  return <aside className="paint-library" aria-label="Shade Code colour library">
    <div className="paint-library-head"><div className="paint-pencil"><Palette size={19} /></div>
      <div><h2>Shade Code</h2><p>Colour library</p></div>
    </div>
    <div className="paint-collections" role="group" aria-label="Shade cards">
      {paintPalettes.map(card => <button type="button" key={card.id} aria-pressed={palette.id === card.id}
        onClick={() => { setPalette(card); setGroup(''); }}>{card.name}</button>)}
    </div>
    <label className="paint-search"><Search size={16} /><input type="search" aria-label="Search paint colours" placeholder="Search shade name or code"
      value={query} onChange={event => setQuery(event.target.value)} /></label>
    <label className="paint-group"><select aria-label="Shade group" value={group} onChange={event => setGroup(event.target.value)}>
      <option value="">All shades</option>
      {palette.groups.map(section => <option key={section.name} value={section.name}>{section.name}</option>)}
    </select></label>
    <div className="paint-swatches" key={`${palette.id}/${group}`}>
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
    <div className="paint-library-foot">
      {selected && <div className="paint-selected"><span className="paint-selected-chip" style={{ background: selected.hex }} />
        <div><strong>{selected.name}</strong><span>{selected.code ? `${selected.code} · ${selected.palette} · ` : ''}{selected.hex}</span></div></div>}
      <label className="paint-custom"><input type="color" aria-label="Custom colour" value={selected?.hex ?? demoColour.hex}
        onChange={event => choose({ name: 'Custom colour', hex: event.target.value.toUpperCase() })} /><span>Custom colour</span></label>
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
  const [photo, setPhoto] = useState(null);
  const [mask, setMask] = useState(null);
  const [history, setHistory] = useState([]);
  const [selected, setSelected] = useState(null);
  const [mode, setMode] = useState('painted');
  const [showMask, setShowMask] = useState(false);
  const [brush, setBrush] = useState(null);
  const [brushSize, setBrushSize] = useState(32);
  const [status, setStatus] = useState('idle');
  const [message, setMessage] = useState('');
  const [dragging, setDragging] = useState(false);
  const loading = status === 'opening';
  const detecting = status === 'detecting';
  const exporting = status === 'exporting';
  const hasWalls = useMemo(() => mask?.some(value => value > 0) ?? false, [mask]);
  const reference = useMemo(() => photo && mask ? wallReference(photo.pixels, mask) : 175, [photo, mask]);
  const previewReady = Boolean(photo && mask);
  const canPaint = previewReady && hasWalls && Boolean(selected);

  useEffect(() => () => { worker.current?.terminate(); active.current++; }, []);

  function resetMask() {
    setBrush(null);
    setShowMask(false);
    setHistory([]);
    setMode('painted');
  }

  receiver.current = async data => {
    if (data.id !== active.current) return;
    if (data.type === 'photo') {
      setPhoto({ ...data, name: filename.current });
      setMask(new Uint8ClampedArray(data.previewWidth * data.previewHeight));
      setStatus('detecting');
    } else if (data.type === 'mask') {
      setMask(data.mask);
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
    resetMask();
    setPhoto(null);
    setMask(null);
    if (demo && !selected) setSelected(demoColour);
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
    resetMask();
    setMessage('');
    setStatus('detecting');
    request({ type: 'detect', id: active.current });
  }

  function editMask(next, previous) {
    setMask(next);
    setHistory(entries => [...entries.slice(-11), previous]);
    setMessage('');
  }

  function undo() {
    if (!history.length) return;
    setMask(history.at(-1));
    setHistory(history.slice(0, -1));
  }

  function selectBrush(tool) {
    setBrush(brush === tool ? null : tool);
    setShowMask(true);
    setMode('painted');
  }

  function choose(colour) {
    setSelected(colour);
    setBrush(null);
    setShowMask(false);
    setMode('painted');
    setMessage('');
  }

  function exportPhoto() {
    if (!canPaint || detecting || exporting) return;
    setStatus('exporting');
    setMessage('');
    request({ type: 'export', id: active.current, mask, hex: selected.hex, reference });
  }

  function chooseView(next) {
    setMode(next);
    setBrush(null);
    setShowMask(false);
  }

  const detectionLabel = detecting ? 'Detecting walls…' : hasWalls ? 'Wall area ready' : 'No wall area';

  return <div className="paint-studio">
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
          <div className="paint-stage">
            {previewReady && <PhotoCanvas key={photo.id} photo={photo} mask={mask} colour={selected} reference={reference} mode={mode}
              showMask={showMask} tool={detecting ? null : brush} brushSize={brushSize} onMask={editMask} />}
          </div>
          <div className="paint-toolbar">
            <button type="button" className="paint-button paint-secondary" onClick={detect} disabled={detecting || exporting}>
              {detecting ? <LoaderCircle size={16} className="paint-spinner" /> : <ScanLine size={16} />}Detect walls</button>
            <button type="button" className="paint-button paint-secondary" aria-pressed={showMask} disabled={detecting}
              onClick={() => { setShowMask(!showMask); setBrush(null); }}>Mask</button>
            <div className="paint-brushes" aria-label="Refine wall mask">
              <button type="button" className="paint-button paint-secondary" aria-pressed={brush === 'add'} disabled={detecting || exporting} onClick={() => selectBrush('add')}><Paintbrush size={15} />Add</button>
              <button type="button" className="paint-button paint-secondary" aria-pressed={brush === 'erase'} disabled={detecting || exporting} onClick={() => selectBrush('erase')}><Eraser size={15} />Erase</button>
              <button type="button" className="paint-button paint-secondary paint-undo" aria-label="Undo mask stroke" title="Undo mask stroke" onClick={undo}
                disabled={!history.length || detecting || exporting}><Undo2 size={17} /></button>
            </div>
            {brush && <label className="paint-brush-size"><span>Size</span><input type="range" min="8" max="100" value={brushSize} aria-label="Brush size"
              onChange={event => setBrushSize(Number(event.target.value))} /></label>}
            <span className="paint-detection" role="status">{hasWalls && !detecting && <Check size={15} />}{detectionLabel}</span>
          </div>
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
      <ColourLibrary selected={selected} choose={choose} />
    </main>
  </div>;
}
