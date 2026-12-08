import { useId, useState } from 'react';
import { Check, PanelsTopLeft } from 'lucide-react';
import { DrawingWorkspace, measured } from './DrawingWorkspace.jsx';
import { ColorField, FinishSelect, NumberField } from './EditorFields.jsx';
import { tilePreview } from './models.js';
import { perimeterRun, perimeterWalls, roomStructure, roomWindows, visibleRoomWindow, windowTemplates } from './room-structure.js';
import { defaultWallColor, tileLimits, wallTileLayouts, wallTilesFor, wallTileTextures } from './surface-options.js';

function WallElevation({ room, wall, finish, opening }) {
  const patternId = useId();
  const scale = Math.min(650 / wall.length, 380 / room.height);
  const width = wall.length * scale, height = room.height * scale;
  const x = (820 - width) / 2, y = (500 - height) / 2;
  const bandHeight = finish.height * scale;
  const bandTop = y + height - (finish.start + finish.height) * scale;
  const layout = wallTileLayouts[finish.layout];
  const tileWidth = 2 * finish.tileWidth * scale, tileHeight = 2 * finish.tileHeight * scale;
  const openingX = opening && x + (opening.offset - opening.width / 2 - wall.start) * scale;
  const openingY = opening && y + height - (opening.sill + opening.height) * scale;
  const glassWidth = opening?.width * scale, glassHeight = opening?.height * scale;
  const bars = opening && windowTemplates[opening.template];
  const turned = opening?.turns % 2;

  return <svg viewBox="0 0 820 500" role="img" aria-label={`${wall.name} elevation with ${layout.name.toLowerCase()}`}>
    {finish.layout !== 'none' && <defs>
      <pattern id={patternId} x={x} y={y + height - finish.start * scale} width={tileWidth} height={tileHeight} patternUnits="userSpaceOnUse">
        <rect width={tileWidth} height={tileHeight} fill={finish.color} />
        <image href={tilePreview(finish.texture, layout.staggered)} width={tileWidth} height={tileHeight} preserveAspectRatio="none" style={{ mixBlendMode: 'multiply' }} />
      </pattern>
    </defs>}
    <rect x={x} y={y} width={width} height={height} fill={room.wallColor ?? defaultWallColor} />
    {finish.layout !== 'none' && <rect x={x} y={bandTop} width={width} height={bandHeight} fill={`url(#${patternId})`} />}
    <rect x={x} y={y} width={width} height={height} fill="none" stroke="#796e5e" strokeWidth="1.25" />
    {opening && <g stroke="#666f6e" strokeWidth="1.5">
      <rect x={openingX} y={openingY} width={glassWidth} height={glassHeight} fill="#c7dfe3" />
      {(turned ? bars.transom : bars.mullion) && <path d={`M ${openingX + glassWidth / 2} ${openingY} v ${glassHeight}`} />}
      {(turned ? bars.mullion : bars.transom) && <path d={`M ${openingX} ${openingY + glassHeight / 2} h ${glassWidth}`} />}
    </g>}
    <g className="drawing-dimension">
      <path d={`M ${x} ${y + height + 15} v 16 m 0 -8 h ${width} m 0 -8 v 16 M ${x - 23} ${y} h 16 m -8 0 v ${height} m -8 0 h 16`} />
      <text x={x + width / 2} y={y + height + 44} textAnchor="middle">{measured(wall.length)} mm</text>
      <text transform={`translate(${x - 27} ${y + height / 2}) rotate(-90)`} textAnchor="middle">{room.height} mm</text>
      {finish.layout !== 'none' && <>
        <path d={`M ${x + width + 8} ${bandTop} h 16 m -8 0 v ${bandHeight} m -8 0 h 16`} />
        <text transform={`translate(${x + width + 34} ${bandTop + bandHeight / 2}) rotate(-90)`} textAnchor="middle">{finish.height} mm tiled</text>
      </>}
    </g>
  </svg>;
}

export function WallWorkspace({ project, selection, saveControls, backLabel, onBack, onApply }) {
  const { room, staged } = project;
  const structure = roomStructure(room);
  const walls = Object.fromEntries([
    ...Object.entries(perimeterWalls).filter(([id]) => structure.perimeter[id]).map(([id, wall]) => [id, { ...perimeterRun(room, id), name: wall.name }]),
    ...structure.partitions.map((wall, index) => [wall.id, { ...wall, start: -wall.length / 2, name: `Partition wall ${index + 1}`, partition: true }]),
  ]);
  const [wallId, setWallId] = useState(() => Object.hasOwn(walls, selection?.id) ? selection.id : Object.keys(walls)[0]);
  const [drafts, setDrafts] = useState({});
  const wall = walls[wallId];
  const finish = wall && (drafts[wallId] ?? wallTilesFor(room, staged, wallId, wall.partition));
  const opening = wall && !wall.partition && visibleRoomWindow(room, wallId, roomWindows(room, staged)[wallId]);
  const tiled = finish && finish.layout !== 'none';

  function revise(changes) {
    const next = { ...finish, ...changes };
    next.height = Math.min(next.height, room.height - next.start);
    setDrafts(current => ({ ...current, [wallId]: next }));
  }

  function chooseLayout(layout) {
    const choice = wallTileLayouts[layout];
    revise({ layout, ...(choice.width && { tileWidth: choice.width * 1000, tileHeight: choice.height * 1000 }) });
  }

  return <DrawingWorkspace title="Wall editor" subtitle="2D elevation" project={project.name} backLabel={backLabel} onBack={onBack} saveControls={saveControls}
    action={<button className="button primary" type="button" disabled={!wall} onClick={() => onApply(wallId, finish)}><Check size={17} /> Apply to wall</button>}
    drawing={wall ? <WallElevation room={room} wall={wall} finish={finish} opening={opening} /> : <p className="drawing-empty">Add or enable a wall in Room Setup.</p>}
    drawingFooter={wall && <><span><PanelsTopLeft size={15} /> {wall.name}</span><span>{tiled ? `${wallTileTextures[finish.texture].name} · ${finish.depth} mm tile depth` : 'No tiles'}</span></>}>
    {wall && <>
      <section className="inspect-section">
        <h2>Wall and layout</h2>
        <FinishSelect label="Wall" options={walls} value={wallId} onChange={setWallId} />
        <FinishSelect label="Tile layout" options={wallTileLayouts} value={finish.layout} onChange={chooseLayout} />
      </section>
      {tiled && <>
        <section className="inspect-section">
          <h2>Tile coverage</h2>
          <div className="dimension-grid drawing-fields">
            <NumberField label="Start above floor" value={finish.start} min={0} max={room.height - 1} onChange={start => revise({ start })} />
            <NumberField label="Tiled height" value={finish.height} min={1} max={room.height - finish.start} onChange={height => revise({ height })} />
          </div>
        </section>
        <section className="inspect-section">
          <h2>Tile dimensions</h2>
          <div className="dimension-grid drawing-fields">
            {[['tileWidth', 'Tile width'], ['tileHeight', 'Tile height'], ['depth', 'Tile depth']].map(([field, label]) =>
              <NumberField key={field} label={label} value={finish[field]} min={tileLimits[field][0]} max={tileLimits[field][1]}
                onChange={value => revise({ [field]: value })} />)}
          </div>
        </section>
        <section className="inspect-section">
          <h2>Tile texture</h2>
          <div className="drawing-swatches" role="group" aria-label="Tile texture">
            {Object.entries(wallTileTextures).map(([texture, { name }]) => <button key={texture} type="button" aria-pressed={finish.texture === texture} onClick={() => revise({ texture })}>
              <span style={{ backgroundColor: finish.color, backgroundImage: `url(${tilePreview(texture)})` }} /><span>{name}</span>
            </button>)}
          </div>
          <ColorField label="Tile color" value={finish.color} onChange={color => revise({ color })} />
        </section>
      </>}
    </>}
  </DrawingWorkspace>;
}
