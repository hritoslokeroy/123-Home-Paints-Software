import { Box, Crosshair, DoorClosed, DoorOpen, Layers3, Plus, Trash2 } from 'lucide-react';
import { drawerRatioLimit, hasCabinetParts, partDimensionLimits, partOffset, partOffsetLimit } from './cabinet-parts.js';
import { catalogById } from './design.js';
import { FinishSelect, IconButton, NumberField, sizeFields } from './EditorFields.jsx';
import { measured } from './DrawingWorkspace.jsx';
import { LaminateSelect } from './LaminateSelect.jsx';
import { modelDimensionLimits } from './model-dimensions.js';
import {
  canFitCountertop, countertopMaterials, countertopOverhangLimit, countertopSettings, graniteMaterials, maxCountertopThickness, minCountertopThickness, sinkEnabled,
} from './surface-options.js';

function CabinetPartEditor({ item, components, selected, select, update, remove, onEditInterior }) {
  const offset = selected && partOffset(item, selected.id);
  const dimensions = selected?.size ? sizeFields : selected?.length ? [['width', 'Length']] : [];
  return <section className="inspect-section part-editor">
    <h3>Cabinet parts</h3>
    <select className="select-input" aria-label="Cabinet part" value={selected?.id ?? ''} onChange={event => select(event.target.value || null)}>
      <option value="">{components.length ? 'Select a part' : 'All parts deleted'}</option>
      {components.map(part => <option key={part.id} value={part.id}>{part.name}</option>)}
    </select>
    {selected ? <div className="part-placement" key={selected.id}>
      {selected.parametric ? (onEditInterior
        ? <button type="button" className="button secondary" onClick={onEditInterior}>Adjust panel gaps</button>
        : <p>Set panel gaps in Cabinet Internal Editor in the kitchen.</p>) : <>
      {dimensions.length > 0 && <div className="dimension-grid" role="group" aria-label="Part dimensions">
        {dimensions.map(([field, label], index) => {
          const [min, max] = partDimensionLimits(item, selected, field);
          return <NumberField key={field} label={`Part ${label.toLowerCase()}`} value={selected.size?.[index] ?? selected.length}
            min={min} max={max} onChange={value => update(item.id, selected.id, { [field]: value })} />;
        })}
      </div>}
      <p>Offsets from the part’s default position, along its parent’s axes.</p>
      <div className="dimension-grid">{['x', 'y', 'z'].map(axis => <NumberField key={axis} label={`${axis.toUpperCase()} offset`} value={offset[axis]}
        min={-partOffsetLimit} max={partOffsetLimit} onChange={value => update(item.id, selected.id, { [axis]: value })} />)}</div>
      <div className="dimension-grid">{[['rotationX', 'X'], ['rotation', 'Y'], ['rotationZ', 'Z']].map(([field, axis]) =>
        <NumberField key={field} label={`Part ${axis} rotation`} value={item.partEdits?.[selected.id]?.[field] ?? 0} unit="°"
          onChange={value => update(item.id, selected.id, { [field]: value })} />)}</div>
      </>}
      <button className="button secondary" type="button" onClick={remove}><Trash2 size={15} /> Delete part</button>
    </div> : components.length > 0 && <p>Click a part in the viewport or choose it here.</p>}
  </section>;
}

function restoreCabinetParts(item, ids) {
  const deleted = ids.filter(id => item.partEdits?.[id]?.deleted);
  if (!deleted.length) return {};
  const partEdits = { ...item.partEdits };
  for (const id of deleted) {
    const { deleted: _, ...edit } = partEdits[id];
    if (Object.keys(edit).length) partEdits[id] = edit;
    else delete partEdits[id];
  }
  return { partEdits };
}

function CountertopControls({ item, components, slab, editing, updateItem, updatePart, onAddVerticalSlab, onBuild }) {
  const countertop = countertopSettings(item);
  const hasTop = components.some(part => part.id === 'countertop');
  const withSink = (hasTop || slab) && sinkEnabled(item);

  function updateTop(changes) {
    const settings = { countertop: { ...countertop, ...changes } };
    const edit = item.partEdits?.countertop;
    if (edit?.width !== undefined && (changes.left !== undefined || changes.right !== undefined)) {
      // The overhang controls set the slab width from the cabinet edges.
      const { width: _, ...remaining } = edit;
      settings.partEdits = { ...item.partEdits, countertop: remaining };
    }
    updateItem(item.id, settings);
  }

  function addGranite() {
    const material = countertop.material === 'quartz' ? 'black-granite' : countertop.material;
    updateItem(item.id, { countertop: { ...countertop, material }, ...restoreCabinetParts(item, ['countertop']) });
  }

  function changeThickness(thickness) {
    if (item.partEdits?.countertop?.height !== undefined) updatePart(item.id, 'countertop', { height: thickness });
    else updateTop({ thickness });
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
      {slab ? <button className="button secondary" type="button" onClick={onBuild}><Layers3 size={14} /> Edit granite in Build</button>
        : (!hasTop || countertop.material === 'quartz') && <button className="button secondary" type="button" onClick={addGranite}><Plus size={14} /> Add granite</button>}
      <button className="button secondary" type="button" onClick={toggleSink}>{withSink ? 'Remove sink' : 'Add sink'}</button>
      {onAddVerticalSlab && !editing && <button className="button secondary" type="button" onClick={() => onAddVerticalSlab(item)}><Plus size={14} /> Add vertical granite slab</button>}
    </div>
    {hasTop && !slab && <>
      <FinishSelect label="Countertop material" options={countertopMaterials} value={countertop.material} onChange={material => updateTop({ material })} />
      <div className="dimension-grid placement">
        <NumberField label="Left overhang" value={countertop.left} min={0} max={countertopOverhangLimit} onChange={left => updateTop({ left })} />
        <NumberField label="Right overhang" value={countertop.right} min={0} max={countertopOverhangLimit} onChange={right => updateTop({ right })} />
        {!editing && <NumberField label="Slab thickness" value={countertop.thickness} min={minCountertopThickness}
          max={maxCountertopThickness(item)} onChange={changeThickness} />}
      </div>
    </>}
  </section>;
}

export function ModelSettings({ item, thumbnails, focusSelection, updateItem, cabinet, remove, onAddVerticalSlab, onBuild, children }) {
  const template = catalogById[item.type];
  const ratios = item.drawerRatios ?? template.drawerRatios;
  const cabinetModule = hasCabinetParts(template);
  const panel = template.panelCutAxes;
  const hasExterior = cabinetModule || template.category === 'Filler';
  const activeFinish = item.cabinetOptions?.externalFinish ?? (panel ? undefined : item.finish);
  const focusLabel = cabinetModule ? 'Focus cabinet' : 'Focus selected object';

  function setCabinetFinish(field, value) {
    updateItem(item.id, { cabinetOptions: { ...item.cabinetOptions, [field]: value } });
  }

  return <>
    <div className="selected-object">
      <div className="selected-image">{thumbnails[item.type] ? <img src={thumbnails[item.type]} alt="" /> : <Box size={22} />}</div>
      <div><strong>{item.name}</strong><span>{panel ? 'Panel' : template.appliance ? 'Appliance' : template.furniture ? 'Furniture' : 'Cabinet module'}</span></div>
      <IconButton icon={Crosshair} label={focusLabel} title={focusLabel + ' (F)'} aria-keyshortcuts="F" size={15}
        onClick={focusSelection} className="selected-indicator" />
    </div>
    {cabinetModule && <div className="cabinet-actions">
      {(item.open || cabinet.components.some(part => part.openable)) && <button className="button secondary" type="button" aria-pressed={Boolean(item.open)} onClick={cabinet.toggleOpen}>
        {item.open ? <DoorClosed size={16} /> : <DoorOpen size={16} />}{item.open ? 'Close cabinet' : 'Open cabinet'}
      </button>}
      <button className={`button ${cabinet.editing ? 'primary' : 'secondary'}`} type="button" onClick={cabinet.toggleEditing}>
        <Layers3 size={15} /> {cabinet.editing ? 'Done editing' : 'Edit parts'}
      </button>
    </div>}
    {canFitCountertop(template) && (!cabinet.editing || cabinet.selected?.id === 'countertop')
      && <CountertopControls item={item} components={cabinet.components} editing={cabinet.editing} updateItem={updateItem}
        updatePart={cabinet.update} slab={cabinet.slab} onBuild={onBuild} onAddVerticalSlab={onAddVerticalSlab} />}
    {cabinet.editing ? <CabinetPartEditor item={item} components={cabinet.components} selected={cabinet.selected}
      select={cabinet.select} update={cabinet.update} remove={remove} onEditInterior={cabinet.editInterior} /> : <>
      {template.built ? <section className="inspect-section">
        <h3>Granite dimensions</h3>
        <p className="structure-hint">{measured(item.width)} × {measured(item.depth)} mm · {item.height} mm thick</p>
        <button className="button secondary structure-remove" type="button" onClick={onBuild}><Layers3 size={14} /> Edit granite in Build</button>
      </section> : <section className="inspect-section">
        <h3>Dimensions <span>mm</span></h3>
        <div className="dimension-grid">{sizeFields.map(([field, label]) => {
          const [min, max] = modelDimensionLimits(template, field);
          return <NumberField key={field} label={panel?.[2] === field ? 'Thickness' : label}
            value={item[field]} min={min} max={max} onChange={value => updateItem(item.id, { [field]: value })} />;
        })}</div>
        {cabinetModule && <div className="board-field"><NumberField label="Board thickness" value={item.thickness} min={9} max={30} onChange={value => updateItem(item.id, { thickness: value })} /></div>}
      </section>}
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
      {template.granite && <section className="inspect-section">
        <FinishSelect label="Granite material" options={graniteMaterials} value={item.granite ?? template.granite}
          onChange={granite => updateItem(item.id, { granite })} />
      </section>}
      {(!panel || hasExterior) && <section className="inspect-section finish-section">
        <h3>Laminates</h3>
        <LaminateSelect label={hasExterior ? 'External finish' : 'Finish'} value={activeFinish}
          onChange={finish => hasExterior ? setCabinetFinish('externalFinish', finish) : updateItem(item.id, { finish })} />
        {cabinetModule && <LaminateSelect label="Internal finish" value={item.cabinetOptions?.internalFinish}
          onChange={finish => setCabinetFinish('internalFinish', finish)} />}
      </section>}
      {children}
    </>}
  </>;
}
