import catalogues from './laminate-catalogues.json' with { type: 'json' };

// Swatches and product labels are taken from the supplied Century, Virgo and Acrylic shade cards.
export const laminateTileSize = 160;

export const laminateCollections = catalogues.map(({ id, name, sheets }) => ({
  id,
  name,
  finishes: sheets.flatMap(({ file, columns, rows, swatches }) => swatches.map(([key, code, label, color, roughness], index) => ({
    id: `${id}-${key}`,
    name: [name, code, label].filter(Boolean).join(' · '),
    title: label || code,
    code,
    color,
    roughness,
    kind: 'laminate',
    collection: id,
    preview: { file, columns, rows, column: index % columns, row: Math.floor(index / columns) },
  }))),
}));

export function laminateAssetUrl(file) {
  return `${import.meta.env?.BASE_URL ?? '/'}assets/${file}`;
}

export function finishSwatchStyle(finish) {
  const style = { backgroundColor: finish?.color };
  if (finish?.preview) {
    const { file, columns, rows, column, row } = finish.preview;
    style.backgroundImage = `url("${laminateAssetUrl(file)}")`;
    style.backgroundSize = `${columns * 100}% ${rows * 100}%`;
    style.backgroundPosition = `${column * 100 / Math.max(1, columns - 1)}% ${row * 100 / Math.max(1, rows - 1)}%`;
  }
  return style;
}
