import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { FinishSelect, NumberField } from './EditorFields.jsx';
import { beamFootprint, beamOffsetLimit, perimeterWallNames, roomStructure, structureLimits } from './room-structure.js';

const beamDirections = { x: { name: 'Along room width' }, z: { name: 'Along room depth' } };

export function RoomStructureControls({ room, updateRoom }) {
  const structure = roomStructure(room);
  const [wallId, setWallId] = useState(null);
  const [beamId, setBeamId] = useState(null);
  const wall = structure.partitions.find(entry => entry.id === wallId) ?? structure.partitions.at(-1);
  const beam = structure.beams.find(entry => entry.id === beamId) ?? structure.beams.at(-1);
  const beamSpan = beam && beamFootprint(room, beam);
  const offsetLimit = beam && beamOffsetLimit(room, beam);
  const update = changes => updateRoom({ structure: { ...structure, ...changes } });
  const updateEntry = (list, id, changes) => update({
    [list]: structure[list].map(entry => entry.id === id ? { ...entry, ...changes } : entry),
  });
  const remove = (list, id) => update({ [list]: structure[list].filter(entry => entry.id !== id) });

  function addWall() {
    const id = crypto.randomUUID();
    const length = Math.round(room.width * 0.36);
    const z = Math.min(Math.round(room.depth / 2 - 300), structure.partitions.length * 300);
    update({ partitions: [...structure.partitions, { id, length, thickness: structure.wallThickness, x: 0, z, angle: 0 }] });
    setWallId(id);
  }

  function addBeam() {
    const id = crypto.randomUUID();
    const offset = Math.min(Math.round(room.depth / 2 - 300), structure.beams.length * 550);
    update({ ceiling: true, beams: [...structure.beams, { id, axis: 'x', width: 220, drop: 260, offset }] });
    setBeamId(id);
  }

  function editWall(field, value) {
    updateEntry('partitions', wall.id, { [field]: value });
  }

  function editBeam(field, value) {
    const updated = { ...beam, [field]: value };
    const span = beamFootprint(room, updated);
    updateEntry('beams', beam.id, { ...updated, offset: updated.axis === 'x' ? span.z : span.x });
  }

  return <>
    <section className="inspect-section">
      <h3>Perimeter walls</h3>
      <div className="structure-checks">
        {Object.entries(perimeterWallNames).map(([id, label]) => <label className="toggle-field" key={id}>
          <input type="checkbox" checked={structure.perimeter[id]}
            onChange={event => update({ perimeter: { ...structure.perimeter, [id]: event.target.checked } })} /> {label}
        </label>)}
      </div>
      <div className="structure-number">
        <NumberField label="Wall thickness" value={structure.wallThickness} min={structureLimits.thickness[0]} max={structureLimits.thickness[1]}
          onChange={wallThickness => update({ wallThickness })} />
      </div>
    </section>
    <section className="inspect-section">
      <h3>Interior walls <button className="button secondary structure-add" type="button" onClick={addWall}><Plus size={14} /> Add wall</button></h3>
      {wall && <>
        <label className="surface-field"><span>Interior wall</span>
          <select className="select-input" aria-label="Interior wall" value={wall.id} onChange={event => setWallId(event.target.value)}>
            {structure.partitions.map((entry, index) => <option key={entry.id} value={entry.id}>Wall {index + 1}</option>)}
          </select>
        </label>
        <div className="dimension-grid placement" key={wall.id}>
          <NumberField label="Wall length" value={wall.length} min={structureLimits.wallLength[0]} max={structureLimits.wallLength[1]} onChange={value => editWall('length', value)} />
          <NumberField label="Partition thickness" value={wall.thickness} min={structureLimits.thickness[0]} max={structureLimits.thickness[1]} onChange={value => editWall('thickness', value)} />
          <NumberField label="Wall X position" value={wall.x} min={-room.width / 2} max={room.width / 2} onChange={value => editWall('x', value)} />
          <NumberField label="Wall Z position" value={wall.z} min={-room.depth / 2} max={room.depth / 2} onChange={value => editWall('z', value)} />
          <NumberField label="Wall angle" value={wall.angle} unit="°" onChange={value => editWall('angle', value)} />
        </div>
        <button className="button secondary structure-remove" type="button" onClick={() => remove('partitions', wall.id)}><Trash2 size={14} /> Remove wall</button>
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
          <select className="select-input" aria-label="Ceiling beam" value={beam.id} onChange={event => setBeamId(event.target.value)}>
            {structure.beams.map((entry, index) => <option key={entry.id} value={entry.id}>Beam {index + 1}</option>)}
          </select>
        </label>
        <FinishSelect label="Beam direction" options={beamDirections} value={beam.axis} onChange={value => editBeam('axis', value)} />
        <div className="dimension-grid placement" key={beam.id}>
          <NumberField label="Beam width" value={beam.width} min={structureLimits.beamWidth[0]} max={structureLimits.beamWidth[1]} onChange={value => editBeam('width', value)} />
          <NumberField label="Beam drop" value={beam.drop} min={structureLimits.beamDrop[0]} max={structureLimits.beamDrop[1]} onChange={value => editBeam('drop', value)} />
          <NumberField label="Beam offset" value={beam.axis === 'x' ? beamSpan.z : beamSpan.x} min={-offsetLimit}
            max={offsetLimit} onChange={value => editBeam('offset', value)} />
        </div>
        <button className="button secondary structure-remove" type="button" onClick={() => remove('beams', beam.id)}><Trash2 size={14} /> Remove beam</button>
      </>}
    </section>
  </>;
}
