import { useMemo, useState } from 'react';
import { Box, DoorClosed, PanelsLeftBottom, Redo2, Rows3, SplitSquareHorizontal, SplitSquareVertical, Undo2, X } from 'lucide-react';
import { adjustCabinetPanelGap, cabinetInteriorLayout, setCabinetCompartmentFront, splitCabinetCompartment } from './cabinet-interior.js';
import { catalogById } from './design.js';
import { DrawingWorkspace, measured } from './DrawingWorkspace.jsx';
import { IconButton } from './EditorFields.jsx';
import { CabinetInteriorPerspective } from './CabinetInteriorPerspective.jsx';
import './cabinet-interior-editor.css';

const sides = { left: 'Left', right: 'Right', top: 'Top', bottom: 'Bottom', front: 'Front', back: 'Back' };
const frontNames = { door: 'Door', drawer: 'Drawer' };
const panelName = panel => panel.name ?? (panel.orientation === 'horizontal' ? 'Shelf panel' : 'Divider panel');
const zoneName = index => `Compartment ${index + 1}`;
const zoneSize = zone => `${measured(zone.right - zone.left)} × ${measured(zone.top - zone.bottom)} mm`;

function initialSelection(layout, partId, point) {
  const panel = partId && layout.panels.find(entry => entry.partId === partId);
  if (panel) return panel.id;
  const compartment = /^interior-(c[0-9]{2}[ab]*)-(?:door|drawer)$/.exec(partId)?.[1];
  if (compartment && layout.compartments.some(zone => zone.id === compartment)) return compartment;
  if (!point) return undefined;
  let closest;
  let distance = Infinity;
  for (const zone of layout.compartments) {
    const horizontal = Math.max(zone.left - point.x, 0, point.x - zone.right);
    const vertical = Math.max(zone.bottom - point.y, 0, point.y - zone.top);
    const gap = Math.hypot(horizontal, vertical);
    if (gap < distance) {
      closest = zone.id;
      distance = gap;
    }
  }
  return closest;
}

function InteriorGapValue({ gap, onChange, withSide = false }) {
  const [editing, setEditing] = useState(false);
  const label = `${sides[gap.side]} gap`;
  const value = measured(gap.value);
  if (!editing) return <button type="button" className="interior-gap-value" title={`${label} · Click to edit`}
    aria-label={`${label}, ${value} mm`} onClick={() => setEditing(true)}>
    {withSide && <span>{sides[gap.side]}</span>}{value} mm
  </button>;
  return <span className="interior-gap-value interior-gap-edit">
    <input type="number" inputMode="decimal" step="any" min={gap.min} max={gap.max} aria-label={label}
      autoFocus defaultValue={value} onFocus={event => event.currentTarget.select()}
      onBlur={event => {
        const raw = event.currentTarget.value;
        const amount = Number(raw);
        if (raw !== '' && Number.isFinite(amount) && amount !== value) onChange(gap.side, amount);
        setEditing(false);
      }} onKeyDown={event => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          event.currentTarget.value = '';
          event.currentTarget.blur();
        }
        if (event.key === 'Enter') event.currentTarget.blur();
      }} />
    <span>mm</span>
  </span>;
}

function gapGuide(panel, gap, x, y) {
  const value = gap.value;
  const left = x(panel.left), right = x(panel.right), top = y(panel.top), bottom = y(panel.bottom);
  if (gap.side === 'left' || gap.side === 'right') {
    const isLeft = gap.side === 'left';
    const from = isLeft ? x(panel.left - value) : right;
    const to = isLeft ? left : x(panel.right + value);
    const level = isLeft ? 50 : 24;
    return {
      line: `M ${from} ${level - 4} v 8 M ${from} ${level} H ${to} m 0 -4 v 8`,
      witness: `M ${from} ${level + 4} V ${top} M ${to} ${level + 4} V ${top}`,
      labelX: (from + to) / 2,
      labelY: level,
    };
  }
  const isTop = gap.side === 'top';
  const from = isTop ? y(panel.top + value) : bottom;
  const to = isTop ? top : y(panel.bottom - value);
  const level = isTop ? 108 : 712;
  const edge = isTop ? left : right;
  return {
    line: `M ${level - 4} ${from} h 8 M ${level} ${from} V ${to} m -4 0 h 8`,
    witness: `M ${level} ${from} H ${edge} M ${level} ${to} H ${edge}`,
    labelX: isTop ? 59 : 761,
    labelY: (from + to) / 2,
  };
}

function FrontMark({ frontType, width, height }) {
  const center = width / 2;
  return <g className="interior-front-mark" aria-hidden="true">
    <rect x="4" y="4" width={Math.max(0, width - 8)} height={Math.max(0, height - 8)} rx="3" />
    {frontType === 'drawer'
      ? <path d={`M ${center - 9} 12 h 18`} />
      : <path d={`M ${width - 12} ${height / 2 - 7} v 14`} />}
  </g>;
}

function CabinetElevation({ item, layout, selected, onSelect, onGap }) {
  const scale = Math.min(560 / item.width, 400 / item.height);
  const width = item.width * scale, height = item.height * scale;
  const left = (820 - width) / 2, top = (550 - height) / 2;
  const x = value => 410 + value * scale;
  const y = value => top + height - value * scale;
  const selectedPanel = layout.panels.find(panel => panel.id === selected);
  const keySelect = (event, id) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onSelect(id);
    }
  };

  return <svg viewBox="0 0 820 550" aria-label={`${item.name} interior front elevation`}>
    <rect className="interior-case-shadow" x={left + 5} y={top + 7} width={width} height={height} rx="2" />
    <rect className="interior-case" x={left} y={top} width={width} height={height} />
    <rect className="interior-opening" x={x(layout.bounds.left)} y={y(layout.bounds.top)}
      width={(layout.bounds.right - layout.bounds.left) * scale} height={(layout.bounds.top - layout.bounds.bottom) * scale} />
    {layout.compartments.map((zone, index) => {
      const w = (zone.right - zone.left) * scale, h = (zone.top - zone.bottom) * scale;
      const active = zone.id === selected;
      const label = [zoneName(index), zoneSize(zone), frontNames[zone.frontType]].filter(Boolean).join(', ');
      return <g key={zone.id} className="interior-zone" transform={`translate(${x(zone.left)} ${y(zone.top)})`}
        role="button" tabIndex={0} aria-pressed={active} aria-label={label}
        onClick={() => onSelect(zone.id)} onKeyDown={event => keySelect(event, zone.id)}>
        <rect className="interior-zone-body" width={w} height={h} />
        {zone.frontType && w > 16 && h > 18 && <FrontMark frontType={zone.frontType} width={w} height={h} />}
        {w > 86 && h > 30 && <text x={w / 2} y={h / 2} textAnchor="middle" dominantBaseline="middle">
          {zone.frontType ? frontNames[zone.frontType] : zoneName(index)}
        </text>}
      </g>;
    })}
    {layout.panels.map(panel => {
      const active = panel.id === selected;
      const w = (panel.right - panel.left) * scale, h = (panel.top - panel.bottom) * scale;
      return <g key={panel.id} className="interior-panel" transform={`translate(${x(panel.left)} ${y(panel.top)})`}
        data-active={active} role="button" tabIndex={0} aria-label={panelName(panel)} aria-pressed={active}
        onClick={() => onSelect(panel.id)} onKeyDown={event => keySelect(event, panel.id)}>
        <rect className="interior-panel-hit" x={Math.min(0, (w - 16) / 2)} y={Math.min(0, (h - 16) / 2)}
          width={Math.max(16, w)} height={Math.max(16, h)} />
        <rect className="interior-panel-body" width={w} height={h} />
      </g>;
    })}
    {selectedPanel?.gaps.filter(gap => gap.side !== 'front' && gap.side !== 'back').map(gap => {
      const guide = gapGuide(selectedPanel, gap, x, y);
      return <g className="interior-dimension" key={`${selectedPanel.id}:${gap.side}`}>
        <path className="interior-witness" d={guide.witness} />
        <path d={guide.line} />
        <foreignObject x={guide.labelX - 54} y={guide.labelY - 12} width="108" height="25">
          <InteriorGapValue gap={gap} onChange={onGap} withSide />
        </foreignObject>
      </g>;
    })}
  </svg>;
}

export function CabinetInteriorEditor({ item, snap, saveControls, onUpdate, onBack, initialPartId, initialPoint, onUndo, onRedo, canUndo, canRedo }) {
  const template = catalogById[item.type];
  const layout = useMemo(() => cabinetInteriorLayout(item, template), [item, template]);
  const [selection, setSelection] = useState(() => initialSelection(layout, initialPartId, initialPoint));
  const [perspective, setPerspective] = useState(false);
  const [selectedFront, setSelectedFront] = useState(null);
  const [visibility, setVisibility] = useState({ highlight: true, fronts: false });
  const compartments = layout?.compartments ?? [];
  const panels = layout?.panels ?? [];
  const addedPanels = panels.filter(panel => !panel.stock);
  const selectedPanel = panels.find(panel => panel.id === selection);
  const zoneIndex = Math.max(0, compartments.findIndex(zone => zone.id === selection));
  const zone = !selectedPanel && compartments[zoneIndex];
  const selected = selectedPanel?.id ?? zone?.id;

  function selectInterior(id, front = null) {
    setSelection(id);
    setSelectedFront(front);
  }

  function split(orientation) {
    const patch = splitCabinetCompartment(item, template, zone.id, orientation);
    if (!patch) return;
    const next = cabinetInteriorLayout({ ...item, ...patch }, template);
    const added = next.panels.find(panel => !panel.stock && !panels.some(previous => previous.id === panel.id));
    if (added) selectInterior(added.id);
    onUpdate(patch);
  }

  function setFront(type) {
    const patch = setCabinetCompartmentFront(item, template, zone.id, type);
    if (patch) onUpdate(patch);
  }

  function setGap(side, value) {
    const patch = adjustCabinetPanelGap(item, template, selectedPanel.id, side, value);
    if (patch) onUpdate(patch);
  }

  const view = perspective ? '3D perspective' : 'Front elevation';
  return <DrawingWorkspace title="Cabinet Internal Editor" subtitle={view} project={item.name} backLabel="Back to kitchen" onBack={onBack} saveControls={saveControls}
    action={<>
      <div className="view-modes interior-views" role="group" aria-label="Interior view">
        <button type="button" className={!perspective ? 'active' : ''} aria-pressed={!perspective} onClick={() => setPerspective(false)}>
          <PanelsLeftBottom size={15} /> Front elevation
        </button>
        <button type="button" className={perspective ? 'active' : ''} aria-pressed={perspective} onClick={() => setPerspective(true)}>
          <Box size={15} /> 3D perspective
        </button>
      </div>
      {(onUndo || onRedo) && <div className="history-buttons">
        {onUndo && <IconButton icon={Undo2} label="Undo interior edit" disabled={!canUndo} onClick={onUndo} />}
        {onRedo && <IconButton icon={Redo2} label="Redo interior edit" disabled={!canRedo} onClick={onRedo} />}
      </div>}
    </>}
    drawing={perspective ? <CabinetInteriorPerspective item={item} panel={selectedPanel} snap={snap} onGap={setGap}
      selectedFront={selectedFront} visibility={visibility} setVisibility={setVisibility}
      onSelect={(partId, point, front) => selectInterior(initialSelection(layout, front ?? partId, point), front)} />
      : compartments.length ? <CabinetElevation item={item} layout={layout} selected={selected} onSelect={selectInterior} onGap={setGap} />
        : <p className="drawing-empty">This cabinet has no editable interior space.</p>}
    drawingFooter={<><span><PanelsLeftBottom size={15} /> {item.width} × {item.height} × {item.depth} mm</span>
      <span>{perspective ? 'Drag the background to orbit. Select a panel, then drag it to move.'
        : `${compartments.length} ${compartments.length === 1 ? 'compartment' : 'compartments'}`}</span></>}>
    {compartments.length > 0 && <section className="inspect-section">
      <h2>Interior selection</h2>
      <label className="surface-field"><span>{selectedPanel ? panelName(selectedPanel) : zoneSize(zone)}</span>
        <select className="select-input interior-selection" aria-label="Interior selection" value={selected} onChange={event => selectInterior(event.target.value)}>
          <optgroup label="Compartments">{compartments.map((entry, index) => <option key={entry.id} value={entry.id}>{zoneName(index)}</option>)}</optgroup>
          {panels.length > 0 && <optgroup label="Panels">{panels.map(entry => <option key={entry.id} value={entry.id}>
            {entry.name ?? `${panelName(entry)} ${addedPanels.indexOf(entry) + 1}`}
          </option>)}</optgroup>}
        </select>
      </label>
    </section>}
    {zone && <>
      <section className="inspect-section">
        <h2>Subdivide compartment</h2>
        <div className="drawing-actions">
          <button type="button" className="button secondary" disabled={!zone.canSplit.horizontal} onClick={() => split('horizontal')}>
            <SplitSquareVertical size={16} /> Add horizontal panel
          </button>
          <button type="button" className="button secondary" disabled={!zone.canSplit.vertical} onClick={() => split('vertical')}>
            <SplitSquareHorizontal size={16} /> Add vertical panel
          </button>
        </div>
      </section>
      <section className="inspect-section">
        <h2>Compartment front</h2>
        <div className="drawing-actions">
          <button type="button" className="button secondary" aria-pressed={zone.frontType === 'door'}
            disabled={!zone.canAddFront.door || zone.frontType === 'door'} onClick={() => setFront('door')}><DoorClosed size={16} /> Add door</button>
          <button type="button" className="button secondary" aria-pressed={zone.frontType === 'drawer'}
            disabled={!zone.canAddFront.drawer || zone.frontType === 'drawer'} onClick={() => setFront('drawer')}><Rows3 size={16} /> Add drawer</button>
          {zone.frontType && <button type="button" className="button secondary" onClick={() => setFront(null)}><X size={16} /> Remove {frontNames[zone.frontType].toLowerCase()}</button>}
        </div>
      </section>
    </>}
    {selectedPanel && <section className="inspect-section">
      <h2>Panel gaps</h2>
      <div className="interior-gap-fields">{selectedPanel.gaps.map(gap => <div key={`${selectedPanel.id}:${gap.side}`}>
        <span>{sides[gap.side]} gap</span><InteriorGapValue gap={gap} onChange={setGap} />
      </div>)}</div>
    </section>}
  </DrawingWorkspace>;
}
