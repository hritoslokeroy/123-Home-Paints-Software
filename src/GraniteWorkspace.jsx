import { useId, useMemo, useRef, useState } from 'react';
import { Layers2, Maximize, Plus, ScanLine, Trash2 } from 'lucide-react';
import { DrawingWorkspace, measured } from './DrawingWorkspace.jsx';
import { catalogById } from './design.js';
import { FinishSelect, IconButton, NumberField } from './EditorFields.jsx';
import {
  builtGraniteType, detectGraniteRuns, graniteLevels, granitePieces, maxSlabRuns, savedGraniteRuns, slabLimits, slabPoint, slabRectangle, supportsGranite,
} from './granite-build.js';
import { granitePreview } from './models.js';
import { perimeterRun, perimeterWalls, roomStructure } from './room-structure.js';
import { graniteMaterials } from './surface-options.js';
import { snapMillimeters } from './viewport-math.js';

const clamp = (value, [min, max]) => Math.max(min, Math.min(max, value));
const draftRuns = runs => runs.map(run => ({ ...run, id: crypto.randomUUID() }));
const svgPath = rings => rings.map(ring => `M ${ring.map(point => point.join(',')).join(' L ')} Z`).join(' ');
const sectionOptions = runs => Object.fromEntries(runs.map((run, index) => [run.id, { name: `Section ${index + 1}` }]));

function planWalls(room) {
  const { perimeter, partitions } = roomStructure(room);
  const bounds = Object.keys(perimeterWalls).filter(id => perimeter[id]).map(id => {
    const { axis, start, end, pivot, boundary, angle } = perimeterRun(room, id);
    return [start, end].map(point => axis === 'x' ? slabPoint(0, point - pivot, angle, boundary, pivot)
      : slabPoint(point - pivot, 0, angle, pivot, boundary));
  });
  return [...bounds, ...partitions.map(wall => [-wall.length / 2, wall.length / 2].map(x => slabPoint(x, 0, wall.angle, wall.x, wall.z)))];
}

function fitPlan(room, walls, models, runs) {
  const points = [[-room.width / 2, -room.depth / 2], [room.width / 2, room.depth / 2], ...walls.flat(),
    ...[...models, ...runs].flatMap(slabRectangle)];
  const xs = points.map(([x]) => x), zs = points.map(([, z]) => z);
  const originX = Math.min(...xs), originZ = Math.min(...zs);
  const width = Math.max(...xs) - originX, depth = Math.max(...zs) - originZ;
  const padding = Math.max(width, depth) * 0.14;
  return [originX - padding, originZ - padding, width + 2 * padding, depth + 2 * padding];
}

function GranitePlan({ plan, room, walls, models, runs, levels, selected, material, snap, onSelect, onChange, onFit }) {
  const patternId = useId();
  const gridId = useId();
  const svg = useRef(null);
  const gesture = useRef(null);
  const scale = Math.max(plan[2], plan[3]) / 560;
  const handleSize = scale * 10;
  const grid = Math.max(250, 250 * Math.round(scale / 8));
  const chosen = runs.find(run => run.id === selected);
  const corners = chosen && slabRectangle(chosen).slice(0, 4);

  function point(event) {
    const matrix = svg.current.getScreenCTM();
    return new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
  }

  function start(event, run, corner) {
    if (event.button !== 0) return;
    onSelect(run.id);
    svg.current.setPointerCapture(event.pointerId);
    gesture.current = { run, corner, pointer: event.pointerId, from: point(event) };
  }

  function move(event) {
    const drag = gesture.current;
    if (drag?.pointer !== event.pointerId) return;
    const { run, corner, from } = drag;
    const to = point(event);
    const mode = event.shiftKey ? 'off' : snap;
    const dx = to.x - from.x, dz = to.y - from.y;
    if (corner === undefined) {
      onChange(run.id, { x: clamp(run.x + snapMillimeters(dx, mode, 10), slabLimits.position),
        z: clamp(run.z + snapMillimeters(dz, mode, 10), slabLimits.position) });
      return;
    }
    const [u, v] = slabPoint(dx, dz, -run.angle);
    const signX = corner === 1 || corner === 2 ? 1 : -1, signZ = corner >= 2 ? 1 : -1;
    const width = clamp(snapMillimeters(run.width + u * signX, mode, 10), slabLimits.size);
    const depth = clamp(snapMillimeters(run.depth + v * signZ, mode, 10), slabLimits.size);
    const [x, z] = slabPoint((width - run.width) * signX / 2, (depth - run.depth) * signZ / 2, run.angle, run.x, run.z);
    onChange(run.id, { x: clamp(x, slabLimits.position), z: clamp(z, slabLimits.position), width, depth });
  }

  function stop(event) {
    if (gesture.current?.pointer === event.pointerId) gesture.current = null;
  }

  const ring = run => slabRectangle(run).map(point => point.join(',')).join(' ');
  return <>
    <IconButton icon={Maximize} className="drawing-fit" label="Fit top view" onClick={onFit} />
    <svg ref={svg} viewBox={plan.join(' ')} role="img" aria-label="2D top view of the room and countertop sections"
      onPointerMove={move} onPointerUp={stop} onPointerCancel={stop} onLostPointerCapture={stop}>
      <defs>
        <pattern id={gridId} width={grid} height={grid} patternUnits="userSpaceOnUse">
          <path d={`M ${grid} 0 H 0 V ${grid}`} fill="none" stroke="#dcd8ca" strokeWidth={scale} />
        </pattern>
        <pattern id={patternId} width="700" height="700" patternUnits="userSpaceOnUse">
          <image href={granitePreview(material)} width="700" height="700" />
        </pattern>
      </defs>
      <rect x={-room.width / 2} y={-room.depth / 2} width={room.width} height={room.depth} fill="#faf8f1" stroke="#c3bcad" vectorEffect="non-scaling-stroke" />
      <rect x={plan[0]} y={plan[1]} width={plan[2]} height={plan[3]} fill={`url(#${gridId})`} />
      <g stroke="#777466" strokeWidth={scale * 2.4}>
        {walls.map(([[x1, y1], [x2, y2]], index) => <line key={index} x1={x1} y1={y1} x2={x2} y2={y2} />)}
      </g>
      {models.map(model => <polygon key={model.id} points={ring(model)} fill={model.base ? '#e4dccc' : '#eeebe2'} stroke="#a8a08f" vectorEffect="non-scaling-stroke"><title>{model.name}</title></polygon>)}
      {levels.flatMap(level => level.polygons.map((polygon, index) => <path key={`${level.top}-${index}`} d={svgPath(polygon)} fill={`url(#${patternId})`} fillRule="evenodd"
        fillOpacity="0.84" stroke="#40392f" strokeWidth="1.2" vectorEffect="non-scaling-stroke" />))}
      {runs.map(run => <polygon key={run.id} className="slab-section" points={ring(run)} fill="transparent" stroke="#fffbef" strokeOpacity="0.7"
        strokeDasharray="3 4" vectorEffect="non-scaling-stroke" onPointerDown={event => start(event, run)} />)}
      {chosen && <g>
        <polygon className="slab-section" points={ring(chosen)} fill="#ffcb8032" stroke="#ad572f" strokeWidth="2" vectorEffect="non-scaling-stroke"
          onPointerDown={event => start(event, chosen)} />
        {corners.map(([x, z], index) => <rect className="slab-handle" key={index} x={x - handleSize / 2} y={z - handleSize / 2} width={handleSize}
          height={handleSize} rx={scale * 2} fill="#fff8ea" stroke="#a94f29" vectorEffect="non-scaling-stroke" onPointerDown={event => start(event, chosen, index)} />)}
      </g>}
    </svg>
  </>;
}

export function GraniteWorkspace({ project, item, snap, saveControls, onBack, onGenerate }) {
  const { room, items } = project;
  const granite = item?.type === builtGraniteType ? item : items.find(model => model.type === builtGraniteType);
  const [runs, setRuns] = useState(() => draftRuns(granite ? savedGraniteRuns(items) : detectGraniteRuns(items, catalogById)));
  const [selected, setSelected] = useState(runs[0]?.id);
  const [material, setMaterial] = useState(granite?.granite ?? 'black-granite');
  const [thickness, setThickness] = useState(granite?.height ?? 30);
  const [feedback, setFeedback] = useState('');
  const walls = useMemo(() => planWalls(room), [room]);
  const models = useMemo(() => items.filter(model => model.type !== builtGraniteType && (model.elevation === 0 || supportsGranite(model, catalogById)))
    .map(model => ({ ...model, angle: model.rotation, base: supportsGranite(model, catalogById) })), [items]);
  const [plan, setPlan] = useState(() => fitPlan(room, walls, models, runs));
  const shape = useMemo(() => {
    try { return { levels: graniteLevels(runs) }; }
    catch { return { levels: [], error: 'Adjust overlapping edges or slightly change the angle of a section.' }; }
  }, [runs]);
  const chosen = runs.find(run => run.id === selected);
  const problem = shape.error ?? (runs.some(run => run.top < thickness) ? 'Raise the top elevation or reduce the slab thickness.' : '');
  const pieceCount = shape.levels.reduce((count, level) => count + level.polygons.length, 0);

  function detect() {
    const detected = draftRuns(detectGraniteRuns(items, catalogById));
    setRuns(detected);
    setSelected(detected[0]?.id);
    setPlan(fitPlan(room, walls, models, detected));
    setFeedback(detected.length ? '' : 'Add a base cabinet in the kitchen or draw a section here.');
  }

  function addRun() {
    const [x, z, width, depth] = plan;
    const run = { id: crypto.randomUUID(), x: clamp(Math.round(x + width / 2), slabLimits.position), z: clamp(Math.round(z + depth / 2), slabLimits.position),
      width: 1200, depth: 620, angle: 0, top: chosen?.top ?? 900 };
    setRuns(current => [...current, run]);
    setSelected(run.id);
    setFeedback('');
  }

  function changeRun(id, changes) {
    setRuns(current => current.map(run => run.id === id ? { ...run, ...changes } : run));
  }

  function removeRun() {
    const rest = runs.filter(run => run.id !== selected);
    setRuns(rest);
    setSelected(rest[0]?.id);
  }

  function generate() {
    try {
      const pieces = granitePieces(shape.levels, { material, thickness });
      if (pieces.length) onGenerate(pieces);
    } catch {
      setFeedback('The slab could not be generated. Adjust the section outlines and try again.');
    }
  }

  return <DrawingWorkspace title="Build granite" subtitle="2D top view" project={project.name} backLabel="Back to kitchen" onBack={onBack} saveControls={saveControls}
    action={<button className="button primary" type="button" disabled={!pieceCount || Boolean(problem)} onClick={generate}><Layers2 size={17} /> Generate</button>}
    drawing={<GranitePlan plan={plan} room={room} walls={walls} models={models} runs={runs} levels={shape.levels} selected={selected} material={material}
      snap={snap} onSelect={setSelected} onChange={changeRun} onFit={() => setPlan(fitPlan(room, walls, models, runs))} />}
    drawingFooter={<><span><Layers2 size={15} /> {pieceCount} {pieceCount === 1 ? 'slab' : 'slabs'} · {measured(thickness)} mm thick</span>
      <span>{chosen ? 'Drag a section to move it. Drag a corner to resize.' : 'Detect from cabinets or add a section to start.'}</span></>}>
    <section className="inspect-section">
      <h2>Slab layout</h2>
      <div className="drawing-actions">
        <button className="button secondary" type="button" onClick={detect}><ScanLine size={16} /> Detect from cabinets</button>
        <button className="button secondary" type="button" disabled={runs.length >= maxSlabRuns} onClick={addRun}><Plus size={16} /> Add section</button>
      </div>
      {(problem || feedback) && <p className="drawing-feedback" role="status">{problem || feedback}</p>}
    </section>
    {chosen && <section className="inspect-section">
      <h2>Section dimensions <IconButton icon={Trash2} label="Remove section" size={16} className="delete-button" onClick={removeRun} /></h2>
      <FinishSelect label="Slab section" value={selected} options={sectionOptions(runs)} onChange={setSelected} />
      <div className="dimension-grid drawing-fields">
        {[['width', 'Width', 'size'], ['depth', 'Depth', 'size'], ['x', 'Center X', 'position'], ['z', 'Center Z', 'position'], ['top', 'Top elevation', 'top']]
          .map(([field, label, limit]) => <NumberField key={field} label={label} value={measured(chosen[field])}
            min={slabLimits[limit][0]} max={slabLimits[limit][1]} onChange={value => changeRun(selected, { [field]: value })} />)}
        <NumberField label="Angle" value={chosen.angle} unit="°" onChange={angle => changeRun(selected, { angle })} />
      </div>
    </section>}
    <section className="inspect-section">
      <h2>Granite finish</h2>
      <div className="drawing-swatches granite-swatches" role="group" aria-label="Granite texture">
        {Object.entries(graniteMaterials).map(([id, { name }]) => <button key={id} type="button" aria-pressed={material === id} onClick={() => setMaterial(id)}>
          <span style={{ backgroundImage: `url(${granitePreview(id)})` }} /><span>{name}</span>
        </button>)}
      </div>
      <NumberField label="Slab thickness" value={thickness} min={slabLimits.thickness[0]} max={slabLimits.thickness[1]} onChange={setThickness} />
    </section>
  </DrawingWorkspace>;
}
