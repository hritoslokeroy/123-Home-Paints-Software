import { Box, Check, Crosshair, DoorClosed, DoorOpen, Layers3, Plus, Trash2 } from 'lucide-react';
import { drawerRatioLimit, hasCabinetParts, partOffset, partOffsetLimit } from './cabinet-parts.js';
import { catalogById, finishById, finishes } from './design.js';
import { FinishSelect, IconButton, NumberField, sizeFields } from './EditorFields.jsx';
import { canFitCountertop, countertopMaterials, countertopOverhangLimit, countertopSettings, maxCountertopThickness, sinkEnabled } from './surface-options.js';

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

export function ModelSettings({ item, thumbnails, focusSelection, updateItem, cabinet, remove, children }) {
  const template = catalogById[item.type];
  const ratios = item.drawerRatios ?? template.drawerRatios;
  const focusLabel = hasCabinetParts(template) ? 'Focus cabinet' : 'Focus selected object';
  return <>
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
        {!template.appliance && !template.furniture && <div className="board-field"><NumberField label="Board thickness" value={item.thickness} min={9} max={30} onChange={value => updateItem(item.id, { thickness: value })} /></div>}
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
      {children}
    </>}
  </>;
}
