import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { FinishSelect, NumberField } from './EditorFields.jsx';
import { fittedWindow, minimumWindowSize, perimeterRun, perimeterWalls, roomStructure, roomWindows, visibleRoomWindow, windowMargin, windowOffsetLimit, windowTemplates } from './room-structure.js';

export function RoomWindowControls({ room, staged, updateRoom, selection, onSelect }) {
  const structure = roomStructure(room);
  const windows = roomWindows(room, staged);
  const walls = Object.fromEntries(Object.entries(perimeterWalls).filter(([id]) => structure.perimeter[id]));
  const [lastWall, setLastWall] = useState('back');
  const currentWall = (selection?.kind === 'perimeter' || selection?.kind === 'windows') && walls[selection.id] ? selection.id : lastWall;
  const wall = walls[currentWall] ? currentWall : Object.keys(walls)[0];
  const run = wall && perimeterRun(room, wall);
  const canFit = run && run.length >= minimumWindowSize + 2 * windowMargin;
  const window = wall && visibleRoomWindow(room, wall, windows[wall]);
  const offsetLimit = window && windowOffsetLimit(room, wall, window.width);

  function saveWindow(next) {
    setLastWall(wall);
    const openings = { ...windows };
    if (next) openings[wall] = fittedWindow(room, wall, next);
    else delete openings[wall];
    updateRoom({ structure: { ...structure, windows: openings } });
    onSelect({ kind: next ? 'windows' : 'perimeter', id: wall });
  }

  function chooseTemplate(template) {
    const { width, height } = windowTemplates[template];
    saveWindow(window ? { ...window, template } : { template, width, height, sill: 1050, offset: run.center });
  }

  return <section className="inspect-section">
    <h3>Windows</h3>
    {wall ? <>
      <FinishSelect label="Wall for window" options={walls} value={wall} onChange={id => {
        setLastWall(id);
        onSelect({ kind: windows[id] ? 'windows' : 'perimeter', id });
      }} />
      {canFit ? <div className="window-templates" role="group" aria-label="Window templates">
        {Object.entries(windowTemplates).map(([key, template]) => <button key={key} className="window-template" type="button"
          onClick={() => chooseTemplate(key)} aria-pressed={window?.template === key}>
          <span className={`window-swatch ${key}`} aria-hidden="true" />{template.name}
        </button>)}
      </div> : <p className="structure-hint">A window needs at least {minimumWindowSize + 2 * windowMargin} mm of wall.</p>}
      {window && <>
        <div className="dimension-grid placement">
          <NumberField label="Window width" value={window.width} min={minimumWindowSize} max={run.length - 2 * windowMargin}
            onChange={width => saveWindow({ ...window, width })} />
          <NumberField label="Window height" value={window.height} min={minimumWindowSize} max={room.height - 2 * windowMargin}
            onChange={height => saveWindow({ ...window, height })} />
          <NumberField label="Window sill height" value={window.sill} min={windowMargin} max={room.height - window.height - windowMargin}
            onChange={sill => saveWindow({ ...window, sill })} />
          <NumberField label="Window offset" value={window.offset} min={run.center - offsetLimit} max={run.center + offsetLimit} onChange={offset => saveWindow({ ...window, offset })} />
        </div>
      </>}
      {windows[wall] && <button className="button secondary structure-remove" type="button" onClick={() => saveWindow(null)}><Trash2 size={14} /> Remove window</button>}
    </> : <p className="structure-hint">Enable a perimeter wall to add a window.</p>}
  </section>;
}
