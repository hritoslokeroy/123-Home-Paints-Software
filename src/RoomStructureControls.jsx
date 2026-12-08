import { Plus, Trash2 } from 'lucide-react';
import { FinishSelect, NumberField } from './EditorFields.jsx';
import { beamOffsetLimit, perimeterRun, perimeterWalls, roomPositionLimit, roomStructure, structureLimits, wallEndChange } from './room-structure.js';

const beamDirections = { x: { name: 'Along room width' }, z: { name: 'Along room depth' } };

export function RoomStructureControls({ room, updateRoom, selection, onSelect, onTransform, wallsLocked }) {
  const structure = roomStructure(room);
  const pillars = structure.pillars ?? [];
  const select = (kind, id) => onSelect({ kind, id });
  const selected = (list, kind) => list.find(entry => selection?.kind === kind && entry.id === selection.id) ?? list.at(-1);
  const wall = selected(structure.partitions, 'partitions');
  const beam = selected(structure.beams, 'beams');
  const pillar = selected(pillars, 'pillars');
  const perimeter = selection?.kind === 'perimeter' && structure.perimeter[selection.id] ? perimeterRun(room, selection.id) : null;
  const offsetLimit = beam && beamOffsetLimit(room, beam);
  const update = changes => updateRoom({ structure: { ...structure, ...changes } });
  const updateEntry = (list, id, changes) => update({
    [list]: structure[list].map(entry => entry.id === id ? { ...entry, ...changes } : entry),
  });
  function remove(list, id) {
    const changes = { structure: { ...structure, [list]: structure[list].filter(entry => entry.id !== id) } };
    if (list === 'partitions' && room.wallFinishes?.[id]) {
      changes.wallFinishes = { ...room.wallFinishes };
      delete changes.wallFinishes[id];
    }
    updateRoom(changes);
    if (selection?.kind === list && selection.id === id) onSelect(null);
  }

  function addWall() {
    const id = crypto.randomUUID();
    const length = Math.round(room.width * 0.36);
    const z = Math.min(Math.round(room.depth / 2 - 300), structure.partitions.length * 300);
    update({ partitions: [...structure.partitions, { id, length, thickness: structure.wallThickness, x: 0, z, angle: 0 }] });
    select('partitions', id);
  }

  function addBeam() {
    const id = crypto.randomUUID();
    const offset = Math.min(Math.round(room.depth / 2 - 300), structure.beams.length * 550);
    update({ ceiling: true, beams: [...structure.beams, { id, axis: 'x', width: 220, drop: 260, offset }] });
    select('beams', id);
  }

  function addPillar() {
    const id = crypto.randomUUID();
    const width = 350, depth = 350;
    const x = Math.min(roomPositionLimit(room, 'x', width), Math.round(room.width * 0.21) + pillars.length * 400);
    const z = Math.round(room.depth * 0.22);
    update({ pillars: [...pillars, { id, width, depth, x, z }] });
    select('pillars', id);
  }

  function editWall(field, value) {
    updateEntry('partitions', wall.id, { [field]: value });
  }

  function editBeam(field, value) {
    const updated = { ...beam, [field]: value };
    const limit = beamOffsetLimit(room, updated);
    updateEntry('beams', beam.id, { ...updated, offset: Math.max(-limit, Math.min(limit, updated.offset)) });
  }

  function editPillar(field, value) {
    const next = { ...pillar, [field]: value };
    const xLimit = roomPositionLimit(room, 'x', next.width), zLimit = roomPositionLimit(room, 'z', next.depth);
    const x = Math.max(-xLimit, Math.min(xLimit, next.x));
    const z = Math.max(-zLimit, Math.min(zLimit, next.z));
    updateEntry('pillars', pillar.id, { ...next, x, z });
  }

  return <>
    <fieldset className="room-wall-fields" disabled={wallsLocked}>
      <section className="inspect-section">
        <h3>Perimeter walls</h3>
        <div className="structure-checks">
          {Object.entries(perimeterWalls).map(([id, { name }]) => <label className={`toggle-field${selection?.kind === 'perimeter' && selection.id === id ? ' selected-structure' : ''}`} key={id}>
            <input type="checkbox" checked={structure.perimeter[id]}
              onChange={event => update({ perimeter: { ...structure.perimeter, [id]: event.target.checked } })} /> {name}
          </label>)}
        </div>
        {perimeter && <div className="wall-end-fields">
          <div className="dimension-grid placement">
            <NumberField label="Start position" value={perimeter.start} min={structureLimits.wallEnd[0]} max={perimeter.end - 1}
              onChange={value => onTransform(selection, wallEndChange(room, selection.id, 'start', value))} />
            <NumberField label="End position" value={perimeter.end} min={perimeter.start + 1} max={structureLimits.wallEnd[1]}
              onChange={value => onTransform(selection, wallEndChange(room, selection.id, 'end', value))} />
            <NumberField label="Wall angle" value={perimeter.angle} unit="°" onChange={angle => onTransform(selection, { angle })} />
          </div>
          <p className="structure-hint">{perimeter.length} mm long.{!wallsLocked && ' Drag either end handle to resize.'}</p>
        </div>}
        <div className="structure-number">
          <NumberField label="Wall thickness" value={structure.wallThickness} min={structureLimits.thickness[0]} max={structureLimits.thickness[1]}
            onChange={wallThickness => update({ wallThickness })} />
        </div>
      </section>
      <section className="inspect-section">
        <h3>Interior walls <button className="button secondary structure-add" type="button" onClick={addWall}><Plus size={14} /> Add wall</button></h3>
        {wall && <>
          <label className="surface-field"><span>Interior wall</span>
            <select className="select-input" aria-label="Interior wall" value={wall.id} onChange={event => select('partitions', event.target.value)}>
              {structure.partitions.map((entry, index) => <option key={entry.id} value={entry.id}>Wall {index + 1}</option>)}
            </select>
          </label>
          <div className="dimension-grid placement" key={wall.id}>
            <NumberField label="Wall length" value={wall.length} min={structureLimits.wallLength[0]} max={structureLimits.wallLength[1]} onChange={value => editWall('length', value)} />
            <NumberField label="Partition thickness" value={wall.thickness} min={structureLimits.thickness[0]} max={structureLimits.thickness[1]} onChange={value => editWall('thickness', value)} />
            <NumberField label="Wall X position" value={Math.round(wall.x)} min={structureLimits.partitionPosition[0]} max={structureLimits.partitionPosition[1]} onChange={value => editWall('x', value)} />
            <NumberField label="Wall Z position" value={Math.round(wall.z)} min={structureLimits.partitionPosition[0]} max={structureLimits.partitionPosition[1]} onChange={value => editWall('z', value)} />
            <NumberField label="Wall angle" value={wall.angle} unit="°" onChange={value => editWall('angle', value)} />
          </div>
          <button className="button secondary structure-remove" type="button" onClick={() => remove('partitions', wall.id)}><Trash2 size={14} /> Remove wall</button>
        </>}
      </section>
    </fieldset>
    <section className="inspect-section">
      <h3>Pillars <button className="button secondary structure-add" type="button" onClick={addPillar}><Plus size={14} /> Add pillar</button></h3>
      {pillar && <>
        <label className="surface-field"><span>Pillar</span>
          <select className="select-input" aria-label="Pillar" value={pillar.id} onChange={event => select('pillars', event.target.value)}>
            {pillars.map((entry, index) => <option key={entry.id} value={entry.id}>Pillar {index + 1}</option>)}
          </select>
        </label>
        <div className="dimension-grid placement" key={pillar.id}>
          <NumberField label="Pillar width" value={pillar.width} min={structureLimits.pillarSpan[0]} max={structureLimits.pillarSpan[1]} onChange={value => editPillar('width', value)} />
          <NumberField label="Pillar depth" value={pillar.depth} min={structureLimits.pillarSpan[0]} max={structureLimits.pillarSpan[1]} onChange={value => editPillar('depth', value)} />
          {[['x', 'X', pillar.width], ['z', 'Z', pillar.depth]].map(([axis, label, size]) => {
            const limit = roomPositionLimit(room, axis, size);
            return <NumberField key={axis} label={`Pillar ${label} position`} value={pillar[axis]} min={-limit} max={limit} onChange={value => editPillar(axis, value)} />;
          })}
          <NumberField label="Pillar angle" value={pillar.angle ?? 0} unit="°" onChange={value => editPillar('angle', value)} />
        </div>
        <button className="button secondary structure-remove" type="button" onClick={() => remove('pillars', pillar.id)}><Trash2 size={14} /> Remove pillar</button>
      </>}
    </section>
    <section className="inspect-section">
      <h3>Floor and ceiling</h3>
      <div className="structure-checks">
        <label className="toggle-field"><input type="checkbox" checked={structure.floor} onChange={event => update({ floor: event.target.checked })} /> Floor</label>
        <label className="toggle-field"><input type="checkbox" checked={structure.ceiling} onChange={event => update({ ceiling: event.target.checked })} /> Ceiling</label>
      </div>
    </section>
    <section className="inspect-section">
      <h3>Ceiling beams <button className="button secondary structure-add" type="button" onClick={addBeam}><Plus size={14} /> Add beam</button></h3>
      {beam && <>
        <label className="surface-field"><span>Ceiling beam</span>
          <select className="select-input" aria-label="Ceiling beam" value={beam.id} onChange={event => select('beams', event.target.value)}>
            {structure.beams.map((entry, index) => <option key={entry.id} value={entry.id}>Beam {index + 1}</option>)}
          </select>
        </label>
        <FinishSelect label="Beam direction" options={beamDirections} value={beam.axis} onChange={value => editBeam('axis', value)} />
        <div className="dimension-grid placement" key={beam.id}>
          <NumberField label="Beam width" value={beam.width} min={structureLimits.beamWidth[0]} max={structureLimits.beamWidth[1]} onChange={value => editBeam('width', value)} />
          <NumberField label="Beam drop" value={beam.drop} min={structureLimits.beamDrop[0]} max={structureLimits.beamDrop[1]} onChange={value => editBeam('drop', value)} />
          <NumberField label="Beam offset" value={beam.offset} min={-offsetLimit}
            max={offsetLimit} onChange={value => editBeam('offset', value)} />
          <NumberField label="Beam angle" value={beam.angle ?? 0} unit="°" onChange={value => editBeam('angle', value)} />
        </div>
        <button className="button secondary structure-remove" type="button" onClick={() => remove('beams', beam.id)}><Trash2 size={14} /> Remove beam</button>
      </>}
    </section>
  </>;
}
