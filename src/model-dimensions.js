export function modelDimensionLimits(template, field) {
  const minimum = template.panelCutAxes ? 1 : {
    width: 180,
    height: template.minHeight ?? (template.id === 'drawer' ? 450 : 220),
    depth: template.minDepth ?? 180,
  }[field];
  return [minimum, field === 'height' ? 3500 : 5000];
}
